import { bucket, buckets, points, nextOver } from './cricket.mjs'
import { check } from './validation.js'

export async function predict({ db, Match, Prediction }, user, input) {
  check(buckets.includes(input.bucket), 400, 'Pick 0-5, 6-10 or 11+.')
  return db.transaction(async (session) => {
    // Both the first ball and a pick write the same Match. Mongo retries a racing pick
    // against the new seq, so even a first-ball wide shuts the window.
    const match = await Match.findByIdAndUpdate(
      'demo',
      { $inc: { revision: 1 } },
      { session, returnDocument: 'after' },
    )
    const next = nextOver(match.seq)
    check(
      input.innings === next.innings &&
        input.over === next.over &&
        (input.game === undefined || input.game === next.game) &&
        (input.start === undefined || input.start === next.start),
      409,
      'That over is locked. Pick the next over.',
    )
    const prediction = new Prediction({
      matchId: 'demo',
      userId: user.id,
      name: user.name,
      ...next,
      bucket: input.bucket,
    })
    return prediction.save({ session })
  })
}

export async function settle(Prediction, ball, session) {
  const result = bucket(ball.overRuns)
  for (const guess of buckets) {
    await Prediction.updateMany(
      { matchId: 'demo', finish: ball.seq, bucket: guess, points: null },
      { $set: { actual: ball.overRuns, points: points(guess, result) } },
      { session },
    )
  }
}

export function picks({ Prediction }, user) {
  if (!user) return []
  return Prediction.find({ matchId: 'demo', userId: user.id }, '-_id')
    .sort({ start: -1 })
    .limit(50)
    .lean()
}
export function leaderboard({ Prediction }) {
  return Prediction.aggregate([
    { $match: { matchId: 'demo', points: { $ne: null } } },
    {
      $group: {
        _id: '$userId',
        name: { $first: '$name' },
        points: { $sum: '$points' },
        played: { $sum: 1 },
        exact: { $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] } },
      },
    },
    { $sort: { points: -1, exact: -1, _id: 1 } },
    { $limit: 100 },
    { $project: { id: '$_id', _id: 0, name: 1, points: 1, played: 1, exact: 1 } },
  ])
}
