import { complete, select } from './provider.js'
import { summary } from '../../src/stats.js'
import { resultText } from '../cricket.mjs'

// Constrained generation. The model can reorder and punctuate two facts,
// but it cannot add a number, player or claim that was absent from the ball.
export async function commentary(env, ball) {
  const subject = ball.extra ? ball.bowler : ball.batter
  const action = subject + ' ' + ball.shot
  const result = resultText[ball.code]
  const line = await complete(
    env,
    'Write one live cricket commentary line. Use both supplied phrases verbatim, in either order. Separate them with punctuation. No other words or quotes.',
    { action, result },
  )
  if (!line || line.length > 180 || /[\r\n]/.test(line)) return null
  const normalize = (s) =>
    s
      .toLowerCase()
      .replace(/[.,!—: ]+/g, ' ')
      .trim()
  const valid = [action + ' ' + result, result + ' ' + action].map(normalize)
  return valid.includes(normalize(line)) ? line : null
}

export async function recap(env, balls) {
  const options = [summary(balls), summary(balls, 1)]
  const id = await select(
    env,
    'Choose the clearer cricket innings report and three highlights.',
    options,
    ['0', '1'],
  )
  return { ...options[Number(id)], source: id === null ? 'scorecard' : 'llm' }
}
