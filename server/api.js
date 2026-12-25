import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { ask } from './ai/ask.js'
import { current, range, snapshot } from './match.js'
import { leaderboard, picks, predict } from './predictions.js'
import { recentChat, sendChat } from './chat.js'
import { check, clean, cursor } from './validation.js'
import { summary } from '../src/stats.js'

export function routes(models, env, auth, live, push) {
  const api = express.Router()
  const match = express.Router()
  const limit = (max) =>
    rateLimit({
      windowMs: 60000,
      limit: max,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many requests. Please retry in a minute.' },
    })
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  api.get('/health', (req, res) => {
    check(models.db.readyState === 1, 503, 'Database unavailable.')
    res.json({ status: 'ok' })
  })
  api.post('/auth/signup', limit(20), async (req, res) =>
    res.status(201).json(await auth.signup(req.body)),
  )
  api.post('/auth/login', limit(30), async (req, res) => res.json(await auth.login(req.body)))
  api.post('/auth/logout', auth.requireUser, auth.logout)
  api.get('/matches', async (req, res) => {
    const { seq } = await current(models)
    const ball = await models.Ball.findOne({ matchId: 'demo', seq }).lean()
    const { game, innings, over, next, score } = ball
    res.json({
      matches: [
        {
          id: 'demo',
          teams: ['India', 'Australia'],
          status: 'live',
          format: 'T20',
          seq,
          game,
          innings,
          over,
          next,
          score,
        },
      ],
    })
  })

  // All endpoints below belong to /api/matches/demo.
  api.use(
    '/matches/:id',
    (req, res, next) => {
      check(req.params.id === 'demo', 404, 'Unknown match.')
      next()
    },
    match,
  )
  match.get('/time', async (req, res) =>
    res.json({ seq: (await current(models)).seq, serverTime: Date.now() }),
  )
  match.get('/state', async (req, res) => {
    const user = await auth.current(req)
    const [balls, chat, table, mine] = await Promise.all([
      snapshot(models),
      recentChat(models),
      leaderboard(models),
      picks(models, user),
    ])
    res.json({
      balls,
      chat,
      leaderboard: table,
      picks: mine,
      authenticated: Boolean(user),
      modelConfigured: Boolean(env.LLM_API_KEY),
      serverTime: Date.now(),
    })
  })
  match.get('/balls', async (req, res) => {
    const since = cursor(req.query.since)
    const { seq } = await current(models)
    // Stream a complete JSON array without buffering months of history in Node.
    res.type('json').write('{"balls":[')
    let first = true
    for (let from = since; from < seq && !res.destroyed; from += 300) {
      const balls = await range(models, from, Math.min(seq, from + 300))
      const chunk = balls.map((ball) => JSON.stringify(ball)).join(',')
      if (!res.write((first ? '' : ',') + chunk)) {
        await new Promise((resolve) => {
          function done() {
            res.off('drain', done)
            res.off('close', done)
            resolve()
          }
          res.once('drain', done)
          res.once('close', done)
        })
      }
      first = false
    }
    res.end(']}')
  })
  match.post('/simulate', auth.requireUser, async (req, res) => {
    check(req.user.role === 'admin', 403, 'Only an admin can start a delivery.')
    res.json({ ball: await live.play(true) })
  })
  match.get('/predictions', auth.requireUser, async (req, res) =>
    res.json({ predictions: await picks(models, req.user) }),
  )
  match.post('/predictions', auth.requireUser, async (req, res) => {
    res.status(201).json({ prediction: await predict(models, req.user, req.body) })
  })
  match.get('/leaderboard', async (req, res) => res.json({ leaderboard: await leaderboard(models) }))
  match.get('/chat', async (req, res) => res.json({ messages: await recentChat(models) }))
  match.post('/chat', auth.requireUser, limit(120), async (req, res) => {
    const message = await sendChat(models, env, req.user, req.body)
    live.publish({ type: 'chat', message })
    res.status(201).json({ message })
  })
  match.post('/ask', limit(60), async (req, res) => {
    const question = clean(req.body.question, 240, 'question')
    res.json(await ask(env, question, await snapshot(models)))
  })
  match.get('/summary', async (req, res) => {
    const balls = await snapshot(models)
    const last = balls.findLast((b) => b.score.legalBalls === 120)
    if (!last) return res.json({ summary: null })
    const { game, innings } = last
    const report = await models.Report.findOne({ matchId: 'demo', game, innings }, '-_id').lean()
    res.json({ summary: report || summary(balls.filter((b) => b.innings === innings)) })
  })
  match.get('/push', (req, res) => res.json({ key: push.key }))
  match.post('/push', limit(15), async (req, res) => {
    await push.subscribe(req.body)
    res.status(201).json({ ok: true })
  })
  api.use((req, res) => res.status(404).json({ error: 'API route not found.' }))
  return api
}

export function errors(err, req, res, next) {
  if (res.headersSent) return next(err)
  if (err.code === 11000)
    return res.status(409).json({ error: 'This email or prediction already exists.' })
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' })
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message })
  console.error('Request failed', req.method, req.path, err.name)
  res.status(err.status || 500).json({ error: 'Service unavailable. Please retry.' })
}
