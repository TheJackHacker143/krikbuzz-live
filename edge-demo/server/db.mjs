import { fixture, gameOf, nextOver, slotOf, size, TICK, bucket, points } from './cricket.mjs'
import { commentary } from './ai.mjs'
import { lines } from './generated.mjs'
import { cachedCall } from './calls.mjs'
export const stmt = (db, sql, ...args) => (args.length ? db.prepare(sql).bind(...args) : db.prepare(sql))
export const all = async (db, ...args) => (await stmt(db, ...args).all()).results
export const one = (db, ...args) => stmt(db, ...args).first()
export const run = (db, ...args) => stmt(db, ...args).run()
export const nowSQL = "CAST(unixepoch('subsec')*1000 AS INTEGER)"
export const liveSQL =
  '(SELECT CAST((' + nowSQL + '-epoch)/' + TICK + " AS INTEGER) FROM clock WHERE id='demo')"
export const head = (clock) => Math.max(1, Math.floor((Date.now() - clock.epoch) / TICK))

async function seed(db) {
  // Seed the immutable fixture in one atomic batch. Handle simultaneous cold starts.
  const batch = []
  for (let i = 0; i < size; i += 32) {
    const group = fixture.slice(i, i + 32)
    batch.push(
      stmt(
        db,
        'INSERT OR IGNORE INTO deliveries(slot,data) VALUES ' + group.map(() => '(?,?)').join(','),
        ...group.flatMap((b, j) => [i + j, JSON.stringify(b)]),
      ),
    )
  }
  batch.push(stmt(db, "INSERT OR IGNORE INTO clock VALUES('demo',?,0)", Date.now() - TICK * 66))
  await db.batch(batch)
}

// Pre-allocate sequenced pointers in blocks. The clock is the release gate.
// A cold worker can catch up after hours of zero visitors without a background service.
export async function clockFor(db) {
  let clock = await one(db, "SELECT * FROM clock WHERE id='demo'")
  if (!clock) {
    await seed(db)
    clock = await one(db, "SELECT * FROM clock WHERE id='demo'")
  }
  const needed = head(clock) + 40
  while (clock.written < needed) {
    const end = Math.min(clock.written + size * 48, Math.ceil(needed / size) * size)
    await db.batch([
      stmt(
        db,
        `WITH RECURSIVE cycles(n) AS (SELECT ? UNION ALL SELECT n+? FROM cycles WHERE n+?<?)
       INSERT OR IGNORE INTO balls(seq,slot) SELECT n+slot+1,slot FROM cycles CROSS JOIN deliveries`,
        clock.written,
        size,
        size,
        end,
      ),
      stmt(db, "UPDATE clock SET written=MAX(written,?) WHERE id='demo'", end),
    ])
    clock.written = end
  }
  return clock
}

// External callers always get a snapshot capped at the release cursor.
export function range(db, clock, after, until = head(clock)) {
  return scheduled(db, clock, after, Math.min(head(clock), until))
}

// Internal server cache only. The socket timer enforces the public release boundary.
export async function scheduled(db, clock, after, until) {
  const rows = await all(
    db,
    `SELECT b.seq,d.data,d.ai FROM balls b JOIN deliveries d ON d.slot=b.slot
    WHERE b.seq>? AND b.seq<=? ORDER BY b.seq`,
    after,
    until,
  )
  return rows.map(({ seq, data, ai }) => delivery(clock, seq, JSON.parse(data), ai))
}

function delivery(clock, seq, ball, ai) {
  const generated = lines[slotOf(seq)]
  return {
    ...ball,
    seq,
    type: 'ball',
    matchId: 'demo',
    game: gameOf(seq),
    timestamp: clock.epoch + seq * TICK,
    commentary: ai || generated || cachedCall(ball, seq),
    source: ai ? 'llm' : generated ? 'llm-cache' : 'offline-library',
    next: nextOver(seq),
  }
}

// The stored match loops every fixture.length balls. For a long absence,
// read those immutable rows once, then expand the absolute sequence in chunks.
// The snapshot never includes the pre-allocated, unreleased slots.
export async function historyReader(db, clock, since, to) {
  const end = Math.min(to, head(clock), clock.written)
  if (end - since <= size) return (after, until) => range(db, clock, after, Math.min(until, end))
  const rows = await all(db, 'SELECT slot,data,ai FROM deliveries ORDER BY slot')
  if (rows.length !== size || rows.some((row, i) => row.slot !== i)) throw Error('Incomplete fixture')
  const slots = rows.map((row) => ({ ball: JSON.parse(row.data), ai: row.ai }))
  return (after, until) => {
    const page = []
    for (let seq = after + 1; seq <= Math.min(until, end); seq++) {
      const { ball, ai } = slots[slotOf(seq)]
      page.push(delivery(clock, seq, ball, ai))
    }
    return page
  }
}

export const current = (db, clock, seq = head(clock)) => range(db, clock, seq - slotOf(seq) - 1, seq)

export async function settle(db, seq) {
  const due = await all(
    db,
    'SELECT DISTINCT finish FROM predictions WHERE points IS NULL AND finish<=? LIMIT 60',
    seq,
  )
  if (!due.length) return false
  const batch = []
  for (const { finish } of due) {
    const actual = bucket(fixture[slotOf(finish)].overRuns)
    batch.push(
      stmt(
        db,
        `UPDATE predictions SET actual=?,points=CASE bucket WHEN '0-5' THEN ? WHEN '6-10' THEN ? ELSE ? END
     WHERE finish=? AND points IS NULL`,
        actual,
        ...['0-5', '6-10', '11+'].map((g) => points(g, actual)),
        finish,
      ),
    )
  }
  await db.batch(batch)
  if (due.length === 60) await settle(db, seq)
  return true
}
export const ranking = (db) =>
  all(
    db,
    `SELECT u.id,u.name,SUM(p.points) AS points,COUNT(*) AS played,SUM(p.points=10) AS exact
  FROM predictions p JOIN users u ON u.id=p.uid WHERE p.points IS NOT NULL
  GROUP BY u.id ORDER BY points DESC,exact DESC,u.id LIMIT 100`,
  )
export const chatSince = (db, id) =>
  all(
    db,
    `SELECT m.id,u.name,m.text,m.ts,u.id AS userId FROM messages m
 JOIN users u ON m.uid=u.id WHERE m.match='demo' AND m.id>? ORDER BY m.id LIMIT 100`,
    id,
  )
export const recentChat = async (db) =>
  (
    await all(
      db,
      `SELECT m.id,u.name,m.text,m.ts,u.id AS userId FROM messages m
 JOIN users u ON m.uid=u.id WHERE m.match='demo' ORDER BY m.id DESC LIMIT 50`,
    )
  ).reverse()

// Cache each generated line once per fixture slot. Failure cannot delay a delivery.
export async function enrich(env, seq) {
  if (!env.LLM_API_KEY || lines[slotOf(seq)]) return
  const db = env.DB,
    slot = slotOf(seq),
    now = Date.now()
  const claimed = await one(
    db,
    'UPDATE deliveries SET claimed=? WHERE slot=? AND ai IS NULL AND (claimed IS NULL OR claimed<?) RETURNING slot',
    now,
    slot,
    now - 60000,
  )
  if (!claimed) return
  const line = await commentary(env, fixture[slot])
  if (line) await run(db, 'UPDATE deliveries SET ai=? WHERE slot=?', line, slot)
}
