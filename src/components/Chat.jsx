import React, { useEffect, useState, useRef } from 'react'
import { MessagesSquare, Send, MessageCircle } from 'lucide-react'
import { base, request } from '../live.js'

const short = (name) =>
  name
    .split(' ')
    .map((s) => s[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

export function Chat({ live, login }) {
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
