import React, { useEffect, useState } from 'react'
import { Trophy, Check, Target, CircleHelp } from 'lucide-react'
import { base, request } from '../live.js'
import { teamName } from '../stats.js'

const choices = ['0-5', '6-10', '11+']
export function Predict({ live, login }) {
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
          Pick once before the first ball. Earn 10 points for an exact pick, 3 for a neighbouring bucket
          and 0 otherwise. Extras count too.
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
            {next.start === b.seq + 1
              ? 'Locks next ball'
              : 'Locks in ' + (next.start - b.seq) + ' balls'}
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
