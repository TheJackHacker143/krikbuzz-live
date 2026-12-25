import { handle, cursor } from './api.mjs'
import { createFeed } from './feed.mjs'

export async function edge(req, env, ctx, assets) {
  const url = new URL(req.url)
  if (url.pathname === '/ws') {
    if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response('WebSocket expected', { status: 426 })
    if (url.searchParams.get('matchId') !== 'demo') return new Response('Unknown match', { status: 404 })
    try {
      const since = cursor(url.searchParams.get('since'), null)
      const chat = cursor(url.searchParams.get('chat'), null)
      const [client, server] = Object.values(new WebSocketPair())
      server.accept()
      const feed = createFeed({ ...env, DB: env.DB, EDGE: true })
      ctx.waitUntil(feed.join(server, since, chat))
      return new Response(null, { status: 101, webSocket: client })
    } catch {
      return new Response('Bad cursor', { status: 400 })
    }
  }
  if (url.pathname.startsWith('/api/')) return handle(req, env, ctx)
  return assets()
}
export default {
  fetch(req, env, ctx) {
    return edge(req, env, ctx, () => env.ASSETS.fetch(req))
  },
}
