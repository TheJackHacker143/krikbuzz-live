const cacheName = 'kb-v4'
// On the public host /offline.html redirects to /offline. A redirected
// response cannot be used directly as the response to a navigation.
async function cacheOfflinePage(cache) {
  const page = await fetch('/offline.html', { cache: 'reload' })
  if (!page.ok || new URL(page.url).origin !== self.location.origin)
    throw new Error('Offline scorecard is unavailable')
  const html = await page.text()
  if (!html.includes('offline.js')) throw new Error('Unexpected offline page')
  await cache.put(
    '/offline.html',
    new Response(html, {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    }),
  )
}
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName)
      await cache.addAll([
        '/',
        '/offline.js',
        '/icon-192.png',
        '/icon-512.png',
        '/inter.woff2',
        '/stadium.webp',
        '/favicon.svg',
        '/manifest.webmanifest',
      ])
      await cacheOfflinePage(cache)
      const html = await (await cache.match('/')).text()
      const assets = [...html.matchAll(/(?:src|href)="(\/[^"]+\.(?:css|js))"/g)].map((m) => m[1])
      await Promise.allSettled(assets.map((url) => cache.add(url)))
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      await caches.delete('kb-v2')
      await caches.delete('kb-v3')
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (e) => {
  const request = e.request,
    url = new URL(request.url)
  if (
    url.origin !== location.origin ||
    request.method !== 'GET' ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/ws'
  )
    return
  if (!['script', 'style', 'image', 'font', 'manifest', 'document'].includes(request.destination)) return
  e.respondWith(
    (async () => {
      const cache = await caches.open(cacheName)
      if (
        request.mode === 'navigate' &&
        url.pathname === '/offline.html' &&
        url.searchParams.has('saved')
      ) {
        const saved = await cache.match('/offline.html')
        if (saved) return saved
      }
      if (url.pathname === '/offline.js') {
        const script = await cache.match('/offline.js')
        if (script) return script
      }
      try {
        const response = await fetch(request)
        if (response.ok && !response.redirected) await cache.put(request, response.clone())
        return response
      } catch {
        if (request.mode === 'navigate') return (await cache.match('/offline.html')) || Response.error()
        return (await cache.match(request)) || Response.error()
      }
    })(),
  )
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(self.clients.openWindow('/'))
})

self.addEventListener('push', (event) => {
  if (!event.data) return
  const { title, body, seq } = event.data.json()
  if (!Number.isSafeInteger(seq) || typeof title !== 'string' || typeof body !== 'string') return
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag: 'ball-' + seq,
      renotify: false,
      icon: '/icon-192.png',
    }),
  )
})
