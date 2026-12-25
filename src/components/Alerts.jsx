import React, { useState, useEffect } from 'react'
import { BellRing } from 'lucide-react'
import { base, request, save } from '../live.js'
import { Modal } from './Account.jsx'

export function Alerts({ live, close }) {
  const [error, setError] = useState('')
  const [key, setKey] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if ('PushManager' in window)
      request(base + 'push')
        .then((data) => setKey(data.key))
        .catch(() => {})
  }, [])

  async function toggle() {
    if (!('Notification' in window) || !('serviceWorker' in navigator))
      return setError('Notifications need a supported browser and HTTPS.')
    setBusy(true)
    try {
      if (!live.alert && (await Notification.requestPermission()) !== 'granted')
        throw Error('Allow notifications in browser settings first.')
      const worker = await navigator.serviceWorker.getRegistration()
      if (!worker) throw Error('Please reload once to finish installing notifications.')
      const sub = await worker.pushManager?.getSubscription()
      if (live.alert && sub) await sub.unsubscribe()
      if (!live.alert && key) {
        const subscription =
          sub ||
          (await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }))
        await request(base + 'push', subscription.toJSON())
      }
      save('background', !live.alert && Boolean(key))
      live.alerts(!live.alert)
      close()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal close={close}>
      <BellRing color="var(--purple)" size={32} />
      <h2>Wicket alerts</h2>
      <p>
        {key
          ? 'Get a push notification when a wicket falls, even with this tab closed.'
          : 'Get a browser notification when a wicket falls while this match is open.'}
      </p>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy} onClick={toggle}>
        {busy ? 'Saving…' : live.alert ? 'Turn off alerts' : 'Turn on alerts'}
      </button>
    </Modal>
  )
}
