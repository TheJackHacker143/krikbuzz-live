import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

test('offline reload works after a redirect on the public host', async () => {
  const origin = 'https://match.example'
  const listeners = {}
  const store = new Map()
  const cache = {
    addAll: async () => store.set('/', new Response('<main></main>')),
    match: (key) => store.get(key)?.clone(),
    put: (key, response) => store.set(key, response),
  }
  let online = true
  const fetch = async () => {
    if (!online) throw Error('No network')
    return {
      ok: true,
      redirected: true,
      url: origin + '/offline',
      text: async () => readFileSync(new URL('../public/offline.html', import.meta.url), 'utf8'),
    }
  }
  const self = {
    location: { origin },
    addEventListener: (key, fn) => {
      listeners[key] = fn
    },
    skipWaiting() {},
    clients: { claim() {} },
  }
  const caches = { open: async () => cache, delete: async () => true }
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), {
    self,
    location: self.location,
    fetch,
    URL,
    Response,
    caches,
  })
  let work
  const waitUntil = (p) => {
    work = p
  }
  listeners.install({ waitUntil })
  await work
  listeners.activate({ waitUntil })
  await work
  online = false
  for (let i = 0; i < 2; i++) {
    listeners.fetch({
      request: { url: origin + '/', mode: 'navigate', destination: 'document', method: 'GET' },
      respondWith: waitUntil,
    })
    const page = await work
    assert.equal(page.redirected, false)
    assert.match(page.headers.get('content-type'), /text\/html/)
    assert.match(await page.text(), /offline\.js/)
  }
  for (const path of ['/api/matches', '/ws']) {
    listeners.fetch({
      request: { url: origin + path, method: 'GET', destination: 'document' },
      respondWith: () => assert.fail('Do not cache a live endpoint'),
    })
  }
})
