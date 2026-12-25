import React, { useEffect, useRef, useState } from 'react'
import { Activity, X } from 'lucide-react'
import { request, base } from './live.js'

// Same origin only. Measure after all listeners are ready, against the server clock.
export default function Diagnostics() {
  const dialog = useRef(),
    run = useRef(null),
    [report, set] = useState({}),
    [busy, wait] = useState(false)
  useEffect(() => () => run.current?.(), [])
  function test() {
    const sockets = [],
      results = [],
      offsets = [],
      streams = new Map()
    let stopped = false,
      timer
    wait(true)
    set({ status: 'Checking server time…' })
    function stop() {
      stopped = true
      clearTimeout(timer)
      for (const s of sockets) s.close()
      wait(false)
      run.current = null
    }
    run.current = stop
    function fail(status) {
      if (!stopped) {
        set((r) => ({ ...r, status }))
        stop()
      }
    }
    timer = setTimeout(() => fail('Timed out. Check the connection and retry.'), 32000)
    let opened = 0,
      first = Infinity,
      offset = 0
    function connect(since, onBall) {
      const socket = new WebSocket(
        (location.protocol === 'https:' ? 'wss://' : 'ws://') +
          location.host +
          '/ws?matchId=demo&since=' +
          since,
      )
      sockets.push(socket)
      let last = since
      socket.onerror = () =>
        fail('A WebSocket failed after ' + opened + ' connections. Check the host or network.')
      socket.onmessage = (e) => {
        if (stopped) return
        const b = JSON.parse(e.data)
        if (b.type !== 'ball') return
        if (b.seq !== last + 1) return fail('Out-of-order ball or gap after #' + last)
        last = b.seq
        onBall(b, socket)
      }
      return socket
    }
    function receive(b, socket) {
      if (b.seq < first) return
      const count = (streams.get(socket) || 0) + 1
      streams.set(socket, count)
      if (count > 3) return
      results.push(Math.round(Date.now() + offset - b.timestamp))
      set({ status: 'Receiving the same three balls on 50 sockets…', received: results.length })
      if (results.length === 150) {
        sockets.forEach((s) => s.close())
        results.sort((a, b) => a - b)
        set({
          status: 'Replaying two missed balls, then waiting for a live ball…',
          received: 150,
          p95: results[142],
          max: results.at(-1),
          uncertainty: Math.ceil(offsets[0].rtt / 2),
        })
        let received = 0
        connect(first, () => {
          if (++received === 3) {
            set((r) => ({ ...r, status: 'Ordered replay and live handoff passed.', passed: true }))
            stop()
          }
        })
      }
    }
    async function start() {
      let seq
      for (let i = 0; i < 3; i++) {
        const t0 = Date.now(),
          data = await request(base + 'time'),
          t1 = Date.now()
        if (stopped) return
        offsets.push({ rtt: t1 - t0, offset: data.serverTime - (t1 + t0) / 2 })
        seq = data.seq
      }
      offsets.sort((a, b) => a.rtt - b.rtt)
      offset = offsets[0].offset
      for (let i = 0; i < 50; i++) {
        if (stopped) return
        if (i % 5 === 0) await new Promise((resolve) => setTimeout(resolve, 120))
        if (stopped) return
        const s = connect(seq, receive)
        s.onopen = async () => {
          if (stopped) return
          set({ status: 'Connected ' + ++opened + ' of 50 sockets…' })
          if (opened === 50) {
            try {
              first = (await request(base + 'time')).seq + 2
            } catch {
              fail('Server time unavailable.')
            }
          }
        }
      }
    }
    start().catch(() => fail('Could not reach the match API.'))
  }
  return (
    <>
      <button className="diagnose" onClick={() => dialog.current.showModal()}>
        <Activity size={15} /> Connection test
      </button>
      <dialog ref={dialog} onCancel={() => run.current?.()} aria-label="Connection test">
        <div className="modal">
          <button
            className="close icon"
            aria-label="Close"
            onClick={() => {
              run.current?.()
              dialog.current.close()
            }}
          >
            <X />
          </button>
          <Activity color="var(--purple)" size={32} />
          <h2>Connection test</h2>
          <p>
            Open 50 WebSockets on this device, measure three live balls on each, then reconnect from an
            earlier ball.
          </p>
          {report.status && (
            <div className="recap" role="status">
              <b>{report.status}</b>
              {report.received != null && <p>{report.received} / 150 deliveries</p>}
              {report.max != null && (
                <p>
                  p95 {report.p95} ms · Max {report.max} ms
                  <br />
                  Estimated clock uncertainty ±{report.uncertainty} ms
                </p>
              )}
            </div>
          )}
          <button className="primary" onClick={() => (busy ? run.current?.() : test())}>
            {busy ? 'Stop test' : 'Run test'}
          </button>
        </div>
      </dialog>
    </>
  )
}
