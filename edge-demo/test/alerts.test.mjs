import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { dispatch, subscribe } from '../server/wickets.mjs'
import { handle } from '../server/api.mjs'
import { ask } from '../server/ai.mjs'
import { clockFor } from '../server/db.mjs'
import { fixture, TICK } from '../server/cricket.mjs'
import { open } from '../server/sqlite.mjs'

function setup(t) {
  const DB = open()
  t.after(() => DB.close())
  DB.raw.exec("INSERT INTO users(id,email,name,password) VALUES('1','fan@example.test','Fan','test')")
  const jwk = () =>
    generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' })
  const client = jwk()
  const p256dh = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(client.x, 'base64url'),
    Buffer.from(client.y, 'base64url'),
  ]).toString('base64url')
  const data = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/test',
    keys: { p256dh, auth: randomBytes(16).toString('base64url') },
  }
  const server = jwk()
  const env = {
    DB,
    VAPID_PUBLIC_KEY: Buffer.concat([
      Buffer.from([4]),
      Buffer.from(server.x, 'base64url'),
      Buffer.from(server.y, 'base64url'),
    ]).toString('base64url'),
    VAPID_PRIVATE_JWK: JSON.stringify(server),
    WICKET_WAKE_KEY: 'example',
    WICKET_WAKE_URL: 'https://clock.example/wake',
  }
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, env.WICKET_WAKE_URL)
    return new Response('', { status: 202 })
  })
  return { env, data, DB }
}

test('dispatch needs a scheduler credential, subscription needs a signed-in user and a valid push service', async (t) => {
  const { env, data } = setup(t)
  for (const [path, status] of [
    ['dispatch-wickets', 403],
    ['push', 401],
  ]) {
    const res = await handle(
      new Request('https://match.example/api/matches/demo/' + path, { method: 'POST' }),
      env,
    )
    assert.equal(res.status, status)
  }
  for (const endpoint of [
    'http://localhost:4000',
    'https://example.com',
    'https://fcm.googleapis.com.example.com/fcm/send/test',
  ]) {
    await assert.rejects(subscribe(env, { id: '1' }, { ...data, endpoint }, 1, {}), { status: 400 })
  }
  await assert.rejects(subscribe(env, { id: '1' }, { ...data, keys: {} }, 1, {}), { status: 400 })
})
test('a released wicket produces one encrypted post per device even with two overlapping timers', async (t) => {
  const { env, data, DB } = setup(t)
  await clockFor(DB)
  const wicket = fixture.findIndex((b) => b.wicket) + 1
  const clock = (n) => DB.raw.prepare('UPDATE clock SET epoch=?').run(Date.now() - n * TICK - 20)
  clock(wicket - 1)
  const active = await subscribe(env, { id: '1' }, data, wicket - 1, {})
  assert.ok(active.ready)
  const requests = []
  const send = async (url, init) => {
    requests.push({ url, init })
    return new Response(null, { status: 201 })
  }
  const next = await dispatch(env, send)
  assert.ok(next.nextAt > Date.now())
  assert.equal(requests.length, 0)
  clock(wicket)
  await Promise.all([dispatch(env, send), dispatch(env, send)])
  assert.equal(requests.length, 1)
  const { url, init } = requests[0]
  assert.equal(url, data.endpoint)
  const headers = new Headers(init.headers)
  assert.equal(headers.get('content-encoding'), 'aes128gcm')
  assert.match(headers.get('authorization'), /^vapid /)
  assert.equal(headers.get('ttl'), '30')
  assert.equal(init.redirect, 'error')
  assert.ok(init.body.byteLength > 90)
  assert.equal(Buffer.from(init.body).includes('Wicket!'), false)
  await subscribe(env, { id: '1' }, { endpoint: data.endpoint, remove: true }, wicket, {})
  assert.equal((await dispatch(env, send)).nextAt, null)
})
test('expired and gone devices are removed and cannot receive more alerts', async (t) => {
  const { DB, env, data } = setup(t)
  const wicket = fixture.findIndex((b) => b.wicket) + 1
  await clockFor(DB)
  DB.raw.prepare('UPDATE clock SET epoch=?').run(Date.now() - wicket * TICK)
  await subscribe(env, { id: '1' }, data, wicket - 1, {})
  await dispatch(env, async () => new Response(null, { status: 410 }))
  assert.equal(DB.raw.prepare('SELECT COUNT(*) n FROM wicket_alerts').get().n, 0)
  await subscribe(env, { id: '1' }, data, wicket - 1, {})
  DB.raw.exec('UPDATE wicket_alerts SET expires=0')
  assert.equal((await dispatch(env)).nextAt, null)
})
test('saved model topic survives a sleeping provider but score always changes with the match', async (t) => {
  const DB = open()
  t.after(() => DB.close())
  const env = { DB, LLM_API_KEY: 'test-only' }
  const model = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: 'score' } }] }),
  )
  const first = await ask(env, 'What is the score?', fixture.slice(0, 10))
  model.mock.mockImplementation(async () => {
    throw Error('Offline')
  })
  const second = await ask(env, 'What is the score?', fixture.slice(0, 50))
  assert.equal(model.mock.calls.length, 1)
  assert.notEqual(first.answer, second.answer)
  assert.equal(second.source, 'cached llm + scorecard')
  assert.equal(second.answer, (await ask({}, 'What is the score?', fixture.slice(0, 50))).answer)
  assert.equal((await ask(env, 'Tomorrow score?', fixture.slice(0, 50))).source, 'refusal')
  assert.equal(DB.raw.prepare('SELECT COUNT(*) n FROM intent_cache').get().n, 1)
})
test('push event shows the wicket with the same tag as the live feed', async () => {
  const events = {}
  const shown = []
  const self = {
    addEventListener: (event, fn) => (events[event] = fn),
    registration: { showNotification: async (...args) => shown.push(args) },
  }
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self })
  let work
  events.push({
    data: { json: () => ({ title: 'Wicket!', body: 'Caught', seq: 50 }) },
    waitUntil: (p) => (work = p),
  })
  await work
  assert.equal(shown[0][1].tag, 'ball-50')
  assert.equal(shown[0][1].body, 'Caught')
})
