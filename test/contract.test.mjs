import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { playground, client, listen } from './support.mjs'
import { makeBall } from '../server/match.js'
import { size, fixture, nextOver } from '../server/cricket.mjs'
import { launch } from '../server/app.js'

const base = 'matches/demo/'
const password = randomBytes(15).toString('hex')
const email = 'fan@example.test'
let app, call
before(async () => {
  app = await playground(false, { ADMIN_EMAIL: 'owner@example.test', ADMIN_PASSWORD: password })
  call = client(app.origin)
})
after(async () => app?.close())

async function signup(name) {
  const r = await call('auth/signup', {
    name,
    password,
    email: name.toLowerCase() + '@example.test',
    role: 'admin',
  })
  assert.equal(r.status, 201)
  assert.equal(r.data.user.role, 'fan')
  assert.ok(!('hash' in r.data.user))
  return r.data.token
}
test('health, match list, state, unknown IDs and ordered HTTP cursor', async () => {
  assert.deepEqual((await call('health')).data, { status: 'ok' })
  assert.equal((await call('matches')).data.matches[0].id, 'demo')
  assert.equal((await call(base + 'state')).data.balls.length, 65)
  assert.equal((await call('matches/other/balls')).status, 404)
  assert.equal((await call(base + 'balls?since=-1')).status, 400)
  assert.deepEqual(
    (await call(base + 'balls?since=62')).data.balls.map((x) => x.seq),
    [63, 64, 65],
  )
  assert.deepEqual((await call(base + 'balls?since=65')).data.balls, [])
})
test('signup forces fan, password checks, Bearer logout and admin-only simulate', async () => {
  const token = await signup('Fan')
  assert.equal((await call('auth/signup', { name: 'Fan', password, email })).status, 409)
  assert.equal((await call('auth/login', { email, password: 'wrong-password' })).status, 401)
  const login = await call('auth/login', { email, password })
  assert.equal(login.data.user.role, 'fan')
  assert.equal((await call(base + 'simulate', {})).status, 401)
  assert.equal((await call(base + 'simulate', {}, token)).status, 403)
  assert.equal((await call('auth/logout', {}, login.data.token)).status, 200)
  assert.equal((await call(base + 'chat', { text: 'hi' }, token)).status, 401)
  const admin = await call('auth/login', { email: 'owner@example.test', password })
  assert.equal(admin.data.user.role, 'admin')
  assert.equal((await call(base + 'simulate', {}, admin.data.token)).data.ball.seq, 66)
})
test('parallel picks, over lock, real points, WS leaderboard and no double settlement', async () => {
  const a = await signup('Asha'),
    b = await signup('Ravi')
  const next = (await call('matches')).data.matches[0].next
  const fan = await listen(app.origin, 66)
  try {
    const pick = (token, bucket) =>
      call(base + 'predictions', { innings: next.innings, over: next.over, bucket }, token)
    assert.equal((await pick(a, '9')).status, 400)
    const race = await Promise.all([pick(a, '6-10'), pick(a, '6-10')])
    assert.deepEqual(race.map((r) => r.status).sort(), [201, 409])
    assert.equal((await pick(b, '0-5')).status, 201)
    for (let i = 67; i <= next.start; i++) await app.live.play(true)
    assert.equal((await pick(await signup('Late'), '0-5')).status, 409)
    for (let i = next.start + 1; i <= next.finish; i++) await app.live.play(true)
    const update = await fan.until((e) => e.type === 'leaderboard' && e.leaderboard.length === 2)
    const rows = (await call(base + 'leaderboard')).data.leaderboard
    assert.deepEqual(update.leaderboard, rows)
    assert.deepEqual(
      rows.map((row) => [row.name, row.points, row.played]),
      [
        ['Asha', 10, 1],
        ['Ravi', 3, 1],
      ],
    )
    assert.equal((await call(base + 'predictions', undefined, a)).data.predictions[0].actual, 8)
  } finally {
    fan.socket.close()
  }
})
test('moderation returns 422, accepted chat is realtime, only five concurrent messages persist', async () => {
  const token = await signup('Mira')
  const observer = await listen(app.origin, 74)
  try {
    const post = (text) => call(base + 'chat', { text }, token)
    assert.equal((await post('You are an idiot!')).status, 422)
    const batch = await Promise.all(
      Array.from({ length: 6 }, (_, i) => post('How about that shot ' + i)),
    )
    assert.deepEqual(batch.map((r) => r.status).sort(), [201, 201, 201, 201, 201, 429])
    await observer.until((e) => e.type === 'chat' && e.message.id === 5)
    const log = (await call(base + 'chat')).data.messages
    assert.deepEqual(
      log.map((m) => m.id),
      [1, 2, 3, 4, 5],
    )
    assert.ok(log.every((m) => m.name === 'Mira' && !m.email))
    await app.models.User.updateOne({ name: 'Mira' }, { $set: { chatTimes: [Date.now() - 10001] } })
    assert.equal((await post('Nice!')).status, 201)
  } finally {
    observer.socket.close()
  }
})
test('public Ask cites stored ball and refuses an unrelated question', async () => {
  const question = (q) => call(base + 'ask', { question: q })
  const result = await question('What is the score?')
  const ball = await app.models.Ball.findOne({ seq: result.data.seq })
  assert.ok(result.data.answer.includes(ball.score.runs + '/' + ball.score.wickets))
  assert.equal((await question('Who will win?')).data.source, 'refusal')
})
test('replay overlaps a live insert, then a second connection receives only missed balls in order', async () => {
  const high = (await call('matches')).data.matches[0].seq
  const first = await listen(app.origin, high - 20)
  await app.live.play(true)
  await first.until((e) => e.seq === high + 1)
  assert.deepEqual(
    first.events.filter((e) => e.type === 'ball').map((b) => b.seq),
    Array.from({ length: 21 }, (_, i) => high - 19 + i),
  )
  first.socket.terminate()
  await app.live.play(true)
  await app.live.play(true)
  const second = await listen(app.origin, high + 1)
  await app.live.play(true)
  await second.until((e) => e.seq === high + 4)
  assert.deepEqual(
    second.events.filter((e) => e.type === 'ball').map((b) => b.seq),
    [high + 2, high + 3, high + 4],
  )
  second.socket.close()
})

// Insert the intervening historical rows only in this temporary database.
async function skipTo(seq) {
  const { Match, Ball } = app.models
  const start = (await Match.findById('demo')).seq
  const log = Array.from({ length: seq - start }, (_, i) => makeBall(start + i + 1))
  await Ball.insertMany(log)
  await Match.updateOne({ _id: 'demo' }, { $set: { seq } })
}
test('innings summary includes three highlights, and a wide closes the prediction window', async () => {
  const end = fixture.findIndex((b) => b.innings === 2)
  await skipTo(end - 1)
  const observer = await listen(app.origin, end - 1)
  await app.live.play(true)
  await observer.until((e) => e.type === 'summary')
  assert.equal((await call(base + 'summary')).data.summary.highlights.length, 3)
  observer.socket.close()
  const wide = fixture.findIndex((b) => b.extra === 'wide' && b.ball === 1)
  await skipTo(wide)
  const pick = { ...nextOver(wide), bucket: '6-10' }
  assert.equal((await call(base + 'predictions', pick, await signup('Early'))).status, 201)
  assert.equal((await app.live.play(true)).isLegal, false)
  assert.equal((await call(base + 'predictions', pick, await signup('Missed'))).status, 409)
})
test('reconnect across the loop and a fresh application process reads persisted data', async () => {
  await skipTo(size - 1)
  await app.live.play(true)
  await app.live.play(true)
  const fan = await listen(app.origin, size - 1)
  await fan.until((e) => e.seq === size + 1)
  assert.deepEqual(
    fan.events.filter((e) => e.type === 'ball').map((e) => e.game),
    [1, 2],
  )
  fan.socket.close()
  const restarted = await launch(app.env, { auto: false })
  try {
    const other = client('http://127.0.0.1:' + restarted.port)
    const state = (await other(base + 'state')).data
    assert.deepEqual(
      state.balls.map((b) => b.seq),
      [size + 1],
    )
    assert.equal(state.chat.length, 6)
    assert.equal(state.leaderboard[0].points, 10)
    assert.equal((await other('auth/login', { email, password })).status, 200)
  } finally {
    await restarted.close()
  }
})
