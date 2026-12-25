// Sends four sample prompts. Never prints any key, full request or provider error.
import { fixture } from '../server/cricket.mjs'
import { makeBall } from '../server/match.js'
import { commentary, recap } from '../server/ai/commentary.js'
import { ask } from '../server/ai/ask.js'
import { select } from '../server/ai/provider.js'
const env = process.env
if (!env.LLM_API_KEY) throw Error('Set LLM_API_KEY in your private environment first.')
const log = fixture.filter((b) => b.innings === 1).map((b, i) => makeBall(i + 1))
const checks = {
  commentary: Boolean(await commentary(env, log[0])),
  question: (await ask(env, 'Who is the top scorer?', log)).source === 'llm + scorecard',
  summary: (await recap(env, log)).source === 'llm',
  moderation:
    (await select(
      env,
      'Classify harassment and personal insults as block.',
      { text: 'You are a worthless clown.' },
      ['block', 'allow'],
    )) === 'block',
}
console.table(checks)
if (Object.values(checks).includes(false)) process.exitCode = 1
