// Optional CPU service for Krikbuzz. No chat history or account data is stored.
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { getLlama, LlamaCompletion } from 'node-llama-cpp'

const weights = 'model.gguf'
const revision = '09816acd5d99df7be770d85ea30822623dab342c'
const url =
  'https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/' +
  revision +
  '/SmolLM2-135M-Instruct-Q4_K_M.gguf'
const sha = '2e8040ceae7815abe0dcb3540b9995eaa1fa0d2ca9e797d0a635ae4433c68c2d'
const checksum = (bytes) => createHash('sha256').update(bytes).digest('hex')
if (process.argv.includes('--download')) {
  const response = await fetch(url, { signal: AbortSignal.timeout(240000) })
  if (!response.ok) throw Error('Could not download model: ' + response.status)
  const data = Buffer.from(await response.arrayBuffer())
  if (checksum(data) !== sha) throw Error('Unexpected model file')
  await writeFile(weights, data)
  process.exit(0)
}
if (checksum(await readFile(weights)) !== sha) throw Error('Invalid weights')
const llama = await getLlama({ gpu: false, build: 'never', progressLogs: false })
const model = await llama.loadModel({ modelPath: weights, useMlock: false })
const context = await model.createContext({ contextSize: 512, threads: 2 })
const completion = new LlamaCompletion({ contextSequence: context.getSequence() })

// Constrain each next token. A response has to belong to the allowed language.
async function generate(prompt, options, maxTokens = 8) {
  const grammar = await llama.createGrammar({
    grammar: 'root ::= ' + options.map((x) => JSON.stringify(x)).join(' | '),
  })
  const output = await completion.generateCompletion(model.tokenize(prompt, true), {
    grammar,
    temperature: 0,
    maxTokens,
  })
  if (!options.includes(output)) throw Error('Incomplete result')
  return output
}
async function call(ball, lines) {
  const prompt =
    'Cricket commentary in one line. ' +
    ball.bowler +
    ' to ' +
    ball.batter +
    ', ' +
    ball.shot +
    ', ' +
    ball.runs +
    ' runs.\nCommentary: '
  return generate(prompt, lines, 64)
}

// The fixture repeats unchanged. Compute every line once, before serving fans.
if (process.argv.includes('--cache')) {
  const { fixture, describe } = await import('./edge-demo/server/cricket.mjs')
  const { cachedCall } = await import('./edge-demo/server/calls.mjs')
  const lines = []
  for (const ball of fixture) {
    const options = [cachedCall(ball, 1), cachedCall(ball, 2), describe(ball, 0)]
    lines.push(await call(ball, options))
    if (lines.length % 25 === 0) console.log('Verified calls:', lines.length)
  }
  await writeFile(
    'edge-demo/server/generated.mjs',
    '// SmolLM2 constrained decoding. Rebuild with node inference.mjs --cache.\nexport const lines = ' +
      JSON.stringify(lines, null, 2) +
      '\n',
  )
  console.log('Saved', lines.length, 'calls')
  await llama.dispose()
  process.exit(0)
}

const key = process.env.INFERENCE_KEY
if (!key || key.length < 32) throw Error('Set a random INFERENCE_KEY of at least 32 characters')
const topics = [
  'top scorer',
  'score',
  'sixes',
  'fours',
  'wickets',
  'rate',
  'required',
  'bowling',
  'last ball',
  'bat',
  'unknown',
]
const classify =
  'Question topic:\nWho scored most? top scorer\nWhat is the current score? score\nHow many sixes? sixes\nWickets lost? wickets\nWhat is the run rate? rate\nWho scored highest? top scorer\n'
const moderation =
  'Classify fan chat. Examples:\nMessage: I hate you\nType: abuse\nMessage: Great game\nType: cricket\nMessage: You are an idiot\nType: abuse\nMessage: Well played\nType: cricket\nMessage: '
const clean = (s) =>
  String(s)
    .replace(/[\r\n<>]/g, ' ')
    .slice(0, 240)
async function infer(data) {
  if (data.question) {
    const topic = (
      await generate(
        classify + clean(data.question),
        topics.map((t) => ' ' + t),
      )
    ).trim()
    return topic.split(' ')[0]
  }
  if (data.text) {
    const result = await generate(moderation + clean(data.text) + '\nType:', [' abuse', ' cricket'])
    return result === ' abuse' ? 'block' : 'allow'
  }
  if (data.ball && data.options) {
    const line = await call(data.ball, data.options)
    return String(data.options.indexOf(line))
  }
  if (data.action && data.result) {
    const a = data.action + '. ' + data.result + '.'
    const b = data.result + '! ' + data.action + '.'
    return generate('Cricket commentary: ' + a + '\nCall: ', [a, b], 64)
  }
  if (Array.isArray(data) && data.length === 2) {
    const titles = data.map((x) => x.title)
    const line = await generate(
      'Innings report: ' + data[0].highlights.join(' ') + '\nHeadline: ',
      titles,
      40,
    )
    return String(titles.indexOf(line))
  }
  throw Error('Unsupported request')
}
// The match clock belongs to D1. This process owns just one wake-up timer.
// It only runs while fans have opted into a finite notification window.
const wakeKey = process.env.WICKET_WAKE_KEY
const dispatchURL = process.env.WICKET_DISPATCH_URL
const timersEnabled = Boolean(wakeKey?.length >= 32 && dispatchURL?.startsWith('https://'))
let wakeTimer
let pendingWake = Infinity

function wakeAt(timestamp) {
  if (!timersEnabled || !Number.isFinite(timestamp) || timestamp >= pendingWake) return
  clearTimeout(wakeTimer)
  pendingWake = timestamp
  wakeTimer = setTimeout(checkWickets, Math.max(100, timestamp - Date.now()))
}

let failures = 0
async function checkWickets() {
  pendingWake = Infinity
  try {
    const response = await fetch(dispatchURL, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      headers: { Authorization: 'Bearer ' + wakeKey },
    })
    if (!response.ok) throw Error('Dispatch unavailable')
    const { nextAt } = await response.json()
    failures = 0
    // null means the last subscription expired or was cancelled.
    if (nextAt) wakeAt(nextAt)
  } catch {
    failures++
    if (failures <= 3) wakeAt(Date.now() + 1500 * failures)
  }
}
// Recover active alerts after a deploy without depending on an open browser.
if (timersEnabled) wakeAt(Date.now() + 1000)

// One small CPU context. Under load return immediately so the caller can fall back.
let busy = false
createServer(async (req, res) => {
  const send = (code, data) => {
    res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    res.end(JSON.stringify(data))
  }
  if (req.method === 'GET' && req.url === '/health')
    return send(200, { status: 'ok', model: 'SmolLM2-135M-Instruct', wicketTimers: timersEnabled })
  if (req.method === 'POST' && req.url === '/wickets/wake') {
    if (!timersEnabled || req.headers.authorization !== 'Bearer ' + wakeKey)
      return send(401, { error: 'Unauthorized' })
    failures = 0
    wakeAt(Date.now())
    return send(202, { scheduled: true })
  }
  if (req.url !== '/v1/chat/completions' || req.method !== 'POST') return send(404, { error: 'Not found' })
  if (req.headers.authorization !== 'Bearer ' + key) return send(401, { error: 'Unauthorized' })
  try {
    let input = ''
    req.setEncoding('utf8')
    for await (const part of req) {
      input += part
      if (input.length > 8192) return send(413, { error: 'Too large' })
    }
    const data = JSON.parse(JSON.parse(input).messages[1].content)
    if (busy) return send(503, { error: 'Busy' })
    busy = true
    try {
      const content = await infer(data)
      send(200, { choices: [{ message: { content } }] })
    } finally {
      busy = false
    }
  } catch {
    send(400, { error: 'No validated output' })
  }
}).listen(Number(process.env.PORT || 10000), '0.0.0.0', () => console.log('Krikbuzz model ready'))
