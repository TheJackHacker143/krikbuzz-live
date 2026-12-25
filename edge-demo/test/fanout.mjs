import WebSocket from 'ws'
import { launch } from '../server/node.mjs'
import assert from 'node:assert/strict'
const local = !process.env.BASE_URL && (await launch({ PORT: 0, DB_PATH: ':memory:' }))
const origin = process.env.BASE_URL || 'http://127.0.0.1:' + local.port
const seq = (await (await fetch(origin + '/api/matches')).json()).matches[0].seq
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
function fan(since, n) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(origin.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + since)
    const timeout = setTimeout(() => {
      socket.terminate()
      reject(Error('Timeout'))
    }, 25000)
    const data = []
    socket.on('error', reject)
    socket.on('message', (buf) => {
      const b = JSON.parse(buf)
      if (b.type !== 'ball') return
      data.push({ seq: b.seq, ms: Date.now() - b.timestamp })
      if (data.length === n) {
        clearTimeout(timeout)
        socket.close()
        resolve(data)
      }
    })
  })
}
try {
  const results = await Promise.all(Array.from({ length: 50 }, () => fan(seq, 4)))
  for (const data of results)
    assert.deepEqual(
      data.map((x) => x.seq),
      [1, 2, 3, 4].map((x) => seq + x),
    )
  const times = results
    .flat()
    .map((x) => x.ms)
    .sort((a, b) => a - b)
  console.log({
    origin,
    clients: 50,
    deliveries: times.length,
    p95: times[189],
    max: times.at(-1),
    min: times[0],
  })
  await wait(5500)
  const replay = await fan(seq + 4, 3)
  assert.deepEqual(
    replay.map((b) => b.seq),
    [seq + 5, seq + 6, seq + 7],
  )
  console.log('Ordered reconnect + live handoff OK')
  assert.ok(
    times.at(-1) < 1000 && times[0] >= 0,
    'Latency target missed, verify system clock and network',
  )
} finally {
  if (local) await local.close()
}
