import { useState, useEffect } from 'react'
export const base = '/api/matches/demo/'
export function read(key) {
  try {
    return JSON.parse(localStorage.getItem('kb:' + key))
  } catch {
    return null
  }
}
export function save(key, value) {
  try {
    localStorage.setItem('kb:' + key, JSON.stringify(value))
  } catch {}
}
export async function request(path, data) {
  const token = read('session')?.token
  const r = await fetch(path, {
    method: data ? 'POST' : 'GET',
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      'Content-Type': 'application/json',
    },
    body: data ? JSON.stringify(data) : undefined,
  })
  const result = await r.json()
  if (!r.ok) throw Error(result.error || 'Please retry.')
  return result
}
const mergeChat = (prev, msgs) =>
  Array.from(new Map([...prev, ...msgs].map((m) => [m.id, m])).values())
    .sort((a, b) => a.id - b.id)
    .slice(-80)
export function useLive() {
  const [balls, setBalls] = useState([]),
    [chat, setChat] = useState([]),
    [leaders, setLeaders] = useState([])
  const [picks, setPicks] = useState([]),
    [status, setStatus] = useState('Connecting'),
    [session, setSession] = useState()
  const [model, setModel] = useState(false)
  const [retry, setRetry] = useState(0),
    [error, setError] = useState(''),
    [alert, setAlert] = useState(false)
  function signIn(auth) {
    save('session', auth)
    setSession(auth)
    setPicks([])
    setRetry((x) => x + 1)
  }
  function addChat(m) {
    setChat((xs) => mergeChat(xs, [m]))
  }
  useEffect(() => {
    const cached = read('snapshot')
    if (cached?.length) setBalls(cached)
    setSession(read('session'))
    setAlert(read('alert') === true)
    if ('serviceWorker' in navigator && import.meta.env.PROD)
      navigator.serviceWorker.register('/sw.js').catch(() => {})
  }, [])
  useEffect(() => {
    let active = true,
      ws,
      seq = 0,
      chatId = 0,
      timer,
      lastAt = 0,
      failures = 0,
      pollBusy = false
    const go = (fn, ms) => {
      clearTimeout(timer)
      if (active) timer = setTimeout(fn, ms)
    }
    // seq is the last ball actually applied by this client. Ignore duplicates from HTTP fallback.
    function message(e) {
      if (!active) return
      if (e.type === 'ball') {
        if (e.seq <= seq) return
        if (e.seq !== seq + 1) {
          ws?.close()
          go(refresh, 0)
          return
        }
        seq = e.seq
        lastAt = Date.now()
        setBalls((xs) => {
          const next = xs.at(-1)?.game === e.game ? [...xs, e] : [e]
          return next
        })
        if (
          e.wicket &&
          read('alert') &&
          !read('background') &&
          'Notification' in window &&
          Notification.permission === 'granted' &&
          Date.now() - e.timestamp < 6000
        )
          navigator.serviceWorker?.ready
            .then((r) =>
              r.showNotification('Wicket! ' + e.batter, {
                body: e.commentary,
                tag: 'ball-' + e.seq,
                icon: '/favicon.svg',
              }),
            )
            .catch(() => {})
        if (e.overComplete && read('session'))
          request(base + 'predictions')
            .then((r) => active && setPicks(r.predictions))
            .catch(() => {})
      }
      if (e.type === 'commentary') {
        setBalls((xs) =>
          xs.map((b) => (b.seq === e.seq ? { ...b, commentary: e.commentary, source: e.source } : b)),
        )
      }
      if (e.type === 'summary') {
        setBalls((xs) =>
          xs.map((b) =>
            b.game === e.game && b.innings === e.summary.innings && b.score.legalBalls === 120
              ? { ...b, report: e.summary }
              : b,
          ),
        )
      }
      if (e.type === 'chat') {
        chatId = Math.max(chatId, e.message.id)
        addChat(e.message)
      }
      if (e.type === 'leaderboard') setLeaders(e.leaderboard)
    }
    async function poll() {
      if (!active || pollBusy) return
      pollBusy = true
      try {
        const r = await request(base + 'balls?since=' + seq)
        if (!active) return
        r.balls.forEach(message)
        if (!ws || ws.readyState !== 1) setStatus('Syncing')
        setError('')
        if (failures % 3 === 1) {
          const [messages, table] = await Promise.all([
            request(base + 'chat'),
            request(base + 'leaderboard'),
          ])
          if (active) {
            setChat(messages.messages)
            chatId = messages.messages.at(-1)?.id || 0
            setLeaders(table.leaderboard)
          }
        }
      } catch {
        if (active) setStatus('Offline')
      } finally {
        pollBusy = false
      }
    }
    function connect() {
      if (!active) return
      const url = new URL('/ws', location.origin)
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      url.search = new URLSearchParams({ matchId: 'demo', since: seq, chat: chatId })
      const socket = (ws = new WebSocket(url))
      socket.onopen = () => {
        if (active && ws === socket) {
          lastAt = Date.now()
          setStatus('Live')
          setError('')
        }
      }
      socket.onmessage = ({ data }) => {
        if (!active || ws !== socket) return
        failures = 0
        setStatus('Live')
        message(JSON.parse(data))
      }
      socket.onclose = (event) => {
        if (active && ws === socket) {
          setStatus(navigator.onLine ? 'Syncing' : 'Offline')
          if (event.code === 1008) return go(refresh, 0)
          failures++
          poll()
          go(connect, Math.min(15000, 600 * 2 ** Math.min(failures, 5)))
        }
      }
    }
    async function refresh() {
      try {
        const r = await request(base + 'state')
        if (!active) return
        if (!r.authenticated && read('session')) {
          save('session', null)
          setSession(null)
        }
        setModel(!!r.modelConfigured)
        setBalls(r.balls)
        seq = r.balls.at(-1).seq
        setChat(r.chat)
        chatId = r.chat.at(-1)?.id || 0
        setLeaders(r.leaderboard)
        setPicks(r.picks)
        setError('')
        connect()
      } catch {
        if (active) {
          setError('Unable to reach the match. Retrying…')
          setStatus('Offline')
          go(refresh, 3500)
        }
      }
    }
    refresh()
    const watchdog = setInterval(() => {
      if (seq && (!ws || ws.readyState !== 1)) poll()
      if (ws?.readyState === 1 && Date.now() - lastAt > 6500) {
        ws.close()
        poll()
      }
    }, 1200)
    const online = () => {
      if (!seq) return setRetry((x) => x + 1)
      if (!ws || ws.readyState >= 2) go(connect, 0)
      else poll()
    }
    window.addEventListener('online', online)
    return () => {
      active = false
      clearTimeout(timer)
      clearInterval(watchdog)
      ws?.close()
      window.removeEventListener('online', online)
    }
  }, [retry])
  useEffect(() => {
    if (balls.length) save('snapshot', balls)
  }, [balls])
  return {
    balls,
    model,
    chat,
    leaders,
    picks,
    status,
    session,
    signIn,
    addChat,
    setPicks,
    error,
    reload: () => setRetry((x) => x + 1),
    alert,
    alerts: (on) => {
      setAlert(on)
      save('alert', on)
    },
  }
}
