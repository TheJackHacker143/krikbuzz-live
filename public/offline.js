// The emergency scorecard has no framework, network, session or dynamic chunk dependencies.
const snapshot = JSON.parse(localStorage.getItem('kb:snapshot') || '[]')
if (snapshot.length) {
  const last = snapshot.at(-1)
  document.querySelector('#note').textContent =
    'Offline · Last ball #' + last.seq + ' · ' + new Date(last.timestamp).toLocaleString()
  const main = document.querySelector('main')
  function add(parent, tag, txt) {
    const el = document.createElement(tag)
    el.textContent = txt
    parent.appendChild(el)
    return el
  }
  for (const inn of [1, 2]) {
    const list = snapshot.filter((b) => b.innings === inn)
    if (!list.length) continue
    const { runs, wickets, overs, extras, runRate } = list.at(-1).score
    add(
      main,
      'h2',
      (inn === 1 ? 'India' : 'Australia') + ' ' + runs + '/' + wickets + ' (' + overs + ')',
    )
    add(main, 'p', 'Run rate ' + runRate.toFixed(2) + ' · Extras ' + extras)
    const players = new Map()
    for (const ball of list) {
      const p = players.get(ball.batter) || { runs: 0, balls: 0, out: false }
      p.runs += ball.batRuns
      if (ball.extra !== 'wide') p.balls++
      p.out = ball.wicket
      players.set(ball.batter, p)
    }
    const table = add(main, 'table', '')
    const heading = add(table, 'tr', '')
    for (const label of ['Batter', 'R', 'B']) add(heading, 'th', label)
    for (const [name, p] of players) {
      const row = add(table, 'tr', '')
      for (const value of [name + (p.out ? '' : ' *'), p.runs, p.balls]) add(row, 'td', value)
    }
  }
}
window.addEventListener('online', () => location.reload())
