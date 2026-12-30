const secretPatterns: readonly RegExp[] = [
  /Bearer\s+[A-Za-z0-9._~+/=-]{6,}/gi,
  /sk-ant-[A-Za-z0-9_-]{12,}/g,
  /sk-[A-Za-z0-9_-]{12,}/g,
  /AIza[A-Za-z0-9_-]{20,}/g,
  /(?:authorization|x-api-key)["']?\s*[:=]\s*["']?(?:(?:bearer|basic)\s+)?(?:\[REDACTED\]|[^\s,;'"}\]]+)/gi,
]

const omittedMarker = '[earlier stderr omitted]\n'

/** Removes known credential shapes and literal secret values from diagnostic text. */
export function redactSecrets(text: string, secrets: readonly (string | undefined)[]): string {
  let redacted = text
  const values = secrets
    .filter((secret): secret is string => typeof secret === 'string' && secret.length >= 6)
    .toSorted((left, right) => right.length - left.length)
  for (const secret of values) redacted = redacted.split(secret).join('[REDACTED]')
  for (const pattern of secretPatterns) redacted = redacted.replace(pattern, '[REDACTED]')
  return redacted
}

function tailWithinBytes(text: string, maxBytes: number): string {
  if (maxBytes <= 0) return ''
  const codePoints = Array.from(text)
  let bytes = 0
  let start = codePoints.length
  while (start > 0) {
    const point = codePoints[start - 1]
    if (point === undefined) break
    const size = Buffer.byteLength(point, 'utf8')
    if (bytes + size > maxBytes) break
    bytes += size
    start--
  }
  return codePoints.slice(start).join('')
}

/** Keeps a bounded, redacted tail of runtime stderr for failure diagnostics. */
export function boundStderrTail(
  raw: string,
  secrets: readonly (string | undefined)[],
  maxBytes = 4096,
  maxLines = 20,
): string | undefined {
  if (!raw || raw.trim() === '') return undefined

  const lines = raw.replace(/\r\n?/g, '\n').trimEnd().split('\n')
  const selected = maxLines > 0 ? lines.slice(-Math.floor(maxLines)) : []
  const redacted = redactSecrets(selected.join('\n'), secrets)
  const byteLimit = Number.isFinite(maxBytes) && maxBytes > 0 ? Math.floor(maxBytes) : 0
  if (Buffer.byteLength(redacted, 'utf8') <= byteLimit) return redacted || undefined

  const markerBytes = Buffer.byteLength(omittedMarker, 'utf8')
  if (byteLimit <= markerBytes) return tailWithinBytes(omittedMarker, byteLimit) || undefined
  return `${omittedMarker}${tailWithinBytes(redacted, byteLimit - markerBytes)}`
}
