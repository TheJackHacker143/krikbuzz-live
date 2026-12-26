import { buildPushPayload } from '@block65/webcrypto-web-push'
import { check, limit } from './auth.mjs'
import { fixture, slotOf, TICK, size } from './cricket.mjs'
import { all, run, one, range, head, clockFor } from './db.mjs'

const duration = 10 * 60 * 1000

export function configuration(env) {
  const ready = env.VAPID_PRIVATE_JWK && env.WICKET_WAKE_KEY && env.WICKET_WAKE_URL
  return { key: (ready && env.VAPID_PUBLIC_KEY) || null, duration }
}

// Only browser push services are valid destinations. Never follow redirects.
function endpointOf(input) {
  let url
  try {
    if (typeof input === 'string' && input.length <= 2048) url = new URL(input)
  } catch {}
  check(
    url &&
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash &&
      ((url.hostname === 'fcm.googleapis.com' && /^\/(fcm\/send|wp)\/.+/.test(url.pathname)) ||
        (url.hostname.endsWith('.push.services.mozilla.com') && url.pathname.startsWith('/wpush/')) ||
        url.hostname === 'web.push.apple.com' ||
        url.hostname.endsWith('.notify.windows.com')),
    400,
    'Unknown push service.',
  )
  return url.href
}

function bytes(key, size) {
  check(
    typeof key === 'string' && /^[\w-]+$/.test(key) && key.length === Math.ceil((size * 4) / 3),
    400,
    'Invalid push key.',
  )
  return Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
}

export async function wake(env) {
  try {
    const response = await fetch(env.WICKET_WAKE_URL, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(22000),
      headers: { Authorization: 'Bearer ' + env.WICKET_WAKE_KEY },
    })
    await response.body?.cancel()
    return response.ok
  } catch {
    return false
  }
}

export async function subscribe(env, user, data, seq, ctx) {
  check(configuration(env).key, 503, 'Background notifications are unavailable.')
  const db = env.DB
  await limit(db, 'wicket:' + user.id, 12)
  const endpoint = endpointOf(data.endpoint)
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint))
  const id = btoa(String.fromCharCode(...new Uint8Array(digest)))
  if (data.remove) {
    await run(db, 'DELETE FROM wicket_alerts WHERE id=? AND uid=?', id, user.id)
    return { expires: 0 }
  }
  const { p256dh, auth } = data.keys || {}
  bytes(auth, 16)
  const raw = bytes(p256dh, 65)
  try {
    await crypto.subtle.importKey('raw', raw, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  } catch {
    check(false, 400, 'Invalid device key.')
  }
  const expires = Date.now() + duration
  const subscription = JSON.stringify({ endpoint, keys: { p256dh, auth } })
  await run(db, 'DELETE FROM wicket_alerts WHERE expires<=?', Date.now())
  await run(
    db,
    'INSERT OR REPLACE INTO wicket_alerts(id,uid,subscription,expires,last) VALUES(?,?,?,?,?)',
    id,
    user.id,
    subscription,
    expires,
    seq,
  )
  const pending = wake(env)
  ctx.waitUntil?.(pending)
  let timeout
  const ready = await Promise.race([
    pending,
    new Promise((resolve) => {
      timeout = setTimeout(() => resolve(false), 2500)
    }),
  ])
  clearTimeout(timeout)
  return { expires, ready }
}

async function send(env, row, ball, transport) {
  const device = JSON.parse(row.subscription)
  const payload = await buildPushPayload(
    {
      data: JSON.stringify({ title: 'Wicket! ' + ball.batter, body: ball.commentary, seq: ball.seq }),
      options: { ttl: 30, urgency: 'high' },
    },
    device,
    {
      subject: 'https://krikbuzz-live-hrushikesh.antiquecord8.chatgpt.site/',
      privateKey: JSON.parse(env.VAPID_PRIVATE_JWK).d,
      publicKey: env.VAPID_PUBLIC_KEY,
    },
  )
  const response = await transport(endpointOf(device.endpoint), {
    ...payload,
    redirect: 'error',
    signal: AbortSignal.timeout(4500),
  })
  await response.body?.cancel()
  if ([404, 410].includes(response.status))
    await run(env.DB, 'DELETE FROM wicket_alerts WHERE id=? AND expires=?', row.id, row.expires)
  return response.ok
}

// The timer supplies no ball data. Only the D1 match clock can release a wicket.
export async function dispatch(env, transport = fetch) {
  const db = env.DB
  await run(db, 'DELETE FROM wicket_alerts WHERE expires<=?', Date.now())
  const { expiry } = await one(db, 'SELECT min(expires) AS expiry FROM wicket_alerts')
  if (!expiry) return { nextAt: null, sent: 0 }
  const clock = await clockFor(db)
  const seq = head(clock)
  const time = (n) => clock.epoch + n * TICK
  let sent = 0
  // A cold start can still deliver recent wickets. Never send an old match recap.
  for (let n = Math.max(1, seq - 7); n <= seq; n++) {
    if (!fixture[slotOf(n)].wicket) continue
    const [ball] = await range(db, clock, n - 1, n)
    // Claim once per device. A repeated timer callback cannot re-send the same wicket.
    const rows = await all(
      db,
      'UPDATE wicket_alerts SET last=? WHERE last<? AND expires>? RETURNING id,subscription,expires',
      n,
      n,
      Date.now(),
    )
    for (let i = 0; i < rows.length; i += 8) {
      const delivered = await Promise.allSettled(
        rows.slice(i, i + 8).map((row) => send(env, row, ball, transport)),
      )
      sent += delivered.filter((result) => result.value === true).length
    }
  }
  let next = seq + 1
  while (next <= seq + size && !fixture[slotOf(next)].wicket) next++
  return { nextAt: Math.min(expiry, time(next) + 100), sent }
}
