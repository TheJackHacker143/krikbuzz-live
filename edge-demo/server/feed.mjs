import {
  clockFor,
  scheduled,
  range,
  historyReader,
  head,
  chatSince,
  one,
  settle,
  ranking,
  enrich,
} from './db.mjs'
import { TICK } from './cricket.mjs'

// One pump per Node process, or one per edge socket (no cross-request I/O).
export function createFeed(env, interval = 480) {
  const db = env.DB,
    clients = new Set()
  let timer,
    busy = false,
    dirty = false,
    seq,
    chatId,
    stopped = false
  function broadcast(event) {
    for (const send of clients) send(event)
  }
  async function tick() {
    if (stopped) return
    if (busy) {
      dirty = true
      return
    }
    busy = true
    clearTimeout(timer)
    let wait = interval
    try {
      const clock = await clockFor(db),
        latest = head(clock)
      if (seq === undefined) seq = latest - 1
      if (latest > seq) {
        const fresh = await range(db, clock, seq, latest)
        for (const b of fresh) {
          if (b.seq <= seq) continue
          broadcast(b)
          seq = b.seq
          env.emitBall?.(b)
        }
        if (env.LLM_API_KEY) enrich(env, seq + 1).catch(() => {})
        if (fresh.some((b) => b.overComplete)) {
          await settle(db, seq)
          broadcast({ type: 'leaderboard', leaderboard: await ranking(db) })
        }
      }
      if (chatId === undefined)
        chatId = (await one(db, 'SELECT COALESCE(MAX(id),0) AS id FROM messages')).id
      for (const msg of await chatSince(db, chatId)) {
        broadcast({ type: 'chat', message: msg })
        chatId = msg.id
      }
      wait = Math.min(interval, Math.max(15, clock.epoch + (seq + 1) * TICK - Date.now() + 3))
    } catch (e) {
      console.error('Feed retry', e.message)
    } finally {
      busy = false
      if (!stopped) timer = setTimeout(tick, dirty ? 5 : wait)
      dirty = false
    }
  }
  // Edge isolates cannot send on another request's sockets. Fetch stored
  // rows ahead in batches, then release only due rows with no SQL on the timer.
  async function startEdge(clock, to) {
    let sent = to,
      buffer = [],
      loading = false
    async function refill() {
      if (stopped || loading || buffer.length > 6) return
      loading = true
      try {
        if (clock.written < sent + 28) clock = await clockFor(db)
        const after = buffer.at(-1)?.seq || sent
        const rows = await scheduled(db, clock, after, after + 16)
        buffer.push(...rows)
        if (env.LLM_API_KEY) enrich(env, sent + 1).catch(() => {})
      } catch (e) {
        console.error('Preload retry', e.message)
      } finally {
        loading = false
      }
    }
    function release() {
      if (stopped) return
      clearTimeout(timer)
      const latest = head(clock)
      while (buffer.length && buffer[0].seq <= latest) {
        const b = buffer.shift()
        sent = b.seq
        b.timestamp = clock.epoch + sent * TICK
        broadcast(b)
        if (env.LLM_API_KEY) enrich(env, sent + 1).catch(() => {})
        if (b.overComplete)
          settle(db, sent)
            .then(() => ranking(db))
            .then((leaderboard) => broadcast({ type: 'leaderboard', leaderboard }))
            .catch(() => {})
      }
      if (buffer.length <= 6) refill()
      timer = setTimeout(release, Math.max(35, clock.epoch + (sent + 1) * TICK - Date.now() + 3))
    }
    async function updates() {
      if (stopped) return
      try {
        // One indexed query covers both messages and manual clock advances.
        const rows = await db
          .prepare(
            `SELECT c.epoch,m.id,m.ts,m.text,u.id AS userId,u.name
          FROM clock c LEFT JOIN messages m ON m.match=c.id AND m.id>?
          LEFT JOIN users u ON m.uid=u.id WHERE c.id='demo' ORDER BY m.id LIMIT 100`,
          )
          .bind(chatId)
          .all()
        for (const { epoch, ...msg } of rows.results) {
          if (epoch !== clock.epoch) {
            clock.epoch = epoch
            release()
          }
          if (msg.id && msg.id > chatId) {
            broadcast({ type: 'chat', message: msg })
            chatId = msg.id
          }
        }
      } catch (e) {
        console.error('Chat sync', e.message)
      }
      if (!stopped) setTimeout(updates, 700 + Math.random() * 180)
    }
    await refill()
    release()
    updates()
  }
  async function join(socket, since, chatCursor) {
    let last = since,
      seenChat = chatCursor,
      replaying = true,
      pending = [],
      closed = false
    function close() {
      closed = true
      clients.delete(receive)
      if (!clients.size && env.EDGE) {
        stopped = true
        clearTimeout(timer)
      }
    }
    function write(event) {
      if (closed) return
      if (event.type === 'ball') {
        if (event.seq <= last) return
        if (event.seq !== last + 1) throw Error('Missing ball')
        last = event.seq
      }
      if (event.type === 'chat') {
        if (event.message.id <= seenChat) return
        seenChat = event.message.id
      }
      socket.send(JSON.stringify(event))
    }
    function fail() {
      close()
      try {
        socket.close(1011, 'Resume from cursor')
      } catch {}
    }
    function receive(event) {
      try {
        if (replaying) pending.push(event)
        else write(event)
      } catch {
        fail()
      }
    }
    socket.addEventListener('close', close)
    socket.addEventListener('error', close)
    // Register BEFORE reading the high-water mark. Queue live events until replay drains.
    clients.add(receive)
    try {
      const clock = await clockFor(db),
        to = head(clock)
      if (last == null) last = to
      if (last > to) {
        socket.close(1008, 'Cursor ahead of match')
        close()
        return
      }
      if (chatId === undefined)
        chatId = (await one(db, 'SELECT COALESCE(MAX(id),0) AS id FROM messages')).id
      if (env.EDGE) startEdge(clock, to).catch(fail)
      else if (!timer && !busy) tick()
      const read = await historyReader(db, clock, last, to)
      while (!closed && last < to) {
        const rows = await read(last, last + 128)
        if (!rows.length) throw Error('No stored deliveries')
        for (const b of rows) write(b)
        // Yield on long backfills so other sockets and close events can run.
        if (last < to) await new Promise((resolve) => setTimeout(resolve, 0))
        while (!closed && socket.bufferedAmount > 512000) await new Promise((r) => setTimeout(r, 20))
      }
      if (chatCursor != null)
        for (const message of await chatSince(db, chatCursor)) write({ type: 'chat', message })
      replaying = false
      for (const event of pending) write(event)
      pending = []
    } catch (e) {
      console.error('Socket closed', e.message)
      fail()
    }
  }
  function ingest(ball) {
    if (stopped || ball.matchId !== 'demo' || ball.seq <= seq) return
    if (ball.seq !== seq + 1 || ball.timestamp > Date.now()) {
      tick()
      return
    }
    seq = ball.seq
    broadcast(ball)
    if (ball.overComplete)
      settle(db, seq)
        .then(() => ranking(db))
        .then((leaderboard) => broadcast({ type: 'leaderboard', leaderboard }))
        .catch(() => {})
  }
  return {
    join,
    tick,
    ingest,
    stop() {
      stopped = true
      clearTimeout(timer)
      clients.clear()
    },
  }
}
