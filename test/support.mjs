import { localMongo } from '../scripts/mongo.js'
import { launch } from '../server/app.js'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import WebSocket from 'ws'

export async function playground(auto = false, extra = {}) {
  const mongo = await localMongo()
  const env = {
    PORT: 0,
    MONGODB_URI: mongo.getUri('krikbuzz_test'),
    JWT_SECRET: randomBytes(32).toString('hex'),
    ...extra,
  }
  const app = await launch(env, { auto }).catch(async (error) => {
    await mongo.stop()
    throw error
  })
  return {
    ...app,
    env,
    origin: 'http://127.0.0.1:' + app.port,
    async close() {
      await app.close()
      await mongo.stop()
    },
  }
}

export function client(origin) {
  return async function call(path, body, token) {
    const response = await fetch(origin + '/api/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify(body),
    })
    return { status: response.status, data: await response.json() }
  }
}
export async function listen(origin, since) {
  const socket = new WebSocket(origin.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + since)
  const events = []
  socket.on('message', (data) => events.push(JSON.parse(data)))
  await once(socket, 'open')
  return {
    socket,
    events,
    async until(test, timeout = 4000) {
      const start = Date.now()
      while (!events.some(test)) {
        if (Date.now() - start > timeout) throw Error('No matching socket event')
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      return events.find(test)
    },
  }
}
