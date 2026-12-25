import React, { useState } from 'react'
import {
  Radio,
  Trophy,
  MessagesSquare,
  Bell,
  BellRing,
  UserRound,
  Sparkles,
  Target,
  RefreshCw,
  LoaderCircle,
} from 'lucide-react'
import { useLive } from './live.js'
import Diagnostics from './Diagnostics.jsx'
import { Hero, Match } from './Match.jsx'
import { Account } from './components/Account.jsx'
import { Ask } from './components/Ask.jsx'
import { Alerts } from './components/Alerts.jsx'
import { Leaders } from './components/Leaders.jsx'
import { Predict } from './components/Predict.jsx'
import { Chat } from './components/Chat.jsx'

const nav = [
  ['Match centre', Radio],
  ['Leaderboard', Trophy],
  ['Fan chat', MessagesSquare],
]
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
              {live.alert ? <BellRing color="var(--purple)" /> : <Bell />}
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
                Saved scorecard · Last ball at{' '}
                {new Date(live.balls.at(-1).timestamp).toLocaleTimeString()}.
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
              <span>
                Match #{live.balls.at(-1).game} · Ball #{live.balls.at(-1).seq}
              </span>
            </footer>
          </>
        )}
      </main>
      {modal === 'account' && <Account {...{ live, close }} />}
      {modal === 'alerts' && <Alerts {...{ live, close }} />}
    </>
  )
}
