import { launch } from '../server/node.mjs'
import WebSocket from 'ws'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClient } from 'redis'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
const REDIS_URL = process.env.REDIS_URL
if (!REDIS_URL) throw Error('Use an isolated test Redis instance')
const dir = mkdtempSync(join(tmpdir(), 'kb-'))
const options = { PORT: 0, DB_PATH: join(dir, 'test.sqlite'), REDIS_URL }
const listener = createClient({ url: REDIS_URL })
const a = await launch(options),
  b = await launch(options)
const url = (host) => 'http://127.0.0.1:' + host.port
const sockets = []
try {
  await listener.connect()
  const published = []
  await listener.subscribe('krikbuzz:demo', (msg) => published.push(JSON.parse(msg)))
  const data = await (await fetch(url(a) + '/api/matches')).json()
  const since = data.matches[0].seq
  const fans = [a, b].map(
    (hub) =>
      new Promise((resolve, reject) => {
        const socket = new WebSocket(
          url(hub).replace('http', 'ws') + '/ws?matchId=demo&since=' + since + '&chat=0',
        )
        sockets.push(socket)
        const timeout = setTimeout(() => reject(Error('Two-hub delivery timed out')), 12000)
        const seq = []
        let chat = false
        socket.on('message', (raw) => {
          const event = JSON.parse(raw)
          if (event.type === 'ball') seq.push(event.seq)
          if (event.type === 'chat' && event.message.text === 'Nice shot') chat = true
          if (seq.length === 2 && chat) {
            clearTimeout(timeout)
            resolve(seq)
          }
        })
      }),
  )
  const post = async (path, data, token = '') =>
    (
      await fetch(url(a) + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(data),
      })
    ).json()
  const { token } = await post('/api/auth/signup', {
    name: 'Tester',
    email: 'test@example.test',
    password: randomUUID(),
  })
  await post('/api/matches/demo/chat', { text: 'Nice shot' }, token)
  for (const seq of await Promise.all(fans)) assert.deepEqual(seq, [since + 1, since + 2])
  await new Promise((r) => setTimeout(r, 140))
  assert.ok(published.some((e) => e.kind === 'chat'))
  assert.deepEqual(
    published.filter((e) => e.type === 'ball' && e.seq > since).map((e) => e.seq),
    [since + 1, since + 2],
  )
  console.log('Two hubs received matching sequences and chat. One Redis publication per ball.')
} finally {
  for (const socket of sockets) socket.terminate()
  listener.destroy()
  await a.close()
  await b.close()
  rmSync(dir, { recursive: true, force: true })
}
