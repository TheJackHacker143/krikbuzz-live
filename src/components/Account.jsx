import React, { useEffect, useState, useRef } from 'react'
import { X, LogOut } from 'lucide-react'
import { request } from '../live.js'

export function Modal({ close, children }) {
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
export function Account({ live, close }) {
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
