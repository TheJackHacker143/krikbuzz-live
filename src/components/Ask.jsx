import React, { useEffect, useState, useRef } from 'react'
import { Sparkles, Mic, Send, X, CircleStop } from 'lucide-react'
import { base, request } from '../live.js'

export function Ask({ model }) {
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
            model
              ? 'Language model with scorecard checks'
              : 'Local intent matching with scorecard checks'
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
