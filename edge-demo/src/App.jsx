'use client'
import React, { useEffect, useRef, useState } from 'react'
import {
  Radio,
  Trophy,
  MessagesSquare,
  Bell,
  BellRing,
  UserRound,
  Sparkles,
  Mic,
  Send,
  X,
  Check,
  Target,
  CircleHelp,
  LogOut,
  Medal,
  RefreshCw,
  CircleStop,
  LoaderCircle,
  MessageCircle,
} from 'lucide-react'
import { request, base, useLive, read, save } from './live.js'
import Diagnostics from './Diagnostics.jsx'
import { Hero, Match } from './Match.jsx'
import { teamName } from './stats.js'

const nav = [
  ['Match centre', Radio],
  ['Leaderboard', Trophy],
  ['Fan chat', MessagesSquare],
]
const short = (name) =>
  name
    .split(' ')
    .map((s) => s[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

function Modal({ close, children }) {
  const dialog = useRef(null)
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
      aria-label="Account and preferences"
    >
      <div className="modal">
        <button className="close icon" aria-label="Close" onClick={close}>
          <X />
        </button>
        {children}
      </div>
    </dialog>
  )
}
function Account({ live, close }) {
  const [signup, setSignup] = useState(false),
    [busy, setBusy] = useState(false),
    [err, error] = useState('')
  const user = live.session?.user
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    error('')
    try {
      live.signIn(
        await request(
          '/api/auth/' + (signup ? 'signup' : 'login'),
          Object.fromEntries(new FormData(e.target)),
        ),
      )
      close()
    } catch (e) {
      error(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal close={close}>
      <img width="42" alt="" src="/favicon.svg" />
      {user ? (
        <>
          <h2>{user.name}</h2>
          <p>
            {user.email} · {user.role}
          </p>
          <button
            className="primary"
            onClick={async () => {
              await request('/api/auth/logout', {}).catch(() => {})
              live.signIn(null)
              close()
            }}
          >
            <LogOut size={18} /> Sign out
          </button>
        </>
      ) : (
        <>
          <h2>{signup ? 'Create a fan account' : 'Sign in to Krikbuzz'}</h2>
          <p>Join the chat and earn points with your predictions.</p>
          <form onSubmit={submit}>
            {signup && (
              <label>
                Display name
                <input autoComplete="nickname" name="name" minLength={2} maxLength={32} required />
              </label>
            )}
            <label>
              Email
              <input type="email" name="email" autoComplete="email" required />
            </label>
            <label>
              Password
              <input
                type="password"
                name="password"
                placeholder="At least 8 characters"
                minLength={8}
                maxLength={128}
                autoComplete={signup ? 'new-password' : 'current-password'}
                required
              />
            </label>
            {err && <p role="alert">{err}</p>}
            <button className="primary" disabled={busy}>
              {busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}
            </button>
          </form>
          <button
            className="switch"
            onClick={() => {
              setSignup(!signup)
              error('')
            }}
          >
            {signup ? 'Already a fan? Sign in' : 'New here? Create account'}
          </button>
        </>
      )}
    </Modal>
  )
}
function Alerts({ live, close, login }) {
  const [err, error] = useState('')
  const [busy, setBusy] = useState(false)
  const [key, setKey] = useState(null)
  const [expiry, setExpiry] = useState(read('pushUntil') || 0)
  const [note, setNote] = useState('')
  const active = expiry > Date.now()
  const supported = 'PushManager' in window && 'serviceWorker' in navigator && 'Notification' in window
  useEffect(() => {
    if (supported)
      request(base + 'push')
        .then((c) => setKey(c.key || undefined))
        .catch(() => error('Background service unavailable. Try again.'))
  }, [supported])
  useEffect(() => {
    if (!active) return
    const timer = setTimeout(() => {
      setExpiry(0)
      setNote('Alerts have ended.')
    }, expiry - Date.now())
    return () => clearTimeout(timer)
  }, [expiry, active])
  async function permission() {
    if (!('Notification' in window) || !('serviceWorker' in navigator))
      throw Error('Browser notifications are unavailable here.')
    if ((await Notification.requestPermission()) !== 'granted')
      throw Error('Allow notifications in browser settings to get wicket alerts.')
  }
  async function toggle(background) {
    error('')
    setNote('')
    setBusy(true)
    try {
      if (!background) {
        if (!live.alert) await permission()
        live.alerts(!live.alert)
        return
      }
      if (!active) await permission()
      const registration = await navigator.serviceWorker.getRegistration()
      if (!registration?.active)
        throw Error('Reload the match and try again when the offline scorecard is ready.')
      const manager = registration.pushManager
      let device = await manager.getSubscription()
      if (active) {
        if (device) {
          if (live.session)
            await request(base + 'push', { remove: true, endpoint: device.endpoint }).catch(() => {})
          await device.unsubscribe()
        }
        save('pushUntil', 0)
        setExpiry(0)
        setNote('Background alerts are off.')
        return
      }
      if (!device) {
        const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/'))
        device = await manager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)),
        })
      }
      const result = await request(base + 'push', device.toJSON())
      save('pushUntil', result.expires)
      setExpiry(result.expires)
      setNote(
        result.ready
          ? 'Background alerts are on.'
          : 'Starting the alert service. The first wicket may be delayed.',
      )
    } catch (e) {
      error(e.message || 'Check notification permissions and try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal close={close}>
      <BellRing color="var(--purple)" size={32} />
      <h2>Wicket alerts</h2>
      <p>Get a notification at each wicket while this match is open.</p>
      <button className="primary" disabled={busy} onClick={() => toggle(false)}>
        {live.alert ? 'Turn off open-tab alerts' : 'Notify while open'}
      </button>
      <h3>After you close the tab</h3>
      <p>
        {active
          ? 'Enabled until ' + new Date(expiry).toLocaleTimeString()
          : supported
            ? 'Get wicket alerts on this device for 10 minutes. You can stop them here anytime.'
            : 'Use a browser with Web Push support to receive background alerts.'}
      </p>
      {supported &&
        (live.session || active ? (
          <button className="primary" disabled={busy || (!active && !key)} onClick={() => toggle(true)}>
            {busy ? 'Please wait…' : active ? 'Stop background alerts' : 'Notify for 10 minutes'}
          </button>
        ) : (
          <button className="primary" onClick={login}>
            Sign in for background alerts
          </button>
        ))}
      {supported && !active && key === undefined && (
        <p>Background alerts are unavailable on this server.</p>
      )}
      {note && <p role="status">{note}</p>}
      {err && <p role="alert">{err}</p>}
    </Modal>
  )
}
function Ask({ model }) {
  const [query, set] = useState(''),
    [reply, show] = useState(null),
    [busy, setBusy] = useState(false),
    [listening, listen] = useState(false)
  const recorder = useRef()
  useEffect(() => () => recorder.current?.abort(), [])
  async function ask(text) {
    if (!text.trim() || busy) return
    setBusy(true)
    set('')
    show({ q: text })
    try {
      const r = await request(base + 'ask', { question: text })
      show({ q: text, ...r })
    } catch (e) {
      show({ q: text, answer: e.message })
    } finally {
      setBusy(false)
    }
  }
  function voice() {
    if (listening) {
      recorder.current?.stop()
      return
    }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition)
      return show({ answer: 'Voice input is unavailable in this browser. Type your question below.' })
    const rec = (recorder.current = new Recognition())
    rec.lang = 'en-IN'
    rec.onresult = (e) => {
      const s = e.results[0][0].transcript
      ask(s)
    }
    rec.onend = () => listen(false)
    rec.onerror = () =>
      show({ answer: 'Could not hear you. Check your microphone permission or type a question.' })
    try {
      rec.start()
      listen(true)
    } catch {
      listen(false)
    }
  }
  return (
    <section className="panel ask">
      <div className="heading">
        <span className="spark">
          <Sparkles size={21} fill="currentColor" />
        </span>
        <h2>Ask the match</h2>
        <span
          className="ai"
          title={
            model ? 'Language model with scorecard checks' : 'Local intent matching with scorecard checks'
          }
        >
          {model ? 'AI' : 'Local'}
        </span>
      </div>
      {!reply ? (
        <p>Get answers from the live scorecard.</p>
      ) : (
        <div className="answer" role="status">
          <button className="icon" onClick={() => show(null)} aria-label="Clear answer">
            <X size={15} />
          </button>
          <b>{reply.q}</b>
          <p>{reply.answer || 'Checking the scorecard…'}</p>
          {reply.seq && (
            <small>
              {reply.source === 'refusal'
                ? 'Outside match data'
                : 'Ball #' + reply.seq + ' · ' + reply.source}
            </small>
          )}
        </div>
      )}
      <div className="suggestions">
        {['Who is the top scorer?', 'How many sixes?'].map((q) => (
          <button disabled={busy} onClick={() => ask(q)} key={q}>
            {q}
          </button>
        ))}
      </div>
      <form
        className="compose"
        onSubmit={(e) => {
          e.preventDefault()
          ask(query)
        }}
      >
        <input
          aria-label="Ask the match"
          value={query}
          onChange={(e) => set(e.target.value)}
          placeholder={listening ? 'Listening…' : 'Ask a question…'}
          maxLength={200}
        />
        <button
          type="button"
          className={'icon ' + (listening ? 'red' : '')}
          onClick={voice}
          aria-label={listening ? 'Stop listening' : 'Ask by voice'}
        >
          {listening ? <CircleStop size={19} /> : <Mic size={19} />}
        </button>
        <button className="send" aria-label="Ask" disabled={busy}>
          <Send size={17} />
        </button>
      </form>
    </section>
  )
}
const choices = ['0-5', '6-10', '11+']
function Predict({ live, login }) {
  const b = live.balls.at(-1),
    next = b.next
  const mine = live.picks.find((p) => p.start === next.start),
    recent = live.picks.find((p) => p.points != null)
  const [pending, setPending] = useState(''),
    [err, error] = useState(''),
    [help, toggle] = useState(false)
  useEffect(() => error(''), [next.start])
  async function choose(bucket) {
    if (!live.session) return login()
    setPending(bucket)
    error('')
    try {
      const { prediction } = await request(base + 'predictions', { ...next, bucket })
      live.setPicks((xs) => [prediction, ...xs.filter((x) => x.start !== prediction.start)])
    } catch (e) {
      error(e.message)
    } finally {
      setPending('')
    }
  }
  return (
    <section className="panel predict">
      <div className="heading">
        <Target size={23} color="var(--purple)" />
        <h2>Predict the over</h2>
        <button
          className="icon"
          onClick={() => toggle(!help)}
          aria-label="Scoring rules"
          aria-expanded={help}
        >
          <CircleHelp size={18} />
        </button>
      </div>
      {help && (
        <p className="rules">
          Pick once before the first ball. Earn 10 points for an exact pick, 3 for a neighbouring bucket and
          0 otherwise. Extras count too.
        </p>
      )}
      <p>
        How many runs in <b>over {next.over}</b>
        {next.innings !== b.innings ? ' for ' + teamName(next.innings) : ''}?
      </p>
      <div className="choices">
        {choices.map((x) => (
          <button
            key={x}
            disabled={!!mine || !!pending || live.status === 'Offline'}
            className={mine?.bucket === x ? 'picked' : ''}
            onClick={() => choose(x)}
          >
            {pending === x ? '…' : x.replace('-', '–')}
            <small>runs</small>
          </button>
        ))}
      </div>
      <div className="reward">
        {mine ? (
          <>
            <Check size={16} />
            Pick saved for over {next.over}
          </>
        ) : (
          <>
            <Trophy size={16} />
            Win up to <b>10 pts</b>
          </>
        )}
        {!mine && (
          <span>
            {next.start === b.seq + 1 ? 'Locks next ball' : 'Locks in ' + (next.start - b.seq) + ' balls'}
          </span>
        )}
      </div>
      {recent && (
        <small className="result">
          Over {recent.over} · {recent.actual} runs · +{recent.points} pts
        </small>
      )}
      {err && <p role="alert">{err}</p>}
    </section>
  )
}
function Leaders({ live }) {
  return (
    <section className="panel other">
      <div className="heading">
        <Trophy size={23} />
        <h2>Leaderboard</h2>
      </div>
      <p>All demo rounds · Ranked by points, then exact picks.</p>
      {!live.leaders.length ? (
        <div className="empty">
          <Medal size={42} />
          <h3>The first spot is open</h3>Make a prediction and finish an over to appear here.
        </div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Fan</th>
              <th>Picks</th>
              <th>Exact</th>
              <th>Points</th>
            </tr>
          </thead>
          <tbody>
            {live.leaders.map((a, i) => (
              <tr key={a.id}>
                <td>
                  <b>{i + 1}.</b> {a.name} {a.id === live.session?.user.id ? '(you)' : ''}
                </td>
                <td>{a.played}</td>
                <td>{a.exact}</td>
                <td>
                  <b>{a.points}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
function Chat({ live, login }) {
  const [text, set] = useState(''),
    [err, error] = useState(''),
    [busy, sending] = useState(false)
  const body = useRef()
  useEffect(() => {
    body.current.scrollTop = body.current.scrollHeight
  }, [live.chat.at(-1)?.id])
  async function send(e) {
    e.preventDefault()
    if (!live.session) return login()
    if (!text.trim() || busy) return
    sending(true)
    error('')
    try {
      live.addChat((await request(base + 'chat', { text })).message)
      set('')
    } catch (e) {
      error(e.message)
    } finally {
      sending(false)
    }
  }
  return (
    <section className="panel other">
      <div className="heading">
        <MessagesSquare />
        <h2>Fan chat</h2>
      </div>
      <p>Keep it friendly. Up to 5 messages every 10 seconds.</p>
      <div ref={body} role="log" className="messages">
        {!live.chat.length ? (
          <div className="empty">
            <MessageCircle size={40} />
            <h3>Start the conversation</h3>What did you think of that last ball?
          </div>
        ) : (
          live.chat.map((m) => (
            <div className="message" key={m.id}>
              <span>{short(m.name)}</span>
              <div>
                <b>{m.name}</b>{' '}
                <small>
                  {new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </small>
                <p>{m.text}</p>
              </div>
            </div>
          ))
        )}
      </div>
      {err && <p role="alert">{err}</p>}
      <form className="compose" onSubmit={send}>
        <input
          value={text}
          onChange={(e) => set(e.target.value)}
          placeholder={live.session ? 'Share your thoughts…' : 'Sign in to chat'}
          aria-label="Chat message"
          maxLength={240}
        />
        <button className="send" aria-label="Send message" disabled={busy}>
          <Send size={18} />
        </button>
      </form>
    </section>
  )
}
export default function App() {
  const live = useLive(),
    [tab, setTab] = useState(0),
    [modal, setModal] = useState(''),
    login = () => setModal('account'),
    close = () => setModal('')
  return (
    <>
      <a href="#main" className="skip">
        Skip to match
      </a>
      <header>
        <div className="wrap bar">
          <button className="brand" onClick={() => setTab(0)} aria-label="Krikbuzz Live home">
            <img src="/favicon.svg" width={38} height={38} alt="" />
            Krikbuzz<span>Live</span>
          </button>
          <nav>
            {nav.map(([n, Icon], i) => (
              <button key={n} onClick={() => setTab(i)} aria-pressed={tab === i}>
                <Icon size={19} />
                {n}
              </button>
            ))}
          </nav>
          <div className="account">
            <button className="icon" onClick={() => setModal('alerts')} aria-label="Wicket alerts">
              {live.alert || read('pushUntil') > Date.now() ? <BellRing color="var(--purple)" /> : <Bell />}
            </button>
            <button className="signin" onClick={login}>
              <UserRound size={17} />
              {live.session ? live.session.user.name.split(' ')[0] : 'Sign in'}
            </button>
          </div>
        </div>
      </header>
      <main className="wrap" id="main">
        <h1 className="sr">India versus Australia, live simulated T20</h1>
        {live.error && (
          <div className="error" role="alert">
            {live.error}
            <button onClick={live.reload}>
              <RefreshCw size={15} /> Retry
            </button>
          </div>
        )}
        {!live.balls.length ? (
          <section className="loading" role="status">
            <LoaderCircle /> Loading match…
          </section>
        ) : (
          <>
            <Hero balls={live.balls} status={live.status} />
            {live.status === 'Offline' && (
              <p className="error">
                Saved scorecard · Last ball at {new Date(live.balls.at(-1).timestamp).toLocaleTimeString()}.
              </p>
            )}
            <div className="grid">
              <div className="primaryCol">
                {tab === 0 ? (
                  <Match balls={live.balls} key={live.balls.at(-1).game} />
                ) : tab === 1 ? (
                  <Leaders live={live} />
                ) : (
                  <Chat live={live} login={login} />
                )}
              </div>
              <div className="side">
                <div className="mobileLinks">
                  <button
                    onClick={(e) =>
                      e.currentTarget.parentElement.nextElementSibling.firstElementChild.scrollIntoView({
                        block: 'nearest',
                        inline: 'start',
                        behavior: 'smooth',
                      })
                    }
                  >
                    <Sparkles size={15} /> Ask the match
                  </button>
                  <button
                    onClick={(e) =>
                      e.currentTarget.parentElement.nextElementSibling.lastElementChild.scrollIntoView({
                        block: 'nearest',
                        inline: 'end',
                        behavior: 'smooth',
                      })
                    }
                  >
                    <Target size={15} /> Predict over {live.balls.at(-1).next.over}
                  </button>
                </div>
                <aside>
                  <Ask model={live.model} />
                  <Predict live={live} login={login} />
                </aside>
              </div>
            </div>
            <footer>
              Krikbuzz Live · Simulated T20 <Diagnostics />
              <a href="/offline.html?saved=1" style={{ color: 'var(--purple)' }}>
                Saved scorecard
              </a>
              <span>
                Match #{live.balls.at(-1).game} · Ball #{live.balls.at(-1).seq}
              </span>
            </footer>
          </>
        )}
      </main>
      {modal === 'account' && <Account {...{ live, close }} />}
      {modal === 'alerts' && <Alerts {...{ live, close, login }} />}
    </>
  )
}
