import * as webpush from 'web-push'
import { check } from './validation.js'

export function pushService({ Subscription }, env) {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = env
  const enabled = Boolean(publicKey && privateKey && subject)
  if (enabled) webpush.setVapidDetails(subject, publicKey, privateKey)

  async function subscribe(input) {
    check(enabled, 503, 'Background push is disabled.')
    const { endpoint, keys } = input
    let url
    try {
      url = new URL(endpoint)
    } catch {}
    const services = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com']
    check(
      url &&
        url.protocol === 'https:' &&
        !url.port &&
        !url.username &&
        !url.password &&
        (services.includes(url.hostname) || url.hostname.endsWith('.notify.windows.com')) &&
        typeof endpoint === 'string' &&
        endpoint.length < 2400,
      400,
      'Unsupported push service.',
    )
    check(
      typeof keys?.auth === 'string' &&
        typeof keys?.p256dh === 'string' &&
        Buffer.from(keys.auth, 'base64url').length === 16 &&
        Buffer.from(keys.p256dh, 'base64url').length === 65,
      400,
      'Invalid subscription.',
    )
    await Subscription.updateOne(
      { endpoint },
      { $set: { keys: { auth: keys.auth, p256dh: keys.p256dh } } },
      { upsert: true },
    )
  }

  async function notify(ball) {
    if (!enabled || !ball.wicket) return
    const payload = JSON.stringify({
      title: 'Wicket! ' + ball.batter,
      body: ball.commentary,
      seq: ball.seq,
    })
    for await (const sub of Subscription.find().lean().cursor()) {
      try {
        await webpush.sendNotification(sub, payload, { TTL: 60, timeout: 5000 })
      } catch (error) {
        if ([404, 410].includes(error.statusCode)) await Subscription.deleteOne({ _id: sub._id })
      }
    }
  }
  return { key: enabled ? publicKey : null, subscribe, notify }
}
