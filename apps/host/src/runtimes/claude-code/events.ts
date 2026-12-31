import type { RunError } from '../../runs/ports.ts'

/** One assistant content block of a Claude `stream-json` assistant message. */
export type ClaudeAssistantBlock =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'thinking'; readonly text: string }
  | { readonly type: 'tool_use'; readonly name?: string }

/** The Claude Code `stream-json` events that DeckAgent reads. All other fields and event types are ignored. */
export type ClaudeEvent =
  | { readonly type: 'text_delta'; readonly sessionId?: string; readonly blockIndex: number; readonly text: string }
  | {
      readonly type: 'thinking_delta'
      readonly sessionId?: string
      readonly blockIndex: number
      readonly text: string
    }
  | {
      readonly type: 'assistant'
      readonly sessionId?: string
      readonly messageId?: string
      readonly blocks: readonly ClaudeAssistantBlock[]
      readonly inputTokens?: number
      readonly outputTokens?: number
    }
  | {
      readonly type: 'result'
      readonly sessionId?: string
      readonly isError: boolean
      readonly numTurns?: number
      readonly inputTokens?: number
      readonly outputTokens?: number
      readonly errorText?: string
    }
  | { readonly type: 'other'; readonly sessionId?: string }

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function nonNegative(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

const nativeId = /^[\w.:-]{1,200}$/

function nativeSessionId(value: unknown): string | undefined {
  return typeof value === 'string' && nativeId.test(value) ? value : undefined
}

function blockIndex(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0
}

function parseBlock(value: unknown): ClaudeAssistantBlock | undefined {
  if (!record(value) || typeof value.type !== 'string') return undefined
  if (value.type === 'text' && typeof value.text === 'string') return { type: 'text', text: value.text }
  if (value.type === 'thinking') {
    const text = typeof value.thinking === 'string' ? value.thinking : value.text
    if (typeof text === 'string') return { type: 'thinking', text }
  }
  if (value.type === 'tool_use') {
    return typeof value.name === 'string' && nativeId.test(value.name)
      ? { type: 'tool_use', name: value.name }
      : { type: 'tool_use' }
  }
  return undefined
}

function parseAssistant(value: Record<string, unknown>, base: { readonly sessionId?: string }): ClaudeEvent {
  const message = record(value.message) ? value.message : undefined
  if (!message) return { type: 'other', ...base }
  const content = Array.isArray(message.content) ? message.content : []
  const blocks: ClaudeAssistantBlock[] = []
  for (const item of content) {
    const block = parseBlock(item)
    if (block) blocks.push(block)
  }
  const messageId = typeof message.id === 'string' && nativeId.test(message.id) ? { messageId: message.id } : {}
  const usage = record(message.usage) ? message.usage : undefined
  const inputTokens = nonNegative(usage?.input_tokens)
  const outputTokens = nonNegative(usage?.output_tokens)
  return {
    type: 'assistant',
    ...base,
    ...messageId,
    blocks,
    ...(inputTokens === undefined ? {} : { inputTokens }),
    ...(outputTokens === undefined ? {} : { outputTokens }),
  }
}

function parseResult(value: Record<string, unknown>, base: { readonly sessionId?: string }): ClaudeEvent {
  const isError = value.is_error === true
  const numTurns = nonNegative(value.num_turns)
  const usage = record(value.usage) ? value.usage : undefined
  const inputTokens = nonNegative(usage?.input_tokens)
  const outputTokens = nonNegative(usage?.output_tokens)
  let errorText: string | undefined
  if (isError) {
    const parts: string[] = []
    if (typeof value.result === 'string') parts.push(value.result)
    if (typeof value.error === 'string') parts.push(value.error)
    if (Array.isArray(value.errors)) {
      for (const item of value.errors) if (typeof item === 'string') parts.push(item)
    }
    if (typeof value.subtype === 'string') parts.push(value.subtype)
    const joined = parts.join(' ').trim()
    if (joined) errorText = joined
  }
  return {
    type: 'result',
    ...base,
    isError,
    ...(numTurns === undefined ? {} : { numTurns }),
    ...(inputTokens === undefined ? {} : { inputTokens }),
    ...(outputTokens === undefined ? {} : { outputTokens }),
    ...(errorText === undefined ? {} : { errorText }),
  }
}

/** `undefined` for a line that is not a JSON event object at all; the adapter treats it as a protocol failure. */
export function parseClaudeEvent(value: unknown): ClaudeEvent | undefined {
  if (!record(value) || typeof value.type !== 'string') return undefined
  const sessionId = nativeSessionId(value.session_id)
  const base = sessionId === undefined ? {} : { sessionId }

  if (value.type === 'stream_event') {
    const inner = record(value.event) ? value.event : undefined
    if (!inner || inner.type !== 'content_block_delta') return { type: 'other', ...base }
    const delta = record(inner.delta) ? inner.delta : undefined
    if (!delta) return { type: 'other', ...base }
    const index = blockIndex(inner.index)
    if (delta.type === 'text_delta' && typeof delta.text === 'string')
      return { type: 'text_delta', ...base, blockIndex: index, text: delta.text }
    if (delta.type === 'thinking_delta') {
      const text = typeof delta.thinking === 'string' ? delta.thinking : delta.text
      if (typeof text === 'string') return { type: 'thinking_delta', ...base, blockIndex: index, text }
    }
    return { type: 'other', ...base }
  }

  if (value.type === 'assistant') return parseAssistant(value, base)
  if (value.type === 'result') return parseResult(value, base)
  return { type: 'other', ...base }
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
 * Classifies a Claude subscription or provider failure text. The message content is never copied into the
 * result; only the category, product code and optional numeric status survive.
 */
export function classifyClaudeError(text: string): RunError {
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
export function hasClaudeFailureSignal(text: string): boolean {
  const classified = classifyClaudeError(text)
  return !(classified.category === 'provider-other' && classified.code === 'RUNTIME_FAILED')
}
