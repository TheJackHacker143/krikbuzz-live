import { TICK, fixture, slotOf, gameOf, nextOver } from './cricket.mjs'
import { cachedCall } from './calls.mjs'
import { settle } from './predictions.js'

// seq keeps increasing. Only the position in the 247-ball script resets.
export function makeBall(seq, timestamp = Date.now()) {
  const delivery = fixture[slotOf(seq)]
  return {
    ...delivery,
    type: 'ball',
    matchId: 'demo',
    seq,
    timestamp,
    game: gameOf(seq),
    next: nextOver(seq),
    commentary: cachedCall(delivery, seq),
    source: 'offline',
  }
}

export async function seed({ db, Match, Ball, Counter }) {
  if (await Match.exists({ _id: 'demo' })) return
  // Start partway through an innings so the first visitor has a useful scorecard.
  const seq = 65
  const now = Date.now()
  const balls = Array.from({ length: seq }, (_, i) => makeBall(i + 1, now - (seq - i - 1) * TICK))
  try {
    await db.transaction(async (session) => {
      await new Match({ _id: 'demo', seq, nextAt: now + TICK, revision: 0 }).save({ session })
      await new Counter({ _id: 'demo', value: 0 }).save({ session })
      await Ball.insertMany(balls, { session })
    })
  } catch (error) {
    // A second server may have finished setup while we were starting.
    if (error.code !== 11000 || !(await Match.exists({ _id: 'demo' }))) throw error
  }
}

export function current({ Match }) {
  return Match.findById('demo').lean()
}

export function range({ Ball }, since, until) {
  return Ball.find({ matchId: 'demo', seq: { $gt: since, $lte: until } }, '-_id')
    .sort({ seq: 1 })
    .lean()
}

export async function snapshot(models) {
  const { seq } = await current(models)
  return range(models, seq - slotOf(seq) - 1, seq)
}

export async function advance({ db, Match, Ball, Prediction }, manual = false) {
  // The Match update, Ball insert and points commit together or all roll back.
  return db.transaction(async (session) => {
    const now = Date.now()
    const filter = { _id: 'demo' }
    if (!manual) filter.nextAt = { $lte: now }
    const match = await Match.findOneAndUpdate(
      filter,
      { $inc: { seq: 1 }, $set: { nextAt: now + TICK } },
      { session, returnDocument: 'after' },
    )
    if (!match) return null
    const ball = makeBall(match.seq, now)
    await new Ball(ball).save({ session })
    if (ball.overComplete) await settle(Prediction, ball, session)
    return ball
  })
}
