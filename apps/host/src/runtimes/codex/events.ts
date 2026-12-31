import type { RunError } from '../../runs/ports.ts'

/** The Codex `exec --json` events that DeckAgent reads. Unknown item and event types are ignored. */
export type CodexEvent =
  | { readonly type: 'thread'; readonly threadId: string }
  | { readonly type: 'thinking'; readonly itemId?: string; readonly text: string }
  | { readonly type: 'text'; readonly itemId?: string; readonly text: string }
  | { readonly type: 'usage'; readonly inputTokens?: number; readonly outputTokens?: number }
  | { readonly type: 'turn_started' }
  | { readonly type: 'error'; readonly message: string }
  | { readonly type: 'other' }

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function nonNegative(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

const nativeId = /^[\w.:-]{1,200}$/

function itemIdOf(item: Record<string, unknown>): string | undefined {
  return typeof item.id === 'string' && nativeId.test(item.id) ? item.id : undefined
}

function itemText(item: Record<string, unknown>): string | undefined {
  if (typeof item.text === 'string') return item.text
  if (typeof item.content === 'string') return item.content
  if (Array.isArray(item.summary)) {
    const parts: string[] = []
    for (const entry of item.summary) {
      if (typeof entry === 'string') parts.push(entry)
      else if (record(entry) && typeof entry.text === 'string') parts.push(entry.text)
    }
    if (parts.length > 0) return parts.join('\n')
  }
  return undefined
}

function errorMessage(value: Record<string, unknown>): string {
  if (typeof value.message === 'string') return value.message
  if (typeof value.error === 'string') return value.error
  if (record(value.error) && typeof value.error.message === 'string') return value.error.message
  return ''
}

function parseItem(value: Record<string, unknown>): CodexEvent {
  const item = record(value.item) ? value.item : undefined
  if (!item || typeof item.type !== 'string') return { type: 'other' }
  const itemId = itemIdOf(item)
  const idPart = itemId === undefined ? {} : { itemId }
  if (item.type === 'reasoning') {
    const text = itemText(item)
    return text === undefined ? { type: 'other' } : { type: 'thinking', ...idPart, text }
  }
  if (item.type === 'agent_message') {
    const text = itemText(item)
    return text === undefined ? { type: 'other' } : { type: 'text', ...idPart, text }
  }
  if (item.type === 'error') {
    const message = typeof item.message === 'string' ? item.message : (itemText(item) ?? '')
    return { type: 'error', message }
  }
  return { type: 'other' }
}

/** `undefined` for a line that is not a JSON event object at all; the adapter treats it as a protocol failure. */
export function parseCodexEvent(value: unknown): CodexEvent | undefined {
  if (!record(value) || typeof value.type !== 'string') return undefined
  switch (value.type) {
    case 'thread.started': {
      const threadId = value.thread_id
      return typeof threadId === 'string' && nativeId.test(threadId) ? { type: 'thread', threadId } : { type: 'other' }
    }
    case 'turn.started':
      return { type: 'turn_started' }
    case 'turn.completed': {
      const usage = record(value.usage) ? value.usage : undefined
      const inputTokens = nonNegative(usage?.input_tokens)
      const outputTokens = nonNegative(usage?.output_tokens)
      return {
        type: 'usage',
        ...(inputTokens === undefined ? {} : { inputTokens }),
        ...(outputTokens === undefined ? {} : { outputTokens }),
      }
    }
    case 'item.updated':
    case 'item.completed':
      return parseItem(value)
    case 'error':
    case 'turn.failed':
      return { type: 'error', message: errorMessage(value) }
    default:
      return { type: 'other' }
  }
}

const authPattern =
  /invalid api key|authentication (?:failed|error|required)|not authenticated|unauthorized|please log in|not logged in|login required|api key.*(?:invalid|expired|missing)/i

const quotaPattern =
  /insufficient[_ -]?quota|\bquota\b|\bcredit\b|\bbilling\b|usage limit|out of extra usage|exceeded your .*limit/i

const ratePattern = /rate[_ -]?limit|too many requests|overloaded_error/i

const contextPattern =
  /context (?:window|length|limit)|prompt is too long|too many tokens|maximum context|input is too long|exceeds? (?:the )?.*context/i

const networkPattern =
  /ECONNRESET|ETIMEDOUT|ENOTFOUND|ECONNREFUSED|EPIPE|fetch failed|\bnetwork\b|socket hang up|connection (?:reset|refused|timed out)/i

const statusPattern = /\b(400|401|402|403|404|408|409|413|429|500|502|503|504|529)\b/

function providerError(
  category: RunError['category'],
  code: string,
  retryable: boolean,
  status: number | undefined,
): RunError {
  return {
    category,
    code,
    retryable,
    detail: {
      ...(status === undefined ? {} : { httpStatus: status }),
      retryable,
    },
  }
}

/**
 * Classifies a Codex subscription or provider failure text. The message content is never copied into the
 * result; only the category, product code and optional numeric status survive.
 */
export function classifyCodexError(text: string): RunError {
  const status = statusPattern.exec(text)
  const httpStatus = status?.[1] === undefined ? undefined : Number(status[1])
  const lower = text.toLowerCase()
  if (httpStatus === 401 || httpStatus === 403 || authPattern.test(lower) || /please log in|not logged in/.test(lower))
    return providerError('provider-auth', 'PROVIDER_AUTH', false, httpStatus)
  if (httpStatus === 402 || quotaPattern.test(text))
    return providerError('provider-quota', 'PROVIDER_QUOTA', false, httpStatus)
  if (httpStatus === 429 || ratePattern.test(text))
    return providerError('provider-rate-limit', 'PROVIDER_RATE_LIMIT', true, httpStatus)
  if (contextPattern.test(text)) return providerError('context-limit', 'CONTEXT_LIMIT', false, httpStatus)
  if (networkPattern.test(text)) return providerError('provider-network', 'PROVIDER_NETWORK', true, httpStatus)
  if (httpStatus === 400) return providerError('provider-other', 'PROVIDER_BAD_REQUEST', false, httpStatus)
  if (httpStatus !== undefined) return providerError('provider-other', 'PROVIDER_HTTP', httpStatus >= 500, httpStatus)
  return providerError('provider-other', 'RUNTIME_FAILED', false, undefined)
}

/** True when the text carries a recognised provider failure signal, not only the generic fallback. */
export function hasCodexFailureSignal(text: string): boolean {
  const classified = classifyCodexError(text)
  return !(classified.category === 'provider-other' && classified.code === 'RUNTIME_FAILED')
}
