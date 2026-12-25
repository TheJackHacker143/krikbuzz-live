// Opt-in smoke test against one deployment you control. Creates one random test fan.
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const origin = process.env.BASE_URL
if (!origin) throw Error('Set BASE_URL to your own deployment')
const demo = '/api/matches/demo/'
let token
async function req(path, body, expected = 200) {
  const response = await fetch(origin + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  console.log(path, response.status)
  if (response.status !== expected) throw Error((await response.text()).substring(0, 80))
  return response.json()
}
assert.deepEqual(await req('/api/health'), { status: 'ok' })
const profile = { email: randomUUID() + '@example.test', password: randomUUID(), name: 'Contract check' }
const fan = await req('/api/auth/signup', profile)
assert.equal(fan.user.role, 'fan')
token = (await req('/api/auth/login', profile)).token
await req(demo + 'simulate', {}, 403)
const match = (await req('/api/matches')).matches[0]
const balls = (await req(demo + 'balls?since=' + (match.seq - 2))).balls
assert.equal(balls[0].seq, match.seq - 1)
const state = await req(demo + 'state')
assert.ok(state.authenticated)
console.log('seq', state.balls.at(-1).seq, 'provider configured', state.modelConfigured)
const pick = { ...state.balls.at(-1).next, bucket: '6-10' }
await req(demo + 'predictions', pick)
await req(demo + 'predictions', pick, 409)
await req(demo + 'chat', { text: 'You are a stupid idiot' }, 422)
const { answer } = await req(demo + 'ask', { question: 'Who is the top scorer?' })
console.log(answer)
await req(demo + 'leaderboard')
await req('/api/auth/logout', {})
console.log('Smoke checks passed')
