export type DiagnosticsLogLevel = 'info' | 'warn' | 'error'

export interface DiagnosticsLogEntry {
  readonly timestamp: string
  readonly level: DiagnosticsLogLevel
  readonly scope: string
  readonly message: string
  readonly detail?: string
}

export interface DiagnosticsLogInput {
  readonly timestamp?: string
  readonly level: DiagnosticsLogLevel
  readonly scope: string
  readonly message: string
  readonly detail?: string
}

export interface DiagnosticsLogBufferOptions {
  readonly capacity?: number
  readonly secrets?: readonly (string | undefined)[]
}

const defaultCapacity = 1_000
const maxSecrets = 256
const maxScopeChars = 200
const maxMessageChars = 8_192
const maxDetailChars = 4_096

const secretPatterns: readonly RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /\bsk-[A-Za-z0-9_-]{4,}/gi,
  /\btvly-[A-Za-z0-9_-]+/gi,
  /\bAIza[A-Za-z0-9_-]{20,}/g,
  /(?:"?(?:authorization|x-api-key|api[-_]?key|token|secret)"?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;'"}\]&]+)/gi,
]

function truncate(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value
  return value.slice(0, maxChars)
}

function validSecrets(secrets: readonly (string | undefined)[]): string[] {
  return secrets
    .filter((secret): secret is string => typeof secret === 'string' && secret.length >= 3)
    .toSorted((left, right) => right.length - left.length)
}

/** Bounded in-memory log with credential scrubbing. It never owns or reads prompts or attachments. */
export class DiagnosticsLogBuffer {
  private readonly capacity: number
  private readonly items: DiagnosticsLogEntry[] = []
  private readonly secrets = new Set<string>()

  constructor(capacityOrOptions: number | DiagnosticsLogBufferOptions = defaultCapacity) {
    const options = typeof capacityOrOptions === 'number' ? { capacity: capacityOrOptions } : capacityOrOptions
    const requested = options.capacity ?? defaultCapacity
    this.capacity = Number.isSafeInteger(requested) && requested > 0 ? requested : defaultCapacity
    if (options.secrets) this.registerSecrets(options.secrets)
  }

  get size(): number {
    return this.items.length
  }

  registerSecret(secret: string | undefined): void {
    if (typeof secret !== 'string') return
    const value = secret.trim()
    if (value.length < 3) return
    if (this.secrets.has(value)) return
    if (this.secrets.size >= maxSecrets) {
      const oldest = this.secrets.values().next().value
      if (typeof oldest === 'string') this.secrets.delete(oldest)
    }
    this.secrets.add(value)
  }

  registerSecrets(secrets: readonly (string | undefined)[]): void {
    for (const secret of secrets) this.registerSecret(secret)
  }

  scrub(text: string, extraSecrets: readonly (string | undefined)[] | string = []): string {
    let redacted = text
    const extra = typeof extraSecrets === 'string' ? [extraSecrets] : extraSecrets
    const values = validSecrets([...this.secrets, ...extra])
    for (const secret of values) redacted = redacted.split(secret).join('[REDACTED]')
    for (const pattern of secretPatterns) redacted = redacted.replace(pattern, '[REDACTED]')
    return redacted
  }

  push(entry: DiagnosticsLogInput): void
  push(level: DiagnosticsLogLevel, scope: string, message: string, detail?: string): void
  push(
    entryOrLevel: DiagnosticsLogInput | DiagnosticsLogLevel,
    scope?: string,
    message?: string,
    detail?: string,
  ): void {
    const entry: DiagnosticsLogInput =
      typeof entryOrLevel === 'string'
        ? {
            level: entryOrLevel,
            scope: scope ?? '',
            message: message ?? '',
            ...(detail === undefined ? {} : { detail }),
          }
        : entryOrLevel
    const timestamp =
      typeof entry.timestamp === 'string' && entry.timestamp.trim().length > 0
        ? entry.timestamp
        : new Date().toISOString()
    const next: DiagnosticsLogEntry = {
      timestamp,
      level: entry.level,
      scope: truncate(this.scrub(entry.scope), maxScopeChars),
      message: truncate(this.scrub(entry.message), maxMessageChars),
      ...(entry.detail === undefined ? {} : { detail: truncate(this.scrub(entry.detail), maxDetailChars) }),
    }
    this.items.push(next)
    if (this.items.length > this.capacity) this.items.splice(0, this.items.length - this.capacity)
  }

  info(scope: string, message: string, detail?: string): void {
    this.push('info', scope, message, detail)
  }

  warn(scope: string, message: string, detail?: string): void {
    this.push('warn', scope, message, detail)
  }

  error(scope: string, message: string, detail?: string): void {
    this.push('error', scope, message, detail)
  }

  entries(): readonly DiagnosticsLogEntry[] {
    return this.items.map(entry => ({ ...entry }))
  }

  snapshot(): readonly DiagnosticsLogEntry[] {
    return this.entries()
  }

  clear(): void {
    this.items.length = 0
  }
}
