import { blocked } from './ai/moderate.js'
import { check, clean } from './validation.js'

export function recentChat({ Chat }, after = 0) {
  return Chat.find({ matchId: 'demo', id: { $gt: after } }, '-_id')
    .sort({ id: -1 })
    .limit(80)
    .lean()
    .then((rows) => rows.reverse())
}
export async function sendChat(models, env, user, input) {
  const text = clean(input.text, 280, 'message')
  const { db, User, Chat, Counter } = models
  check(!(await blocked(env, text)), 422, 'Keep it friendly. Please rephrase your message.')
  // Reserve one slot across all tabs and servers. Never hold a transaction open for AI.
  await db.transaction(async (session) => {
    const now = Date.now()
    const sender = await User.findById(user.id).session(session)
    sender.chatTimes = sender.chatTimes.filter((time) => time > now - 10000)
    check(sender.chatTimes.length < 5, 429, 'Slow down. Five messages every ten seconds.')
    sender.chatTimes.push(now)
    await sender.save({ session })
  })
  return db.transaction(async (session) => {
    const counter = await Counter.findByIdAndUpdate(
      'demo',
      { $inc: { value: 1 } },
      { returnDocument: 'after', session },
    )
    const message = {
      matchId: 'demo',
      id: counter.value,
      userId: user.id,
      name: user.name,
      text,
      ts: Date.now(),
    }
    await new Chat(message).save({ session })
    return message
  })
}
