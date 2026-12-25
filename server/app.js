import express from 'express'
import helmet from 'helmet'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { openDatabase } from './models.js'
import { seed } from './match.js'
import { setupAuth } from './auth.js'
import { pushService } from './push.js'
import { createHub } from './hub.js'
import { startLive } from './live.js'
import { routes, errors } from './api.js'

// One origin serves React, the HTTP API and the WebSocket.
export async function launch(env, { auto = true } = {}) {
  const models = await openDatabase(env.MONGODB_URI)
  const app = express()
  const server = createServer(app)
  const hub = createHub(server, models)
  let live
  async function close() {
    live?.close()
    hub.close()
    if (server.listening) await new Promise((resolve) => server.close(resolve))
    await models.db.close()
  }

  try {
    await seed(models)
    const auth = await setupAuth(models, env)
    const push = pushService(models, env)
    live = await startLive(models, env, hub, push, auto)
    if (env.TRUST_PROXY_HOPS) app.set('trust proxy', Number(env.TRUST_PROXY_HOPS))
    app.use(
      helmet({
        contentSecurityPolicy: {
          directives: {
            'connect-src': ["'self'", 'wss:', 'ws:'],
            'upgrade-insecure-requests': null,
          },
        },
      }),
    )
    app.use(express.json({ limit: '8kb' }))
    app.use((req, res, next) => {
      req.body ??= {}
      next()
    })
    app.use('/api', routes(models, env, auth, live, push))
    app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))))
    app.use(errors)
    server.listen(Number(env.PORT ?? 3000), env.HOST || '127.0.0.1')
    await once(server, 'listening')
    return { port: server.address().port, models, live, close }
  } catch (error) {
    await close()
    throw error
  }
}
