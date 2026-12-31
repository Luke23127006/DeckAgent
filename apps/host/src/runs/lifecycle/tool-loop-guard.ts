import { createHash } from 'node:crypto'

export interface ToolLoopGuardOptions {
  readonly consecutiveWarn?: number
  readonly consecutiveHalt?: number
  readonly repeatWarn?: number
  readonly repeatHalt?: number
}

export interface ToolLoopDecision {
  readonly action: 'ok' | 'warn' | 'halt'
  readonly reason?: 'consecutive-errors' | 'repeated-failure'
  readonly count: number
}

export interface ToolLoopGuard {
  record(name: string, args: unknown, isError: boolean, readOnly?: boolean): ToolLoopDecision
}

const readOnlyTools = new Set([
  'list_sources',
  'read_source',
  'read_external',
  'read_attachment',
  'read_research',
  'read_slide_draft',
  'read_generation_plan',
  'research_public',
  'fetch_url',
])

/** A read-only tool cannot change state, so its success does not prove that the failing work recovered. */
export function isReadOnlyToolName(name: string): boolean {
  return readOnlyTools.has(name)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function encodeCanonical(value: unknown, ancestors: Set<object>): string | undefined {
  if (value === null) return 'null'
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value)
  if (typeof value === 'number') return Number.isFinite(value) ? JSON.stringify(value) : 'null'
  if (typeof value === 'bigint') return JSON.stringify(value.toString())
  if (typeof value === 'undefined' || typeof value === 'function' || typeof value === 'symbol') return undefined
  if (Array.isArray(value)) {
    if (ancestors.has(value)) return JSON.stringify('[Circular]')
    ancestors.add(value)
    const items = value.map(item => encodeCanonical(item, ancestors) ?? 'null')
    ancestors.delete(value)
    return `[${items.join(',')}]`
  }
  if (isRecord(value)) {
    if (ancestors.has(value)) return JSON.stringify('[Circular]')
    ancestors.add(value)
    const entries: string[] = []
    for (const key of Object.keys(value).toSorted()) {
      const encoded = encodeCanonical(value[key], ancestors)
      if (encoded !== undefined) entries.push(`${JSON.stringify(key)}:${encoded}`)
    }
    ancestors.delete(value)
    return `{${entries.join(',')}}`
  }
  return undefined
}

/** Deterministic JSON text with sorted object keys; non-JSON values become null or are omitted like JSON does. */
export function canonicalJson(value: unknown): string {
  return encodeCanonical(value, new Set()) ?? 'null'
}

function failureKey(name: string, args: unknown): string {
  return createHash('sha256').update(canonicalJson({ name, args })).digest('hex')
}

export function createToolLoopGuard(options?: ToolLoopGuardOptions): ToolLoopGuard {
  const consecutiveWarn = options?.consecutiveWarn ?? 5
  const consecutiveHalt = options?.consecutiveHalt ?? 10
  const repeatWarn = options?.repeatWarn ?? 4
  const repeatHalt = options?.repeatHalt ?? 8
  const repeatCounts = new Map<string, number>()
  let consecutiveErrors = 0

  return {
    record(name, args, isError, readOnly = isReadOnlyToolName(name)) {
      const key = failureKey(name, args)
      if (!isError) {
        if (!readOnly) consecutiveErrors = 0
        repeatCounts.delete(key)
        return { action: 'ok', count: 0 }
      }

      consecutiveErrors += 1
      const repeatCount = (repeatCounts.get(key) ?? 0) + 1
      repeatCounts.set(key, repeatCount)

      if (repeatCount >= repeatHalt) return { action: 'halt', reason: 'repeated-failure', count: repeatCount }
      if (consecutiveErrors >= consecutiveHalt)
        return { action: 'halt', reason: 'consecutive-errors', count: consecutiveErrors }
      if (repeatCount === repeatWarn) return { action: 'warn', reason: 'repeated-failure', count: repeatCount }
      if (consecutiveErrors === consecutiveWarn)
        return { action: 'warn', reason: 'consecutive-errors', count: consecutiveErrors }
      return { action: 'ok', count: consecutiveErrors }
    },
  }
}
