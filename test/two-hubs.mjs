import { test } from 'node:test'
import assert from 'node:assert/strict'
import { playground, client, listen } from './support.mjs'
import { launch } from '../server/app.js'
import { randomUUID } from 'node:crypto'
test('one writer wins, both hubs deliver one ordered ball, chat crosses Redis', async () => {
  assert.ok(process.env.REDIS_URL, 'Supply REDIS_URL for an isolated test Redis')
  const first = await playground(false, { REDIS_URL: process.env.REDIS_URL })
  const second = await launch(first.env, { auto: false })
  try {
    const a = await listen(first.origin, 65)
    const b = await listen('http://127.0.0.1:' + second.port, 65)
    await first.models.Match.updateOne({ _id: 'demo' }, { $set: { nextAt: 0 } })
    const race = await Promise.all([first.live.play(), second.live.play()])
    assert.equal(race.filter(Boolean).length, 1)
    for (const fan of [a, b]) await fan.until((e) => e.type === 'ball' && e.seq === 66)
    const post = client(first.origin)
    const { data } = await post('auth/signup', {
      email: 'redis@example.test',
      name: 'Fan',
      password: randomUUID(),
    })
    await post('matches/demo/chat', { text: 'Super shot' }, data.token)
    await b.until((e) => e.type === 'chat' && e.message.text === 'Super shot')
    for (const fan of [a, b]) {
      assert.equal(fan.events.filter((e) => e.type === 'ball').length, 1)
      fan.socket.close()
    }
  } finally {
    await second.close()
    await first.close()
  }
})
