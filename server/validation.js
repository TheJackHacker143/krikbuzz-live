export function check(ok, status, message) {
  if (!ok) throw Object.assign(new Error(message), { status })
}
export function clean(input, maxLength, label) {
  const value = typeof input === 'string' ? input.trim() : ''
  check(value.length > 0 && value.length <= maxLength, 400, 'Check your ' + label + '.')
  return value
}
export function cursor(value = '0') {
  check(
    typeof value === 'string' && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)),
    400,
    'Invalid cursor.',
  )
  return Number(value)
}
