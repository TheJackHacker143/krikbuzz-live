import React from 'react'
import { Trophy, Medal } from 'lucide-react'

export function Leaders({ live }) {
  return (
    <section className="panel other">
      <div className="heading">
        <Trophy size={23} />
        <h2>Leaderboard</h2>
      </div>
      <p>All demo rounds · Ranked by points, then exact picks.</p>
      {!live.leaders.length ? (
        <div className="empty">
          <Medal size={42} />
          <h3>The first spot is open</h3>Make a prediction and finish an over to appear here.
        </div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Fan</th>
              <th>Picks</th>
              <th>Exact</th>
              <th>Points</th>
            </tr>
          </thead>
          <tbody>
            {live.leaders.map((a, i) => (
              <tr key={a.id}>
                <td>
                  <b>{i + 1}.</b> {a.name} {a.id === live.session?.user.id ? '(you)' : ''}
                </td>
                <td>{a.played}</td>
                <td>{a.exact}</td>
                <td>
                  <b>{a.points}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
