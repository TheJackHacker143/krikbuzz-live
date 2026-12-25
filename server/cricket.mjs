// A fixed T20 fixture is replayed. Absolute sequence numbers never wrap.
export const TICK = 2000
export const buckets = ['0-5', '6-10', '11+']
export function bucket(runs) {
  if (runs <= 5) return '0-5'
  if (runs <= 10) return '6-10'
  return '11+'
}
export function points(guess, result) {
  if (guess === result) return 10
  const distance = Math.abs(buckets.indexOf(guess) - buckets.indexOf(result))
  if (distance === 1) return 3
  return 0
}
export const overs = (n) => Math.floor(n / 6) + '.' + (n % 6)
const teams = [
  [
    'Rohit Sharma',
    'Shubman Gill',
    'Virat Kohli',
    'Suryakumar Yadav',
    'Rishabh Pant',
    'Hardik Pandya',
    'Ravindra Jadeja',
    'Axar Patel',
    'Arshdeep Singh',
    'Jasprit Bumrah',
    'Mohammed Siraj',
  ],
  [
    'Travis Head',
    'Matt Short',
    'Mitchell Marsh',
    'Glenn Maxwell',
    'Josh Inglis',
    'Tim David',
    'Marcus Stoinis',
    'Pat Cummins',
    'Mitchell Starc',
    'Adam Zampa',
    'Josh Hazlewood',
  ],
]
// W = bowled, w = wide, n = no-ball with no runs off the bat.
const scripts = [
  [
    '140012',
    '011w104',
    '4W1100',
    '061120',
    '14014w1',
    '104410',
    '2011W1',
    '101201',
    '411011',
    '012106',
    '110421',
    '1210W4',
    '14n1101',
    '014201',
    '116402',
    'W02114',
    '141610',
    '610W21',
    '14140w2',
    '611W42',
  ],
  [
    '041011',
    '114024',
    'w10W102',
    '401410',
    '610102',
    '104114',
    '021101',
    '110W14',
    '421011',
    '101112',
    '014410',
    '21n0411',
    '16021W',
    '214011',
    '601410',
    '41W021',
    '141104',
    '1162w10',
    '041W21',
    '161046',
  ],
]
const shots = {
  0: [
    'defends back to the bowler',
    'finds the fielder at cover',
    'plays and misses',
    'blocks on the front foot',
  ],
  1: ['nudges it to square leg', 'pushes into the covers', 'works it behind point', 'taps it to mid-on'],
  2: ['drives into the gap at cover', 'clips it through midwicket', 'cuts behind point'],
  4: [
    'drives past mid-off',
    'sweeps to the square-leg rope',
    'cuts through backward point',
    'pierces the covers',
  ],
  6: ['lofts it over long-on', 'pulls over deep midwicket', 'launches over the sight screen'],
  W: ['is bowled through the gate', 'loses the off stump', 'is beaten by a straight yorker and bowled'],
  w: ['goes down the leg side', 'goes too far outside off'],
  n: ['oversteps the crease'],
}
export const resultText = {
  0: 'No run',
  1: 'One run',
  2: 'Two runs',
  4: 'Four',
  6: 'Six',
  W: 'Bowled',
  w: 'Wide',
  n: 'No-ball',
}
export function describe(b, style = 0) {
  const subject = 'wn'.includes(b.code) ? b.bowler : b.batter
  const call = resultText[b.code]
  return [
    subject + ' ' + b.shot + '. ' + call + '.',
    call + '! ' + subject + ' ' + b.shot + '.',
    subject + ' ' + b.shot + ' — ' + call.toLowerCase() + '.',
  ][style]
}
export function simulate(innings, script) {
  // on and off hold player indexes for the striker and non-striker.
  let runs = 0,
    wickets = 0,
    legalBalls = 0,
    extras = 0,
    on = 0,
    off = 1
  const team = teams[innings - 1],
    opposition = teams[2 - innings],
    balls = []
  script.forEach((codes, i) => {
    let overRuns = 0,
      legal = 0
    const bowler = opposition[[8, 9, 10, 8, 9, 10, 6, 7, 6, 7, 5, 7, 6, 5, 7, 6, 10, 9, 8, 9][i]]
    for (const code of codes) {
      const isLegal = !'wn'.includes(code),
        wicket = code === 'W'
      const batRuns = Number(code) || 0,
        total = batRuns + Number(!isLegal)
      const batter = team[on]
      runs += total
      overRuns += total
      extras += Number(!isLegal)
      // Wide aur no-ball par run milta hai, legal ball count same rehta hai.
      if (isLegal) {
        legal++
        legalBalls++
      }
      if (wicket) {
        wickets++
        on = wickets + 1
      }
      // Change ends for an odd run and again at the end of the over.
      if (batRuns % 2) [on, off] = [off, on]
      if (legal === 6) [on, off] = [off, on]
      const choices = shots[code]
      const ball = {
        innings,
        over: i + 1,
        ball: legal + Number(!isLegal),
        code,
        batter,
        bowler,
        shot: choices[(balls.length * 7 + i + innings) % choices.length],
        runs: total,
        batRuns,
        wicket,
        isLegal,
        extra: code === 'n' ? 'no-ball' : code === 'w' ? 'wide' : null,
        striker: team[on],
        nonStriker: team[off],
        overRuns,
        overComplete: legal === 6,
        score: {
          runs,
          wickets,
          extras,
          legalBalls,
          overs: overs(legalBalls),
          runRate: +((runs * 6) / (legalBalls || 1)).toFixed(2),
        },
      }
      ball.commentary = describe(ball, (balls.length + i) % 3)
      balls.push(ball)
    }
    if (legal !== 6) throw Error('Bad over ' + (i + 1))
  })
  return balls
}
export const fixture = scripts.flatMap((script, i) => simulate(i + 1, script))
export const size = fixture.length
export const target = fixture.findLast((b) => b.innings === 1).score.runs + 1
export const gameOf = (seq) => Math.floor((seq - 1) / size) + 1
export const slotOf = (seq) => (seq - 1) % size
export function nextOver(seq) {
  // Even a wide on the first delivery locks that over.
  const curr = fixture[slotOf(seq)]
  let start = seq + 1
  while (fixture[slotOf(start)].over === curr.over) start++
  let finish = start
  while (!fixture[slotOf(finish)].overComplete) finish++
  const { innings, over } = fixture[slotOf(start)]
  return { game: gameOf(start), innings, over, start, finish }
}
