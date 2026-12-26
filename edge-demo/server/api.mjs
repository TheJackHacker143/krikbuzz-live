import { configuration, dispatch, subscribe, wake } from './wickets.mjs'
import { check, field, identify, auth, limit } from './auth.mjs'
import { ask, blocked, recap } from './ai.mjs'
import { buckets, nextOver, TICK } from './cricket.mjs'
import {
  all,
  one,
  run,
  head,
  clockFor,
  range,
  historyReader,
  current,
  settle,
  ranking,
  recentChat,
  liveSQL,
  nowSQL,
  enrich,
} from './db.mjs'

// Wake a sleeping CPU provider on an actual visit, never on a background timer.
// The scorecard is sent without awaiting this request. One request per isolate.
let lastWarmup = 0
function prepareModel(env, ctx) {
  if (env.LLM_MODEL !== 'SmolLM2-135M-Instruct' || !env.LLM_URL || !env.LLM_API_KEY) return
  if (Date.now() - lastWarmup < 5 * 60000) return
  lastWarmup = Date.now()
  const endpoint = new URL('/health', env.LLM_URL)
  ctx.waitUntil?.(
    fetch(endpoint, { signal: AbortSignal.timeout(24000) })
      .then((r) => r.body?.cancel())
      .catch(() => {}),
  )
}

const json = (value, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } })
export function cursor(raw, fallback = 0) {
  if (raw === null) return fallback
  check(/^\d+$/.test(raw) && Number.isSafeInteger(+raw), 400, 'Invalid sequence number.')
  return +raw
}
async function parse(req) {
  check(+(req.headers.get('content-length') || 0) < 8192, 413, 'Payload too large.')
  const text = await req.text()
  check(text.length < 8192, 413, 'Payload too large.')
  const data = JSON.parse(text || '{}')
  check(data && typeof data === 'object' && !Array.isArray(data), 400, 'Expected JSON object.')
  return data
}
// Keep memory bounded for fans returning after a long absence.
async function replay(db, clock, since, to) {
  const read = await historyReader(db, clock, since, to)
  const enc = new TextEncoder()
  let first = true
  return new Response(
    new ReadableStream({
      start(c) {
        c.enqueue(enc.encode('{"balls":['))
      },
      async pull(c) {
        if (since >= to) {
          c.enqueue(enc.encode(']}'))
          c.close()
          return
        }
        const rows = await read(since, since + 256)
        if (!rows.length) throw Error('Incomplete delivery log')
        c.enqueue(enc.encode((first ? '' : ',') + JSON.stringify(rows).slice(1, -1)))
        first = false
        since = rows.at(-1).seq
      },
    }),
    { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } },
  )
}
export async function handle(req, env, ctx = {}) {
  const { pathname: path, searchParams: q } = new URL(req.url)
  const db = env.DB,
    get = req.method === 'GET',
    post = req.method === 'POST'
  const notify = (kind) => ctx.notify?.(kind)
  try {
    if (get && path === '/api/health') return json({ status: 'ok' })
    check(get || post, 405, 'Method not allowed.')
    const data = post ? await parse(req) : {}
    if (post && path === '/api/auth/signup') {
      const name = field(data.name, 2, 32)
      check(!(await blocked({}, name)), 422, 'Please choose a respectful display name.')
    }
    if (post && ['/api/auth/signup', '/api/auth/login'].includes(path))
      return json(await auth(db, data, path.endsWith('signup'), env))
    if (post && path === '/api/matches/demo/dispatch-wickets') {
      check(
        env.WICKET_WAKE_KEY && req.headers.get('Authorization') === 'Bearer ' + env.WICKET_WAKE_KEY,
        403,
        'Invalid scheduler.',
      )
      return json(await dispatch(env))
    }
    if (get && path === '/api/matches/demo/push') return json(configuration(env))
    const user = await identify(db, req)
    if (post && path === '/api/auth/logout') {
      if (user) await run(db, 'DELETE FROM sessions WHERE digest=?', user.hash)
      return json({ ok: true })
    }
    check(path === '/api/matches' || path.startsWith('/api/matches/demo/'), 404, 'Match not found.')
    const clock = await clockFor(db),
      seq = head(clock)
    const route = path.split('/')[4]
    if (get && path === '/api/matches') {
      const [last] = await range(db, clock, seq - 1, seq)
      return json({
        matches: [
          {
            id: 'demo',
            teams: ['India', 'Australia'],
            status: 'live',
            format: 'T20',
            innings: last.innings,
            over: last.over,
            seq,
            game: last.game,
            score: last.score,
            next: last.next,
          },
        ],
      })
    }
    if (get && route === 'time') return json({ seq, serverTime: Date.now() })
    if (get && route === 'balls') return await replay(db, clock, cursor(q.get('since')), seq)
    if (get && route === 'state') {
      prepareModel(env, ctx)
      await settle(db, seq)
      const [balls, leaderboard, chat, picks] = await Promise.all([
        current(db, clock, seq),
        ranking(db),
        recentChat(db),
        user
          ? all(
              db,
              'SELECT game,innings,over,bucket,points,actual,start FROM predictions WHERE uid=? ORDER BY start DESC LIMIT 10',
              user.id,
            )
          : [],
      ])
      if (env.LLM_API_KEY) ctx.waitUntil?.(enrich(env, seq + 1))
      return json({
        balls,
        leaderboard,
        chat,
        picks,
        authenticated: !!user,
        modelConfigured: !!env.LLM_API_KEY,
        serverTime: Date.now(),
      })
    }
    if (get && route === 'leaderboard') {
      await settle(db, seq)
      return json({ leaderboard: await ranking(db) })
    }
    if (get && route === 'chat') return json({ messages: await recentChat(db) })
    if (post && route === 'ask') {
      const question = field(data.question, 2, 200)
      if (env.LLM_API_KEY) await limit(db, 'ask:demo', 60)
      return json(await ask(env, question, await current(db, clock, seq)))
    }
    if (get && route === 'summary') {
      const log = await current(db, clock, seq)
      const complete = log.filter((b) => b.score.legalBalls === 120).at(-1)
      if (!complete) return json({ summary: null })
      if (env.LLM_API_KEY) await limit(db, 'recap:demo', 20)
      return json({
        summary: await recap(
          env,
          log.filter((b) => b.innings === complete.innings),
        ),
      })
    }
    check(user, 401, 'Sign in to continue.')
    if (post && route === 'push') return json(await subscribe(env, user, data, seq, ctx))
    if (post && route === 'simulate') {
      check(user.role === 'admin', 403, 'Admin only.')
      await run(db, "UPDATE clock SET epoch=epoch-? WHERE id='demo'", TICK)
      notify('ball')
      if (configuration(env).key && (await one(db, 'SELECT id FROM wicket_alerts LIMIT 1')))
        ctx.waitUntil?.(wake(env))
      const updated = await clockFor(db),
        next = head(updated)
      return json({ ball: (await range(db, updated, next - 1, next))[0] })
    }
    if (route === 'predictions') {
      if (get) {
        await settle(db, seq)
        return json({
          predictions: await all(
            db,
            'SELECT * FROM predictions WHERE uid=? ORDER BY start DESC LIMIT 100',
            user.id,
          ),
        })
      }
      const { innings, over, bucket } = data
      check(
        buckets.includes(bucket) &&
          [1, 2].includes(innings) &&
          Number.isInteger(over) &&
          over >= 1 &&
          over <= 20,
        400,
        'Invalid prediction.',
      )
      const next = nextOver(seq)
      check(
        innings === next.innings &&
          over === next.over &&
          (data.game === undefined || data.game === next.game),
        409,
        'That over is locked. Pick the next one.',
      )
      // The time check and uniqueness constraint apply in the same SQL statement.
      const pick = await one(
        db,
        `INSERT OR IGNORE INTO predictions(uid,game,innings,"over",bucket,start,finish)
        SELECT ?,?,?,?,?,?,? WHERE ? > ${liveSQL} RETURNING *`,
        user.id,
        next.game,
        innings,
        over,
        bucket,
        next.start,
        next.finish,
        next.start,
      )
      check(pick, 409, 'Pick already placed or the over has started.')
      return json({ prediction: pick })
    }
    if (post && route === 'chat') {
      const text = field(data.text, 1, 240)
      await limit(db, 'checks:' + user.id, 40)
      check(!(await blocked(env, text)), 422, 'Message blocked. Keep it respectful.')
      const msg = await one(
        db,
        `INSERT INTO messages(uid,text,match,ts)
        SELECT ?,?,'demo',${nowSQL} WHERE (SELECT COUNT(*) FROM messages WHERE uid=? AND ts>${nowSQL}-10000)<5 RETURNING id,ts,text`,
        user.id,
        text,
        user.id,
      )
      check(msg, 429, 'Five messages per 10 seconds. Take a short break.')
      notify('chat')
      return json({ message: { ...msg, name: user.name, userId: user.id } })
    }
    return json({ error: 'Not found.' }, 404)
  } catch (e) {
    if (e instanceof SyntaxError) return json({ error: 'Invalid JSON.' }, 400)
    if (!e.status) console.error('API failure', e.message)
    return json({ error: e.status ? e.message : 'Service unavailable. Please retry.' }, e.status || 503)
  }
}
