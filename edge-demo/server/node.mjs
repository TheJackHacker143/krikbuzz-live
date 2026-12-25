import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync, existsSync } from 'node:fs'
import { dirname, resolve, extname } from 'node:path'
import { Readable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { WebSocketServer } from 'ws'
import { handle, cursor } from './api.mjs'
import { createFeed } from './feed.mjs'
import { open } from './sqlite.mjs'
import { connectBus } from './bus.mjs'

const types = {
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
}
export async function launch(options = {}) {
  const file = options.DB_PATH || 'data/krikbuzz.sqlite'
  mkdirSync(dirname(file), { recursive: true })
  const DB = open(file),
    env = { ...options, DB },
    feed = createFeed(env)
  const hub = new WebSocketServer({ noServer: true, maxPayload: 1024 })
  const bus = env.REDIS_URL ? await connectBus(env.REDIS_URL, feed) : null
  env.emitBall = (b) => bus?.publish(b).catch(() => {})
  function notify(kind) {
    feed.tick()
    bus?.publish({ type: 'refresh', kind }).catch(() => {})
  }
  const app = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Referrer-Policy', 'same-origin')
      if (url.pathname.startsWith('/api/')) {
        const chunks = []
        let n = 0
        for await (const chunk of req) {
          n += chunk.length
          if (n > 8192) {
            res.writeHead(413).end()
            return
          }
          chunks.push(chunk)
        }
        const response = await handle(
          new Request(url, {
            headers: req.headers,
            method: req.method,
            body: n ? Buffer.concat(chunks) : undefined,
          }),
          env,
          { notify, waitUntil: (p) => p.catch(() => {}) },
        )
        res.writeHead(response.status, Object.fromEntries(response.headers))
        Readable.fromWeb(response.body)
          .on('error', () => res.destroy())
          .pipe(res)
        return
      }
      const root = resolve('dist'),
        path = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname))
      if (!path.startsWith(root + '/') || !existsSync(path)) {
        res.writeHead(404).end()
        return
      }
      const body = await readFile(path)
      res
        .writeHead(200, {
          'Content-Type': types[extname(path)] || 'application/octet-stream',
          'Content-Security-Policy':
            "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
        })
        .end(body)
    } catch {
      res.writeHead(400).end()
    }
  })
  app.on('upgrade', (req, socket, head) => {
    try {
      const url = new URL(req.url, 'http://localhost'),
        q = url.searchParams
      if (url.pathname !== '/ws' || q.get('matchId') !== 'demo') return socket.destroy()
      const since = cursor(q.get('since'), null),
        chat = cursor(q.get('chat'), null)
      hub.handleUpgrade(req, socket, head, (ws) => feed.join(ws, since, chat))
    } catch {
      socket.destroy()
    }
  })
  await new Promise((r) => app.listen(Number(options.PORT ?? 3000), options.HOST || '0.0.0.0', r))
  await feed.tick()
  return {
    port: app.address().port,
    DB,
    close: async () => {
      feed.stop()
      for (const ws of hub.clients) ws.terminate()
      app.closeAllConnections()
      app.close()
      hub.close()
      bus?.close()
      DB.close()
    },
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = await launch(process.env)
  console.log('Krikbuzz Live listening on ' + app.port)
}
