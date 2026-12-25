// Use only on a server you own. With no BASE_URL, the test starts an isolated database.
import WebSocket from 'ws'
import { playground } from './support.mjs'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'

const local = !process.env.BASE_URL && (await playground(true))
const origin = process.env.BASE_URL || 'http://127.0.0.1:' + local.port
const endpoint = origin.replace(/^http/, 'ws') + '/ws?matchId=demo&since='
const sockets = []
async function clock() {
  const start = Date.now()
  const res = await fetch(origin + '/api/matches/demo/time', { signal: AbortSignal.timeout(8000) })
  const { seq, serverTime } = await res.json()
  const end = Date.now()
  return { seq, offset: serverTime - (start + end) / 2, rtt: end - start }
}
async function open(since) {
  const socket = new WebSocket(endpoint + since, { handshakeTimeout: 10000 })
  const balls = []
  sockets.push(socket)
  socket.on('message', (raw) => {
    const b = JSON.parse(raw)
    if (b.type === 'ball') balls.push({ seq: b.seq, delay: Date.now() - b.timestamp, time: b.timestamp })
  })
  socket.on('error', () => {})
  await once(socket, 'open')
  return balls
}
async function until(ready) {
  const start = Date.now()
  while (!ready()) {
    if (Date.now() - start > 22000) throw Error('Timed out waiting for deliveries.')
    await wait(20)
  }
}

try {
  const samples = [await clock(), await clock(), await clock()]
  const best = samples.sort((a, b) => a.rtt - b.rtt)[0]
  const fans = await Promise.all(Array.from({ length: 50 }, () => open(best.seq)))
  // Everyone must already be connected before we measure the same four live deliveries.
  const first = (await clock()).seq + 1
  await until(() => fans.every((log) => log.at(-1)?.seq >= first + 3))
  const delays = []
  let maxGapMs = 0
  for (const log of fans) {
    const live = log.filter((ball) => ball.seq >= first && ball.seq <= first + 3)
    assert.deepEqual(
      live.map((b) => b.seq),
      [first, first + 1, first + 2, first + 3],
    )
    for (let i = 1; i < live.length; i++) maxGapMs = Math.max(maxGapMs, live[i].time - live[i - 1].time)
    for (const ball of live) delays.push(Math.round(ball.delay + best.offset))
  }
  delays.sort((a, b) => a - b)
  console.log({
    clients: 50,
    maxGapMs,
    deliveries: delays.length,
    p95: delays[189],
    max: delays.at(-1),
    clockUncertaintyMs: Math.ceil(best.rtt / 2),
  })
  assert.ok(maxGapMs <= 3000, 'Simulator exceeded three seconds')
  sockets.forEach((s) => s.close())
  const last = first + 3
  await wait(5200)
  const high = (await clock()).seq
  assert.ok(high >= last + 2, 'Two missed deliveries expected')
  const replay = await open(last)
  await until(() => replay.at(-1)?.seq >= high + 1)
  assert.deepEqual(
    replay.map((b) => b.seq),
    Array.from({ length: replay.length }, (_, i) => last + 1 + i),
  )
  console.log('Ordered reconnect and live handoff passed.')
  assert.ok(
    delays.at(-1) < 1000 && delays[0] >= -Math.ceil(best.rtt / 2),
    'Latency or clock check failed',
  )
} finally {
  sockets.forEach((s) => s.terminate())
  if (local) await local.close()
}
