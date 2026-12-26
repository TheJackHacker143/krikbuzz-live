import test from 'node:test'
import assert from 'node:assert/strict'
import { lines } from '../server/generated.mjs'
import { fixture, describe } from '../server/cricket.mjs'
import { cachedCall } from '../server/calls.mjs'
import { ask, blocked } from '../server/ai.mjs'

test('all LLM calls belong to the legal language for the exact delivery', () => {
  assert.equal(lines.length, fixture.length)
  fixture.forEach((b, i) => {
    assert.ok([cachedCall(b, 1), cachedCall(b, 2), describe(b, 0)].includes(lines[i]))
    assert.doesNotMatch(lines[i], /[\n#@]/)
  })
})
test('a bad classifier cannot break clear questions, ordinary cheers or abuse checks', async (t) => {
  const env = { LLM_MODEL: 'SmolLM2-135M-Instruct', LLM_API_KEY: 'test-only' }
  const fake = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: 'block' } }] }),
  )
  for (const cheer of ['Hello', 'Great shot!', 'Well played', 'Test message 5', 'What a catch']) {
    assert.equal(await blocked(env, cheer), false)
  }
  assert.equal(await blocked(env, 'Such a filthy comment about you'), true)
  assert.equal(fake.mock.calls.length, 1)
  fake.mock.mockImplementation(async () => Response.json({ choices: [{ message: { content: 'score' } }] }))
  const result = await ask(env, 'Who is the top scorer?', fixture.slice(0, 142))
  assert.match(result.answer, /Virat Kohli.*74 runs/)
  assert.equal(result.source, 'scorecard')
  assert.equal(await blocked(env, 'I will hurt you'), true)
  const end = await ask({}, 'What is the target?', fixture)
  assert.doesNotMatch(end.answer, /Infinity|NaN/)
})
