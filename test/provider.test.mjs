import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { client, listen, playground } from './support.mjs'
import { recap, commentary } from '../server/ai/commentary.js'
import { fixture } from '../server/cricket.mjs'
import { generateVAPIDKeys } from 'web-push'

test('a slow provider cannot hold up the ball, a valid line is saved and invented content is rejected', async () => {
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  let invalid = false
  const provider = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const { messages } = JSON.parse(body)
    const data = JSON.parse(messages[1].content)
    let content = '1'
    if (data.action) {
      assert.deepEqual(Object.keys(data).sort(), ['action', 'result'])
      await gate
      content = data.result + '! ' + data.action + '.'
    }
    if (data.question) content = 'top'
    if (data.text) content = 'block'
    if (invalid) content = 'Someone scored 999!'
    res.end(JSON.stringify({ choices: [{ message: { content } }] }))
  })
  provider.listen(0, '127.0.0.1')
  await once(provider, 'listening')
  const config = { LLM_API_KEY: randomUUID(), LLM_URL: 'http://127.0.0.1:' + provider.address().port }
  const app = await playground(false, config)
  try {
    const call = client(app.origin)
    const fan = await listen(app.origin, 65)
    const ball = await app.live.play(true)
    const event = await fan.until((e) => e.type === 'ball', 1600)
    assert.ok(event.commentary && event.seq === ball.seq)
    assert.equal(
      fan.events.some((e) => e.type === 'commentary'),
      false,
    )
    release()
    const line = await fan.until((e) => e.type === 'commentary')
    assert.equal(line.seq, 66)
    const replay = await call('matches/demo/balls?since=65')
    assert.equal(replay.data.balls[0].commentary, line.commentary)
    assert.equal(replay.data.balls[0].source, 'llm')
    const signup = await call('auth/signup', {
      email: 'ai@example.test',
      name: 'AI test',
      password: randomUUID(),
    })
    assert.equal(
      (await call('matches/demo/chat', { text: 'provider check' }, signup.data.token)).status,
      422,
    )
    const question = { question: 'Who is the top scorer?' }
    assert.equal((await call('matches/demo/ask', question)).data.source, 'llm + scorecard')
    const report = await recap(
      config,
      fixture.filter((b) => b.innings === 1),
    )
    assert.equal(report.source, 'llm')
    assert.equal(report.highlights.length, 3)
    invalid = true
    assert.equal(await commentary(config, fixture[0]), null)
    assert.ok(!(await call('matches/demo/ask', question)).data.answer.includes('999'))
    fan.socket.close()
  } finally {
    release()
    await app.close()
    provider.close()
  }
})

test('opt-in push stores a supported subscription and rejects invalid destinations without sending', async () => {
  const { publicKey, privateKey } = generateVAPIDKeys()
  const app = await playground(false, {
    VAPID_PUBLIC_KEY: publicKey,
    VAPID_PRIVATE_KEY: privateKey,
    VAPID_SUBJECT: 'mailto:test@example.test',
  })
  try {
    const call = client(app.origin)
    const path = 'matches/demo/push'
    assert.equal((await call(path)).data.key, publicKey)
    assert.equal((await call(path, { endpoint: 'https://example.test/invalid' })).status, 400)
    const sub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/' + randomUUID(),
      keys: {
        auth: Buffer.alloc(16).toString('base64url'),
        p256dh: generateVAPIDKeys().publicKey,
      },
    }
    assert.equal((await call(path, sub)).status, 201)
    assert.equal(await app.models.Subscription.countDocuments(), 1)
  } finally {
    await app.close()
  }
})
