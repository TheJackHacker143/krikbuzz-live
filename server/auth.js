import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { randomBytes } from 'node:crypto'
import { check, clean } from './validation.js'

function credentials(input) {
  const email = clean(input.email, 254, 'email').toLowerCase()
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 400, 'Enter a valid email.')
  const password = input.password
  check(
    typeof password === 'string' && password.length >= 8 && Buffer.byteLength(password) <= 72,
    400,
    'Use at least 8 characters and at most 72 bytes for your password.',
  )
  return { email, password }
}

// Admin credentials come only from server configuration. Never promote an existing fan.
export async function setupAuth({ User }, env) {
  const secret = env.JWT_SECRET || randomBytes(32).toString('hex')
  if (secret.length < 32) throw Error('Set a longer JWT_SECRET (32 characters minimum).')
  if (env.ADMIN_EMAIL || env.ADMIN_PASSWORD) {
    const { email, password } = credentials({ email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD })
    const hash = await bcrypt.hash(password, 12)
    await User.updateOne(
      { email },
      { $setOnInsert: { email, hash, name: 'Match admin', role: 'admin' } },
      { upsert: true },
    )
    if (!(await User.exists({ email, role: 'admin' })))
      throw Error('Admin email is already used by a fan.')
  }

  function session(user) {
    const id = String(user._id)
    const token = jwt.sign({ sub: id, version: user.tokenVersion }, secret, {
      expiresIn: '7d',
      algorithm: 'HS256',
    })
    return { token, user: { id, name: user.name, email: user.email, role: user.role } }
  }
  async function signup(input) {
    const { email, password } = credentials(input)
    const name = clean(input.name, 40, 'name')
    const hash = await bcrypt.hash(password, 11)
    const user = await User.create({ email, name, hash, role: 'fan' })
    return session(user)
  }
  async function login(input) {
    const { email, password } = credentials(input)
    const user = await User.findOne({ email })
    check(user && (await bcrypt.compare(password, user.hash)), 401, 'Email or password did not match.')
    return session(user)
  }
  async function current(req) {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1]
    if (!token) return null
    let claims
    try {
      claims = jwt.verify(token, secret, { algorithms: ['HS256'] })
    } catch {
      return null
    }
    // Token se sirf ID lete hain. Role database se check karte hain.
    return User.findOne({ _id: claims.sub, tokenVersion: claims.version }).select('role name')
  }
  async function requireUser(req, res, next) {
    req.user = await current(req)
    check(req.user, 401, 'Sign in to continue.')
    next()
  }
  async function logout(req, res) {
    await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } })
    res.json({ ok: true })
  }
  return { signup, login, current, requireUser, logout }
}
