import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
// Narrow D1-compatible adapter, so tests exercise the production SQL.
export function open(path = ':memory:') {
  const raw = new DatabaseSync(path)
  raw.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;')
  raw.exec('BEGIN IMMEDIATE')
  if (!raw.prepare("SELECT 1 FROM sqlite_master WHERE name='clock'").get())
    raw.exec(readFileSync(new URL('schema.sql', import.meta.url), 'utf8'))
  if (!raw.prepare("SELECT 1 FROM sqlite_master WHERE name='wicket_alerts'").get())
    raw.exec(readFileSync(new URL('alerts.sql', import.meta.url), 'utf8'))
  raw.exec('COMMIT')
  function prepare(sql, args = []) {
    const q = raw.prepare(sql)
    return {
      bind: (...values) => prepare(sql, values),
      run: () => q.run(...args),
      first: () => q.get(...args) ?? null,
      all: () => ({ results: q.all(...args) }),
    }
  }
  return {
    prepare,
    close: () => raw.close(),
    raw,
    batch(queries) {
      raw.exec('BEGIN IMMEDIATE')
      try {
        const results = queries.map((q) => q.run())
        raw.exec('COMMIT')
        return results
      } catch (e) {
        raw.exec('ROLLBACK')
        throw e
      }
    },
  }
}
