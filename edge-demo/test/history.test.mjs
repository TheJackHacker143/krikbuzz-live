import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from '../server/sqlite.mjs'
import { clockFor, historyReader, range } from '../server/db.mjs'
import { size, TICK } from '../server/cricket.mjs'

test('long reconnect reads one fixture, matches stored rows and stops at the snapshot', async () => {
  const db = open()
  try {
    await clockFor(db)
    const end = 6 * size + 19
    db.raw.prepare('UPDATE clock SET epoch=?').run(Date.now() - TICK * end)
    const clock = await clockFor(db)
    const baseline = await range(db, clock, 13, end)
    let queries = 0
    const count = {
      prepare(sql) {
        queries++
        return db.prepare(sql)
      },
    }
    const read = await historyReader(count, clock, 13, end)
    const result = []
    for (let after = 13; after < end; after += 128) result.push(...(await read(after, after + 128)))
    assert.equal(queries, 1)
    assert.deepEqual(result, baseline)
    assert.deepEqual(await read(end, end + 10), [])
    const recent = await historyReader(db, clock, end - 2, end)
    assert.deepEqual(await recent(end - 2, end + 2), baseline.slice(-2))
  } finally {
    db.close()
  }
})
