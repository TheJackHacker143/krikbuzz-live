import { WebSocket, WebSocketServer } from 'ws'
import { setTimeout as wait } from 'node:timers/promises'
import { cursor } from './validation.js'
import { current, range } from './match.js'
import { recentChat } from './chat.js'
import { leaderboard } from './predictions.js'

// During replay, collect new events in this fan's queue. No live ball can jump the line.
export function createHub(server, models) {
  const sockets = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 })
  const fans = new Map()

  function send(fan, event, frame) {
    if (fan.socket.readyState !== WebSocket.OPEN) return
    if (event.type === 'ball') {
      if (event.seq <= fan.last) return
      if (event.seq !== fan.last + 1) return fan.socket.close(1013, 'Reconnect from your last ball')
      fan.last = event.seq
    }
    fan.socket.send(frame ?? JSON.stringify(event))
  }

  async function join(socket, url) {
    const params = new URL(url, 'http://localhost').searchParams
    if (params.get('matchId') !== 'demo') return socket.close(1008, 'Unknown match')
    const fan = { socket, last: cursor(params.get('since') ?? '0'), queue: [], alive: true }
    const lastChat = cursor(params.get('chat') ?? '0')
    fans.set(socket, fan)
    socket.on('pong', () => {
      fan.alive = true
    })
    const high = (await current(models)).seq
    if (fan.last > high) return socket.close(1008, 'Invalid cursor')
    while (fan.last < high && socket.readyState === WebSocket.OPEN) {
      const page = await range(models, fan.last, Math.min(high, fan.last + 200))
      if (!page.length) throw Error('Incomplete match log')
      for (const ball of page) {
        // Slow mobile connections must not grow an unbounded send buffer.
        while (socket.readyState === WebSocket.OPEN && socket.bufferedAmount > 512000) await wait(20)
        send(fan, ball)
      }
    }
    if (params.has('chat')) {
      for (const message of await recentChat(models, lastChat)) send(fan, { type: 'chat', message })
      send(fan, { type: 'leaderboard', leaderboard: await leaderboard(models) })
    }
    // Synchronous drain, then send all future events directly.
    for (const event of fan.queue) send(fan, event)
    fan.queue = null
  }

  sockets.on('connection', (socket, req) => {
    socket.on('close', () => fans.delete(socket))
    socket.on('error', () => socket.terminate())
    join(socket, req.url).catch((error) =>
      socket.close(error.status === 400 ? 1008 : 1011, 'Unable to replay'),
    )
  })
  const heartbeat = setInterval(() => {
    for (const fan of fans.values()) {
      if (!fan.alive) fan.socket.terminate()
      else {
        fan.alive = false
        fan.socket.ping()
      }
    }
  }, 25000)

  function broadcast(event) {
    const frame = JSON.stringify(event)
    for (const fan of fans.values()) {
      if (fan.socket.bufferedAmount > 4000000 || fan.queue?.length > 1000) fan.socket.terminate()
      else if (fan.queue) fan.queue.push(event)
      else send(fan, event, frame)
    }
  }
  function close() {
    clearInterval(heartbeat)
    for (const socket of sockets.clients) socket.terminate()
    sockets.close()
  }
  return { broadcast, close }
}
