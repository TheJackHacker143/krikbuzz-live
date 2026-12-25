// Everything here is a projection of the public ball log, also used by the API.
export const teamName = (inn) => (inn === 1 ? 'India' : 'Australia')
export const decimalOvers = (n) => Math.floor(n / 6) + '.' + (n % 6)
export function card(list) {
  const batters = {},
    bowlers = {},
    overs = {}
  const batter = (name) => (batters[name] ??= { name, runs: 0, balls: 0, fours: 0, sixes: 0 })
  for (const b of list) {
    const bat = batter(b.batter)
    const bowl = (bowlers[b.bowler] ??= { name: b.bowler, runs: 0, balls: 0, wickets: 0 })
    bat.runs += b.batRuns
    if (b.extra !== 'wide') bat.balls++
    if (b.code === '4') bat.fours++
    if (b.code === '6') bat.sixes++
    if (b.wicket) {
      bat.out = b.bowler
      bowl.wickets++
    }
    bowl.runs += b.runs
    if (b.isLegal) bowl.balls++
    overs[b.over] = b.overRuns
  }
  const last = list.at(-1)
  if (last) {
    batter(last.striker)
    batter(last.nonStriker)
  }
  return { bat: Object.values(batters), bowl: Object.values(bowlers), overs, score: last?.score }
}
export function highlights(balls) {
  const { bat, overs, score } = card(balls)
  const best = bat.sort((a, b) => b.runs - a.runs)[0]
  const peak = Object.entries(overs).sort((a, b) => b[1] - a[1])[0]
  return [
    best.name + ' led with ' + best.runs + ' off ' + best.balls + '.',
    'Over ' + peak[0] + ' brought ' + peak[1] + ' runs.',
    balls.filter((b) => b.batRuns >= 4).length + ' boundaries and ' + score.extras + ' extras.',
  ]
}
export function summary(balls, style = 0) {
  const b = balls.at(-1),
    team = teamName(b.innings)
  const score = b.score.runs + '/' + b.score.wickets
  return {
    innings: b.innings,
    title: style
      ? team + ' close on ' + score
      : team + ' finish with ' + score + ' in ' + b.score.overs + ' overs',
    highlights: highlights(balls),
  }
}
