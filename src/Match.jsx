import React, { useState, useEffect } from 'react'
import { MapPin, ChevronDown, AudioLines, Volume2, VolumeX } from 'lucide-react'
import { card, decimalOvers, teamName, summary } from './stats.js'
import { base, request } from './live.js'

function Flag({ india }) {
  const star = (x, y, r, n = 7) => (
    <polygon
      key={x + '-' + y}
      fill="white"
      points={Array.from({ length: n * 2 }, (_, i) => {
        const t = (i * Math.PI) / n,
          d = r * (i % 2 ? 0.44 : 1)
        return [x + d * Math.sin(t), y - d * Math.cos(t)].join(',')
      }).join(' ')}
    />
  )
  return (
    <svg className="flag" aria-hidden="true" viewBox="0 0 60 40">
      {india ? (
        <>
          <path fill="#ff9532" d="M0 0h60v14H0z" />
          <path fill="#fff" d="M0 13.33h60v14H0z" />
          <path fill="#119344" d="M0 26.66h60V40H0z" />
          <g stroke="#17378c">
            <circle cx="30" cy="20" r="5.8" strokeWidth=".8" fill="none" />
            {Array.from({ length: 24 }, (_, i) => (
              <path
                key={i}
                transform={'rotate(' + i * 15 + ' 30 20)'}
                d="M30 20v5.8"
                strokeWidth=".36"
              />
            ))}
          </g>
        </>
      ) : (
        <>
          <path fill="#0837a1" d="M0 0h60v40H0z" />
          <path stroke="white" strokeWidth="4" d="m0 0 30 20M0 20 30 0" />
          <path stroke="#ec2441" strokeWidth="1.7" d="m0 0 30 20M0 20 30 0" />
          <path stroke="white" strokeWidth="7" d="M15 0v20M0 10h30" />
          <path stroke="#ec2441" strokeWidth="4" d="M15 0v20M0 10h30" />
          {star(15, 30, 7)}
          {star(45, 7, 3.6)}
          {star(37, 18, 3.6)}
          {star(54, 15, 3.6)}
          {star(45, 33, 3.6)}
          {star(49, 23, 2.1, 5)}
        </>
      )}
    </svg>
  )
}
export function Ball({ b }) {
  return (
    <span className={'ball ball-' + b.code}>
      {b.code === 'w' ? 'Wd' : b.code === 'n' ? 'Nb' : b.code}
    </span>
  )
}
export function Hero({ balls, status }) {
  const b = balls.at(-1),
    s = b.score,
    chase = b.innings === 2
  const first = balls.findLast((x) => x.innings === 1)
  const need = first.score.runs + 1 - s.runs,
    left = 120 - s.legalBalls
  const over = balls.filter((x) => x.innings === b.innings && x.over === b.over)
  const active = chase ? [b, first] : [first, null]
  return (
    <section className="hero" aria-label="Live scoreboard">
      <div className="heroTop">
        <span className={'status ' + status}>
          <i />
          {status}
        </span>
        <span>T20</span>
        <i className="dot" />
        <span>{chase ? '2nd' : '1st'} innings</span>
        <span className="venue">
          <MapPin size={15} /> Wankhede Stadium, Mumbai
        </span>
      </div>
      <span className="sr" aria-live="polite" aria-atomic="true">
        {teamName(b.innings)} {s.runs} for {s.wickets} after {s.overs} overs. {b.commentary}
      </span>
      <div className="teams">
        {active.map((side, i) => {
          const india = side?.innings === 1
          return (
            <React.Fragment key={i}>
              {i === 1 && <span className="vs">vs</span>}
              <div className={'team t' + i}>
                <div className="country">
                  <Flag india={india} />
                  {india ? 'India' : 'Australia'}
                </div>
                {side ? (
                  <div className="score">
                    {side.score.runs}
                    <span>/</span>
                    {side.score.wickets} <small>({side.score.overs})</small>
                  </div>
                ) : (
                  <div className="waiting">Yet to bat</div>
                )}
              </div>
            </React.Fragment>
          )
        })}
      </div>
      <p className="situation" role="status">
        {chase
          ? need <= 0
            ? 'Australia win by ' + (10 - s.wickets) + ' wickets'
            : 'Australia need ' + need + ' runs from ' + left + ' balls'
          : s.legalBalls === 120
            ? 'Australia need ' + (s.runs + 1) + ' to win'
            : 'India won the toss and chose to bat'}
      </p>
      <div className="strip">
        <div>
          CRR <b>{s.runRate.toFixed(2)}</b>
        </div>
        <div>
          {chase ? 'Target' : 'Projected'}{' '}
          <b>{chase ? first.score.runs + 1 : Math.round((s.runs * 120) / s.legalBalls)}</b>
        </div>
        <div className="over">
          <span>This over</span>
          <div className="circles">
            {over.map((x) => (
              <Ball key={x.seq} b={x} />
            ))}
            {Array.from({ length: 6 - over.filter((x) => x.isLegal).length }, (_, i) => (
              <span key={'s' + i} className="blank" />
            ))}
          </div>
        </div>
      </div>
      <span className="demo">Simulated match</span>
    </section>
  )
}

function Selection({ label, options, value, onChange }) {
  return (
    <label className="select">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      <ChevronDown size={15} />
    </label>
  )
}
function Innings({ inn, setInn, live }) {
  return live === 2 ? (
    <Selection
      label="Innings"
      options={['India', 'Australia']}
      value={teamName(inn)}
      onChange={(s) => setInn(s === 'India' ? 1 : 2)}
    />
  ) : (
    <strong>India</strong>
  )
}
function Table({ list, inn, setInn, live }) {
  const { bat, bowl, score } = card(list),
    last = list.at(-1)
  return (
    <div className="detail">
      <div className="row">
        <Innings {...{ inn, setInn, live }} />
        <b>
          {score.runs}/{score.wickets} <span className="muted">({score.overs})</span>
        </b>
      </div>
      <table>
        <thead>
          <tr>
            {['Batting', 'R', 'B', '4s', '6s', 'SR'].map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {bat.map((a) => (
            <tr key={a.name}>
              <td>
                {a.name}
                {!a.out && a.name === last.striker && score.legalBalls < 120 ? ' *' : ''}
                <small>{a.out ? 'b ' + a.out : 'not out'}</small>
              </td>
              <td>
                <b>{a.runs}</b>
              </td>
              <td>{a.balls}</td>
              <td>{a.fours}</td>
              <td>{a.sixes}</td>
              <td>{a.balls ? ((100 * a.runs) / a.balls).toFixed(1) : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row">
        <span>Extras</span>
        <b>{score.extras}</b>
      </div>
      <table>
        <thead>
          <tr>
            {['Bowling', 'O', 'R', 'W', 'Econ'].map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {bowl.map((a) => (
            <tr key={a.name}>
              <td>{a.name}</td>
              <td>{decimalOvers(a.balls)}</td>
              <td>{a.runs}</td>
              <td>
                <b>{a.wickets}</b>
              </td>
              <td>{a.balls ? ((6 * a.runs) / a.balls).toFixed(2) : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
function Analysis({ list, inn, setInn, live, all }) {
  const { bat, overs, score } = card(list),
    max = Math.max(...Object.values(overs), 10)
  const [focus, setFocus] = useState(null),
    [report, setReport] = useState(null)
  const completed = all.some((b) => b.score.legalBalls === 120)
  const reportInnings = score.legalBalls === 120 ? inn : 1
  useEffect(() => {
    let valid = true
    if (completed)
      request(base + 'summary')
        .then((r) => {
          if (valid && r.summary?.innings === reportInnings) setReport(r.summary)
        })
        .catch(() => {})
    return () => {
      valid = false
    }
  }, [completed, reportInnings])
  const selected = focus && overs[focus] !== undefined ? focus : list.at(-1).over
  const liveReport = all.find((b) => b.innings === reportInnings && b.report)?.report
  const s =
    liveReport ||
    (completed
      ? report?.innings === reportInnings
        ? report
        : summary(all.filter((b) => b.innings === reportInnings))
      : null)
  return (
    <div className="detail">
      <div className="row">
        <Innings {...{ inn, setInn, live }} />
        <span>{score.runRate.toFixed(2)} runs per over</span>
      </div>
      <h3>Runs by over</h3>
      <div className="chart">
        {Array.from({ length: 20 }, (_, j) => j + 1).map((i) => (
          <button
            key={i}
            disabled={overs[i] == null}
            onClick={() => setFocus(i)}
            aria-label={'Over ' + i + ' · ' + (overs[i] ?? 'no') + ' runs'}
            className={selected === i ? 'chosen' : ''}
          >
            <span
              style={{ height: overs[i] == null ? '0%' : Math.max(2, (overs[i] / max) * 80) + '%' }}
            />
            <small>{i}</small>
          </button>
        ))}
      </div>
      <div className="row breakdown">
        <b>
          Over {selected} · {overs[selected]} runs
        </b>
        <div className="circles">
          {list
            .filter((x) => x.over === selected)
            .map((x) => (
              <Ball key={x.seq} b={x} />
            ))}
        </div>
      </div>
      <h3>Leading batters</h3>
      {bat
        .sort((a, b) => b.runs - a.runs)
        .slice(0, 3)
        .map((a) => (
          <div className="row line" key={a.name}>
            {a.name}
            <b>
              {a.runs} ({a.balls})
            </b>
          </div>
        ))}
      {s && (
        <article className="recap">
          <h3>{s.title}</h3>
          {s.highlights.map((x) => (
            <p key={x}>{x}</p>
          ))}
        </article>
      )}
    </div>
  )
}
export function Match({ balls }) {
  const b = balls.at(-1)
  const [tab, setTab] = useState('Commentary'),
    [filter, setFilter] = useState('All balls'),
    [chosen, choose] = useState(null)
  const [limit, more] = useState(12),
    [read, setRead] = useState(false)
  const inn = chosen && chosen <= b.innings ? chosen : b.innings
  const props = {
    all: balls,
    list: balls.filter((x) => x.innings === inn),
    inn,
    setInn: choose,
    live: b.innings,
  }
  const rows = balls
    .slice()
    .reverse()
    .filter((x) => filter === 'All balls' || (filter === 'Wickets' ? x.wicket : x.batRuns >= 4))
  useEffect(() => {
    if (!read || !window.speechSynthesis) return
    const voice = new SpeechSynthesisUtterance(b.commentary)
    voice.lang = 'en-IN'
    voice.rate = 1.3
    window.speechSynthesis.speak(voice)
    return () => window.speechSynthesis.cancel()
  }, [read, b.seq])
  return (
    <section className="panel mainPanel">
      <div className="tabs">
        {['Commentary', 'Scorecard', 'Analysis'].map((x) => (
          <button key={x} aria-pressed={x === tab} onClick={() => setTab(x)}>
            {x}
          </button>
        ))}
        {tab === 'Commentary' && (
          <Selection
            label="Filter balls"
            options={['All balls', 'Boundaries', 'Wickets']}
            value={filter}
            onChange={(v) => {
              setFilter(v)
              more(12)
            }}
          />
        )}
      </div>
      {tab === 'Scorecard' ? (
        <Table {...props} />
      ) : tab === 'Analysis' ? (
        <Analysis {...props} />
      ) : (
        <>
          <div className="tools">
            <span>
              <AudioLines size={17} /> Ball-by-ball
            </span>
            <button
              className={read ? 'playing' : ''}
              onClick={() => {
                if (!window.speechSynthesis) window.alert('Speech output is unavailable here.')
                else setRead(!read)
              }}
              aria-pressed={read}
            >
              {read ? <Volume2 size={16} /> : <VolumeX size={16} />}
              {read ? 'Listening' : 'Listen'}
            </button>
          </div>
          <div className="feed">
            {!rows.length && <p className="empty">No {filter.toLowerCase()} yet.</p>}
            {rows.slice(0, limit).map((x) => (
              <React.Fragment key={x.seq}>
                {x.overComplete && (
                  <div className="endOver">
                    <b>End of over {x.over}</b>
                    <span>{x.overRuns} runs</span>
                    <strong>
                      {x.innings === 1 ? 'IND' : 'AUS'} {x.score.runs}/{x.score.wickets}
                    </strong>
                  </div>
                )}
                <article className="delivery">
                  <span className="number">
                    {x.over - 1}.{x.ball}
                  </span>
                  <Ball b={x} />
                  <div>
                    <b>
                      {x.bowler} <span>to</span> {x.batter}
                    </b>
                    <p>{x.commentary}</p>
                  </div>
                </article>
              </React.Fragment>
            ))}
            {rows.length > limit && (
              <button className="more" onClick={() => more((n) => n + 15)}>
                Earlier balls <ChevronDown size={16} />
              </button>
            )}
          </div>
        </>
      )}
    </section>
  )
}
