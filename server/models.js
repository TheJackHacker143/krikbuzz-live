import mongoose from 'mongoose'
const { Schema } = mongoose

// Ek server process ke liye ek hi connection pool.
export async function openDatabase(uri) {
  const db = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 10000 }).asPromise()
  const hello = await db.db.admin().command({ hello: 1 })
  if (!hello.setName && hello.msg !== 'isdbgrid') {
    await db.close()
    throw Error('Use a MongoDB replica set for transactions, or start with npm run dev.')
  }

  function model(name, fields, unique) {
    const schema = new Schema(fields, { versionKey: false })
    if (unique) schema.index(unique, { unique: true })
    return db.model(name, schema)
  }

  const User = model(
    'User',
    {
      name: String,
      email: String,
      hash: String,
      role: { type: String, enum: ['fan', 'admin'], default: 'fan' },
      tokenVersion: { type: Number, default: 0 },
      chatTimes: [Number],
    },
    { email: 1 },
  )
  const Match = model('Match', { _id: String, seq: Number, nextAt: Number, revision: Number })
  const Ball = model(
    'Ball',
    {
      matchId: String,
      seq: Number,
      game: Number,
      innings: Number,
      over: Number,
      ball: Number,
      type: String,
      code: String,
      runs: Number,
      batRuns: Number,
      wicket: Boolean,
      extra: String,
      isLegal: Boolean,
      batter: String,
      bowler: String,
      shot: String,
      striker: String,
      nonStriker: String,
      overRuns: Number,
      overComplete: Boolean,
      timestamp: Number,
      score: {
        runs: Number,
        wickets: Number,
        extras: Number,
        legalBalls: Number,
        overs: String,
        runRate: Number,
      },
      next: { game: Number, innings: Number, over: Number, start: Number, finish: Number },
      commentary: String,
      source: String,
    },
    { matchId: 1, seq: 1 },
  )
  const Prediction = model(
    'Prediction',
    {
      matchId: String,
      userId: String,
      name: String,
      game: Number,
      innings: Number,
      over: Number,
      start: Number,
      finish: { type: Number, index: true },
      bucket: String,
      actual: Number,
      points: { type: Number, default: null },
    },
    { matchId: 1, userId: 1, game: 1, innings: 1, over: 1 },
  )
  const Counter = model('Counter', { _id: String, value: Number })
  const Chat = model(
    'Chat',
    {
      matchId: String,
      id: Number,
      userId: String,
      name: String,
      text: String,
      ts: Number,
    },
    { matchId: 1, id: 1 },
  )
  const Report = model(
    'Report',
    {
      matchId: String,
      game: Number,
      innings: Number,
      title: String,
      highlights: [String],
      source: String,
    },
    { matchId: 1, game: 1, innings: 1 },
  )
  const Subscription = model(
    'Subscription',
    { endpoint: String, keys: { auth: String, p256dh: String } },
    { endpoint: 1 },
  )

  // Wait for uniqueness checks BEFORE accepting traffic.
  await Promise.all(Object.values(db.models).map((model) => model.init()))
  return { db, User, Match, Ball, Prediction, Chat, Counter, Report, Subscription }
}
