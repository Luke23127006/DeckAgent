import type { RunError } from '../../runs/ports.ts'
import { redactSecrets } from './redact.ts'

/**
 * The structured events of `opencode run --format json` that DeckAgent reads. Every other field, and any event of
 * another type, is ignored: raw runtime output is input to the Host, never a product record or UI payload.
 */
export type OpenCodeEvent =
  | { readonly type: 'step_start'; readonly sessionId?: string; readonly messageId?: string }
  | {
      readonly type: 'text'
      readonly sessionId?: string
      readonly messageId?: string
      readonly partId: string
      readonly text: string
    }
  | {
      readonly type: 'thinking'
      readonly sessionId?: string
      readonly messageId?: string
      readonly partId: string
      readonly text: string
    }
  | {
      readonly type: 'step_finish'
      readonly sessionId?: string
      readonly messageId?: string
      readonly reason?: string
      readonly tokens?: { readonly input?: number; readonly output?: number }
    }
  | {
      readonly type: 'tool'
      readonly sessionId?: string
      readonly callId: string
      readonly tool: string
      readonly status: 'running' | 'completed' | 'failed'
    }
  | {
      readonly type: 'error'
      readonly sessionId?: string
      readonly name?: string
      readonly statusCode?: number
      readonly imageUnsupported?: true
      readonly messageHint?: string
    }
  | { readonly type: 'other'; readonly sessionId?: string }

/**
 * The provider said the conversation does not fit the model's context. With auto compaction (1.19.5), OpenCode
 * reports this error, writes a summary in a new assistant message and goes on; a second one while summarizing
 * means the summary could not be written.
 */
export function isContextOverflow(event: OpenCodeEvent): boolean {
  return event.type === 'error' && event.name === 'ContextOverflowError'
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function tokenCount(tokens: unknown, field: 'input' | 'output'): number | undefined {
  const value = record(tokens) ? tokens[field] : undefined
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

const nativeId = /^[\w.-]{1,200}$/

const signalPatterns: readonly RegExp[] = [
  /insufficient_quota/gi,
  /quota/gi,
  /credit/gi,
  /billing/gi,
  /ECONNRESET/gi,
  /ETIMEDOUT/gi,
  /ENOTFOUND/gi,
  /ECONNREFUSED/gi,
  /EPIPE/gi,
  /fetch failed/gi,
  /network/gi,
]

/** Keeps only short classification signal tokens, never provider message text or credentials. */
function classificationHint(explanation: string): string {
  const redacted = redactSecrets(explanation, [])
  const found: string[] = []
  const seen = new Set<string>()
  for (const pattern of signalPatterns) {
    pattern.lastIndex = 0
    for (const match of redacted.matchAll(pattern)) {
      const key = match[0].toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      found.push(match[0])
    }
  }
  return found.join(' ').slice(0, 200)
}

/** `undefined` for a value that is not an event object at all; the adapter treats it as a protocol failure. */
export function parseEvent(value: unknown): OpenCodeEvent | undefined {
  if (!record(value) || typeof value.type !== 'string') return undefined

  const sessionId = typeof value.sessionID === 'string' && nativeId.test(value.sessionID) ? value.sessionID : undefined
  const base = sessionId ? { sessionId } : {}
  const part = record(value.part) ? value.part : undefined
  // Parts carry the native message they belong to: assistant steps have a step_start, user parts never do.
  const message =
    part && typeof part.messageID === 'string' && nativeId.test(part.messageID) ? { messageId: part.messageID } : {}
  const partType = part && typeof part.type === 'string' ? part.type : undefined

  if (value.type === 'reasoning' || partType === 'reasoning' || partType === 'thinking') {
    if (!part) return { type: 'other', ...base }
    const text =
      typeof part.text === 'string' ? part.text : typeof part.reasoning === 'string' ? part.reasoning : undefined
    if (text === undefined) return { type: 'other', ...base }
    const partId = typeof part.id === 'string' && nativeId.test(part.id) ? part.id : 'thinking'
    return { type: 'thinking', ...base, ...message, partId, text }
  }

  switch (value.type) {
    case 'step_start':
      return { type: 'step_start', ...base, ...message }
    case 'text': {
      if (!part || typeof part.text !== 'string') return { type: 'other', ...base }
      const partId = typeof part.id === 'string' && nativeId.test(part.id) ? part.id : 'text'
      return { type: 'text', ...base, ...message, partId, text: part.text }
    }
    case 'step_finish': {
      const input = tokenCount(part?.tokens, 'input')
      const output = tokenCount(part?.tokens, 'output')
      return {
        type: 'step_finish',
        ...base,
        ...message,
        ...(part && typeof part.reason === 'string' ? { reason: part.reason } : {}),
        ...(input === undefined && output === undefined
          ? {}
          : { tokens: { ...(input === undefined ? {} : { input }), ...(output === undefined ? {} : { output }) } }),
      }
    }
    case 'tool_use': {
      if (!part) return { type: 'other', ...base }
      const state = record(part.state) ? part.state : undefined
      const status = state?.status === 'completed' ? 'completed' : state?.status === 'error' ? 'failed' : 'running'
      const callId =
        typeof part.callID === 'string' && nativeId.test(part.callID)
          ? part.callID
          : typeof part.id === 'string' && nativeId.test(part.id)
            ? part.id
            : 'call'
      const tool = typeof part.tool === 'string' && /^[\w.-]{1,64}$/.test(part.tool) ? part.tool : 'tool'
      return { type: 'tool', ...base, callId, tool, status }
    }
    case 'error': {
      const error = record(value.error) ? value.error : undefined
      const data = error && record(error.data) ? error.data : undefined
      const status = data?.statusCode
      const explanation = [data?.message, data?.responseBody, error?.message]
        .filter(item => typeof item === 'string')
        .join(' ')
      const imageUnsupported =
        /image|vision|multimodal/i.test(explanation) &&
        /not support|unsupported|cannot (?:read|process)|only supports? text/i.test(explanation)
      const messageHint = classificationHint(explanation)
      return {
        type: 'error',
        ...base,
        ...(imageUnsupported ? { imageUnsupported: true as const } : {}),
        ...(messageHint ? { messageHint } : {}),
        ...(error && typeof error.name === 'string' && /^\w{1,64}$/.test(error.name) ? { name: error.name } : {}),
        ...(typeof status === 'number' && Number.isInteger(status) && status >= 100 && status <= 599
          ? { statusCode: status }
          : {}),
      }
    }
    default:
      return { type: 'other', ...base }
  }
}

const quotaSignal = /quota|credit|insufficient_quota|billing/i
const networkSignal = /ECONNRESET|ETIMEDOUT|ENOTFOUND|ECONNREFUSED|EPIPE|fetch failed|network/i
const retryableStatuses = new Set([500, 502, 503, 504, 529])

function redactedErrorType(name: string | undefined, secrets: readonly (string | undefined)[]): string | undefined {
  if (name === undefined) return undefined
  if (secrets.some(secret => typeof secret === 'string' && secret.length > 0 && name === secret)) return '[REDACTED]'
  const redacted = redactSecrets(name, secrets)
  return redacted.length > 0 ? redacted : undefined
}

function providerError(
  event: Extract<OpenCodeEvent, { type: 'error' }>,
  category: RunError['category'],
  code: string,
  retryable: boolean,
  secrets: readonly (string | undefined)[] = [],
): RunError {
  const errorType = redactedErrorType(event.name, secrets)
  return {
    category,
    code,
    retryable,
    detail: {
      ...(event.statusCode !== undefined ? { httpStatus: event.statusCode } : {}),
      ...(errorType !== undefined ? { errorType } : {}),
      retryable,
    },
  }
}

export function classifyProviderError(
  event: Extract<OpenCodeEvent, { type: 'error' }>,
  secrets: readonly (string | undefined)[] = [],
): RunError {
  const name = event.name ?? ''
  const hint = event.messageHint ?? ''
  if (event.statusCode === 401 || event.statusCode === 403 || name === 'ProviderAuthError')
    return providerError(event, 'provider-auth', 'PROVIDER_AUTH', false, secrets)
  if (event.statusCode === 402 || quotaSignal.test(hint) || quotaSignal.test(name))
    return providerError(event, 'provider-quota', 'PROVIDER_QUOTA', false, secrets)
  if (event.statusCode === 429) return providerError(event, 'provider-rate-limit', 'PROVIDER_RATE_LIMIT', true, secrets)
  if (name && /context|overflow/i.test(name))
    return providerError(event, 'context-limit', 'CONTEXT_LIMIT', false, secrets)
  if (event.imageUnsupported)
    return providerError(event, 'input-unsupported', 'IMAGE_INPUT_UNAVAILABLE', false, secrets)
  if (event.statusCode === 404)
    return providerError(event, 'provider-model', 'PROVIDER_MODEL_UNAVAILABLE', false, secrets)
  if (event.statusCode === 400) return providerError(event, 'provider-other', 'PROVIDER_BAD_REQUEST', false, secrets)
  if (event.statusCode !== undefined && retryableStatuses.has(event.statusCode))
    return providerError(event, 'provider-other', 'PROVIDER_HTTP', true, secrets)
  if (networkSignal.test(hint) || networkSignal.test(name))
    return providerError(event, 'provider-network', 'PROVIDER_NETWORK', true, secrets)
  if (event.statusCode !== undefined) return providerError(event, 'provider-other', 'PROVIDER_HTTP', false, secrets)
  return providerError(event, 'provider-other', 'RUNTIME_FAILED', false, secrets)
}

/** A product error code from runtime evidence. Provider messages are never copied (they can echo keys). */
export function errorCode(
  event: Extract<OpenCodeEvent, { type: 'error' }>,
  secrets: readonly (string | undefined)[] = [],
): string {
  return classifyProviderError(event, secrets).code
}
