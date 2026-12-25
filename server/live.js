import { advance, current, range } from './match.js'
import { leaderboard } from './predictions.js'
import { commentary, recap } from './ai/commentary.js'
import { connectBus } from './bus.js'
import { fixture, slotOf, TICK } from './cricket.mjs'

export async function startLive(models, env, hub, push, auto) {
  const initial = await current(models)
  let last = initial.seq
  const bus = await connectBus(env.REDIS_URL, receive)
  const calls = new Map()
  function receive(event) {
    if (event.type === 'ball') {
      if (event.seq <= last) return
      // A missing Redis message will be recovered by sync() using MongoDB.
      if (event.seq !== last + 1) return
      last = event.seq
    }
    hub.broadcast(event)
  }
  function publish(event) {
    receive(event)
    bus.publish(event)
  }
  async function sync(high) {
    if (high <= last) return
    for (const ball of await range(models, last, high)) receive(ball)
  }

  // Async extras run only AFTER the durable ball has gone out.
  async function enrich(ball) {
    if (!env.LLM_API_KEY) return
    const slot = slotOf(ball.seq)
    // The simulator repeats the exact delivery. Reuse approved wording for the same inputs.
    const line = calls.get(slot) || (await commentary(env, fixture[slot]))
    if (!line) return
    calls.set(slot, line)
    const change = { commentary: line, source: 'llm' }
    await models.Ball.updateOne({ matchId: 'demo', seq: ball.seq }, { $set: change })
    publish({ type: 'commentary', seq: ball.seq, ...change })
  }
  async function report(ball) {
    const { game, innings } = ball
    const balls = await models.Ball.find({ matchId: 'demo', game, innings }).sort({ seq: 1 }).lean()
    const summary = await recap(env, balls)
    await models.Report.updateOne(
      { matchId: 'demo', game, innings },
      { $set: summary },
      { upsert: true },
    )
    publish({ type: 'summary', game, summary })
  }
  function background(work) {
    work.catch(() => console.warn('An optional match update was unavailable.'))
  }
  async function play(manual = false) {
    const ball = await advance(models, manual)
    if (!ball) return null
    if (ball.seq > last + 1) await sync(ball.seq - 1)
    publish(ball)
    background(enrich(ball))
    background(push.notify(ball))
    if (ball.overComplete)
      background(
        leaderboard(models).then((leaderboard) => publish({ type: 'leaderboard', leaderboard })),
      )
    if (ball.score.legalBalls === 120) background(report(ball))
    return ball
  }

  // Target the next absolute deadline, without adding the last write's duration.
  // MongoDB still decides which hub owns each delivery.
  let closed = false
  let timer
  function schedule(deadline) {
    if (!closed) timer = setTimeout(tick, Math.max(0, deadline - Date.now()))
  }
  async function tick() {
    if (closed) return
    try {
      const ball = await play()
      if (ball) return schedule(ball.timestamp + TICK)
      // Another hub or an admin may already have advanced the clock.
      const match = await current(models)
      await sync(match.seq)
      schedule(match.nextAt)
    } catch {
      console.warn('Match timer will retry.')
      schedule(Date.now() + 250)
    }
  }
  if (auto) schedule(initial.nextAt)
  return {
    play,
    publish,
    close() {
      closed = true
      clearTimeout(timer)
      bus.close()
    },
  }
}
