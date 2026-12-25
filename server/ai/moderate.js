import { select } from './provider.js'
const words = (s) =>
  s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\u200b-\u200f]/g, '')
    .replace(/[013@$]/g, (c) => ({ 0: 'o', 1: 'i', 3: 'e', '@': 'a', $: 's' })[c])
    .match(/[a-z]+/g) || []
// Obvious abuse is rejected locally even if the provider is unavailable.
function abusive(text) {
  const tokens = words(text),
    joined = tokens.join(' ')
  if (
    /\b(f+u+c+k\w*|fck|sh[i]+t\w*|bitch\w*|asshole\w*|bastard|idiots?|morons?|dumbass|stupid|loser|retard\w*|scum|slut|whore|nigg\w+|chuti\w*|madarch\w*|bhench\w*|behench\w*|bsdk|kys|kill yourself|i hate you|go die|i will kill|you suck)\b/i.test(
      joined,
    ) ||
    /f[\W_]*u?[\W_]*c[\W_]*k|you are (a )?(piece of )?(trash|garbage)|चूतिया|मादरचोद/i.test(text)
  )
    return true
  return false
}
export async function blocked(env, text) {
  if (abusive(text)) return true
  const id = await select(
    env,
    'Classify chat. Block harassment, insults, abusive slurs, hate or threats in any language, including disguised abuse. Allow ordinary criticism of play.',
    { text },
    ['block', 'allow'],
  )
  return id === 'block'
}
