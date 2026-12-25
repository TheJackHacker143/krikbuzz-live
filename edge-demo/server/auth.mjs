import { one, run, nowSQL } from './db.mjs'
export function check(ok, status, message) {
  if (!ok) throw Object.assign(Error(message), { status })
}
export const field = (v, min, max) => {
  check(
    typeof v === 'string' && v.trim().length >= min && v.length <= max,
    400,
    'Enter ' + min + '–' + max + ' characters.',
  )
  return v.trim()
}
const raw = (s) => new TextEncoder().encode(s)
const hex = (buffer) =>
  Array.from(new Uint8Array(buffer), (x) => x.toString(16).padStart(2, '0')).join('')
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)))
const digest = async (text) => hex(await crypto.subtle.digest('SHA-256', raw(text)))
// Multiple passes stay inside the Workers per-call PBKDF2 iteration limit.
async function derive(password, salt) {
  let bytes = raw(password)
  for (let pass = 0; pass < 6; pass++) {
    const key = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveBits'])
    bytes = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: raw(salt + ':' + pass), iterations: 100000, hash: 'SHA-256' },
      key,
      256,
    )
  }
  return hex(bytes)
}
export async function limit(db, key, n, ms = 60000) {
  const interval = Math.floor(Date.now() / ms)
  const row = await one(
    db,
    `INSERT INTO limits(key,window,n) VALUES(?,?,1)
   ON CONFLICT(key) DO UPDATE SET n=CASE WHEN window=excluded.window THEN n+1 ELSE 1 END,window=excluded.window RETURNING n`,
    key,
    interval,
  )
  check(row.n <= n, 429, 'Too many requests. Please wait a moment.')
}
export async function auth(db, body, signup, env) {
  const email = field(body.email, 5, 180).toLowerCase()
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 400, 'Enter a valid email.')
  check(
    typeof body.password === 'string' && body.password.length >= 8 && body.password.length <= 128,
    400,
    'Use 8–128 password characters.',
  )
  const password = body.password
  await limit(db, 'auth:' + (await digest(email)), 15)
  const admin =
    env.ADMIN_EMAIL && env.ADMIN_PASSWORD?.length >= 12 && email === env.ADMIN_EMAIL.toLowerCase()
  if (signup) {
    const name = field(body.name, 2, 32)
    check(!admin, 409, 'Email already registered.')
    const salt = random()
    const saved = await one(
      db,
      'INSERT OR IGNORE INTO users(id,email,name,password) VALUES(?,?,?,?) RETURNING id',
      crypto.randomUUID(),
      email,
      name,
      salt + ':' + (await derive(password, salt)),
    )
    check(saved, 409, 'Email already registered.')
  } else if (admin) {
    check(password === env.ADMIN_PASSWORD, 401, 'Invalid login.')
    await run(
      db,
      "INSERT OR IGNORE INTO users(id,email,name,password,role) VALUES(?,?,'Match admin','','admin')",
      crypto.randomUUID(),
      email,
    )
  }
  const { password: hash, ...user } = (await one(db, 'SELECT * FROM users WHERE email=?', email)) || {}
  if (!signup && !admin) {
    const [salt, expected] = (hash || random() + ':').split(':')
    const got = await derive(password, salt)
    let diff = got.length ^ expected.length
    for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i)
    check(user.id && !diff && user.role === 'fan', 401, 'Invalid login.')
  }
  check(!admin || user.role === 'admin', 403, 'Admin identity conflict.')
  const token = random()
  await run(
    db,
    'INSERT INTO sessions VALUES(?,?,?)',
    await digest(token),
    user.id,
    Date.now() + 86400000,
  )
  return { token, user }
}
export async function identify(db, request) {
  const value = request.headers.get('Authorization') || ''
  if (!/^Bearer [a-f0-9]{64}$/.test(value)) return null
  const hash = await digest(value.slice(7))
  const u = await one(
    db,
    'SELECT id,name,email,role FROM users JOIN sessions ON uid=id WHERE digest=? AND expires>' + nowSQL,
    hash,
  )
  return u ? { ...u, hash } : null
}
