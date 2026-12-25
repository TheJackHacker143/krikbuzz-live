import { launch } from './app.js'
import { randomBytes } from 'node:crypto'

const env = { ...process.env }
let mongo
const local = process.argv.includes('--local') && env.NODE_ENV !== 'production'
if (local && !env.MONGODB_URI) {
  const { localMongo } = await import('../scripts/mongo.js')
  mongo = await localMongo(true)
  env.MONGODB_URI = mongo.getUri('krikbuzz')
  env.JWT_SECRET ||= randomBytes(32).toString('hex')
  // Only the isolated, loopback-only dev instance gets a sample account.
  env.HOST = '127.0.0.1'
}
if (!env.MONGODB_URI || !env.JWT_SECRET)
  throw Error('Set MONGODB_URI and JWT_SECRET or use npm run dev.')
if (env.NODE_ENV === 'production') env.HOST ||= '0.0.0.0'
const app = await launch(env)
if (mongo) {
  const { default: bcrypt } = await import('bcryptjs')
  const email = 'fan@example.test'
  const hash = await bcrypt.hash('CricketDemo24!', 11)
  await app.models.User.updateOne(
    { email },
    { $setOnInsert: { name: 'Demo fan', email, hash, role: 'fan' } },
    { upsert: true },
  )
}
console.log('Krikbuzz Live is listening on port', app.port)
console.log(env.LLM_API_KEY ? 'AI provider configured' : 'Using local scorecard rules and offline calls')
async function shutdown() {
  await app.close()
  if (mongo) await mongo.stop({ doCleanup: false })
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
