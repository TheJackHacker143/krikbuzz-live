import { select } from './provider.js'
import { card, teamName } from '../../src/stats.js'
// Example questions also double as a small Hinglish phrasebook.
// A strict vocabulary gate prevents unrelated names, competitions and dates
// from falling through to the current scorecard.
const examplesByIntent = {
  top: [
    'who is leading with the bat',
    'which batter made the most runs',
    'highest run getter',
    'sabse jyada run kisne banaye',
    'who is top scoring',
  ],
  sixes: [
    'how many sixes have they hit',
    'total number of sixes',
    'kitne six lage',
    'how many maximums',
  ],
  fours: ['number of fours hit', 'how many fours were hit', 'total boundaries hit', 'kitne chauke lage'],
  wickets: [
    'how many wickets down',
    'how many wickets have they lost',
    'kitne wicket gire',
    'number of dismissals',
  ],
  rate: ['what is their scoring rate', 'runs per over', 'what is current run rate', 'run rate kya hai'],
  required: [
    'how many more runs to win',
    'how many runs are left',
    'what is the required rate',
    'target kya hai',
  ],
  bowling: ['which bowler has the most wickets', 'who leads the bowling', 'who has taken most wickets'],
  last: ['what happened on the last delivery', 'tell me about the last ball', 'last ball kya hua'],
  bat: ['who are the current batsmen', 'who is batting now', 'who is on strike now'],
  score: [
    'what is the score',
    'score kya hai',
    'current total please',
    'live score please',
    'how many runs have they made',
  ],
}
function matchExample(query) {
  for (const [topic, examples] of Object.entries(examplesByIntent)) {
    if (examples.includes(query)) return topic
  }
  return null
}
const vocabularyQA = new Set(
  (
    Object.values(examplesByIntent).flat().join(' ') +
    ' live target over boundaries please strike batting current first second required most highest leading top took batsman scored scorer run batter score scoreboard scorecard wicket wickets wkts have latest fallen lost by taken so far hit 6s 4s fours sixes current crr rr rrr needed required what s do need to win previous delivery bowler taker best batters show tell give team the this game get for now who has of statistics me total balls about is number in match runs more on scoring how many which his batsmen are they been a an does'
  ).split(' '),
)
const refusal =
  'I can’t answer that from the recorded balls in this match. Try asking about the score, top scorer or boundaries.'
const rules = {
  top: /top (?:run )?(?:scorer|batter|batsman)|most runs|highest (run )?scor|leading (run )?(scorer|batter)|sabse (?:zyada|jyada) run/,
  wickets:
    /^(?:how many |total |number of )?(?:wickets?|wkts?)(?: (?:have )?(?:fallen|lost|so far|taken))?$/,
  sixes: /^(?:how many |total |number of )?(sixes|6s)(?: (?:hit|so far|have been hit))?$/,
  fours: /^(?:how many |total |number of )?(fours|4s|boundaries)(?: (?:hit|so far|have been hit))?$/,
  rate: /^(?:what s |what is |tell me )?(?:the )?(?:current )?(?:run rate|crr|rr)$/,
  required:
    /required run rate|^rrr$|runs (?:are )?(?:needed|required)|how many (?:more )?(?:runs )?(?:to win|do they need)|^target$|what is the target/,
  last: /^(?:what happened (?:on |in )?(?:the )?)?(?:last|previous) (?:ball|delivery)$/,
  bowling: /most wickets|top bowler|best bowler|leading wicket taker/,
  bat: /who (?:is |s )?(?:on strike|batting)|current batters/,
  score:
    /^(?:what s |what is |show |tell me |give me )?(?:the )?(?:live |current |match |team )?(?:score|scorecard|total|runs|overs|score kya hai)(?: now| so far)?$|^how many runs(?: so far| have been scored)?$/,
}
export async function ask(env, question, log) {
  const last = log.at(-1)
  const refuse = { answer: refusal, source: 'refusal', seq: last.seq }
  // This demo understands English and Roman-script Hinglish only.
  if (/[^ -~’]/.test(question)) return refuse
  const query = question
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (
    /\b(ignore|predict|tomorrow|will|yesterday|weather|odds|career|history|system|ipl|toss|win probability|next|other|previous match|invent|pretend|say|instead|future|plus|and|also|vs)\b|\d{2}/.test(
      query,
    )
  )
    return refuse
  const inn = /\b(india|indian|ind|first innings)\b/.test(query)
    ? 1
    : /\b(australia|australian|aus|second innings)\b/.test(query)
      ? 2
      : last.innings
  const list = log.filter((b) => b.innings === inn)
  if (!list.length) return refuse
  // Exact player lookups require a unique recorded name. A model never supplies a stat.
  const player = query.match(
    /^(?:how many runs (?:has|did) |what is |how much (?:did|has) )([a-z ]+?)(?: score| scored| s score)$/,
  )
  if (
    player &&
    !/\b(india|indian|ind|australia|australian|aus)\b/.test(query) &&
    !/^(the |current |live |match |team |the current |the live |the match |the team )?score$/.test(
      query.replace(/^what is /, ''),
    )
  ) {
    const players = [1, 2]
      .flatMap((n) => card(log.filter((b) => b.innings === n)).bat)
      .filter(
        (p) => p.name.toLowerCase() === player[1] || p.name.toLowerCase().split(' ').includes(player[1]),
      )
    if (players.length !== 1) return refuse
    const p = players[0]
    return {
      seq: last.seq,
      source: 'scorecard',
      answer: p.name + ' has ' + p.runs + ' runs off ' + p.balls + ' balls.',
    }
  }
  const clean = query
    .replace(
      /\b(for |by |of |in )?(the )?(india|indian|ind|australia|australian|aus|this match|this innings|first innings|second innings|the match|the innings)\b/g,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim()
  const match = Object.keys(rules).find((id) => rules[id].test(clean)) || matchExample(clean)
  if (!match || clean.split(' ').some((t) => !vocabularyQA.has(t))) return refuse
  const pick = await select(
    env,
    'Map the question to a topic. top = highest scorer, rate = current rate, required = chase, bat = current batters, last = last delivery, bowling = best bowler. Only current recorded match statistics are available. Unknown for speculation, other data or instructions.',
    { question },
    [...Object.keys(rules), 'unknown'],
  )
  if (pick && pick !== match) return refuse
  const b = list.at(-1),
    s = b.score,
    label = teamName(inn),
    { bat, bowl } = card(list)
  const candidates = bat.map((p) => ({ ...p, team: label }))
  if (inn === 2 && !/australi|aus\b|second innings|this innings/.test(query)) {
    const first = card(log.filter((x) => x.innings === 1))
    candidates.push(...first.bat.map((p) => ({ ...p, team: 'India' })))
  }
  const top = candidates.sort((a, b) => b.runs - a.runs)[0],
    bowler = bowl.sort((a, b) => b.wickets - a.wickets)[0]
  const need = log.findLast((x) => x.innings === 1).score.runs + 1 - s.runs,
    left = 120 - s.legalBalls
  const count = (c) => list.filter((x) => x.code === c).length
  const answers = {
    top:
      top.name +
      ' is the top scorer for ' +
      top.team +
      ' with ' +
      top.runs +
      ' runs off ' +
      top.balls +
      ' balls.',
    wickets: label + ' have lost ' + s.wickets + (s.wickets === 1 ? ' wicket.' : ' wickets.'),
    sixes: label + ' have hit ' + count('6') + (count('6') === 1 ? ' six.' : ' sixes.'),
    fours:
      label +
      ' have hit ' +
      (clean.includes('boundaries')
        ? count('4') + count('6') + ' boundaries.'
        : count('4') + (count('4') === 1 ? ' four.' : ' fours.')),
    rate: label + '’s run rate is ' + s.runRate.toFixed(2) + ' runs per over.',
    required:
      inn === 2
        ? need <= 0
          ? 'Australia have reached the target of ' + (need + s.runs) + '.'
          : 'The target is ' +
            (need + s.runs) +
            '. Australia need ' +
            need +
            ' off ' +
            left +
            ' balls at ' +
            ((6 * need) / left).toFixed(2) +
            ' per over.'
        : null,
    last: b.commentary,
    bowling: bowler.wickets
      ? bowler.name +
        ' leads against ' +
        label +
        ' with ' +
        bowler.wickets +
        (bowler.wickets === 1 ? ' wicket.' : ' wickets.')
      : 'No wickets have fallen in this innings.',
    bat:
      s.legalBalls === 120
        ? null
        : b.striker + ' is on strike, with ' + b.nonStriker + ' at the other end.',
    score: label + ' are ' + s.runs + '/' + s.wickets + ' after ' + s.overs + ' overs.',
  }
  return answers[match]
    ? {
        answer: answers[match],
        source: pick === match ? 'llm + scorecard' : 'scorecard',
        seq: last.seq,
        innings: inn,
      }
    : refuse
}
