import type {
  ModelCapabilities,
  ModelDescriptor,
  ProviderProtocol,
  ProviderTestKind,
  ProviderTestResponse,
} from '@deckagent/host-contracts'
import { maxProviderCatalogModels } from '@deckagent/host-contracts'
import { resolveModelCapabilities } from './model-capabilities.ts'

export type { ProviderRunSettings } from '../../runs/ports.ts'

export interface ProviderEndpoint {
  readonly protocol: ProviderProtocol
  readonly baseUrl: string
  readonly apiVersion?: string
}

/** Why a check or a catalog lookup failed. Never holds a provider response body, a URL or a key. */
export type ProviderCheckCode =
  | 'INVALID_PROVIDER'
  | 'PROVIDER_REFUSED_KEY'
  | 'PROVIDER_NO_ANSWER'
  | 'PROVIDER_RATE_LIMIT'
  | 'PROVIDER_HTTP'
  | 'PROVIDER_PROTOCOL'
  | 'PROVIDER_TLS'

export class ProviderCheckError extends Error {
  constructor(
    readonly code: ProviderCheckCode,
    readonly status?: number,
  ) {
    super(code)
    this.name = 'ProviderCheckError'
  }
}

const certificateCodes = new Set([
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'CERT_HAS_EXPIRED',
  'ERR_TLS_CERT_ALTNAME_INVALID',
])

const catalogBodyLimit = 8 * 1024 * 1024
const errorBodyLimit = 16 * 1024
const detailLimit = 240
const testTimeoutMs = 20_000

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function transportCode(error: unknown): string | undefined {
  let current = error
  for (let depth = 0; depth < 5 && current && typeof current === 'object'; depth++) {
    const code = 'code' in current ? current.code : undefined
    if (typeof code === 'string') return code
    current = 'cause' in current ? current.cause : undefined
  }
  return undefined
}

function isCertificateCode(code: string): boolean {
  return (
    certificateCodes.has(code) || code.startsWith('ERR_TLS_') || code.includes('CERT') || code.includes('SELF_SIGNED')
  )
}

function normalizedHost(value: string): string {
  const inner = value.startsWith('[') && value.endsWith(']') ? value.slice(1, -1) : value
  const bare = value.startsWith('[') && value.endsWith(']') && inner.includes(':') ? inner : value
  return bare.toLowerCase()
}

function allowedHostEntry(value: string): string | undefined {
  if (!value || value.includes('*') || /\s/.test(value) || /[/\\?#@]/.test(value)) return undefined
  return normalizedHost(value)
}

/**
 * HTTPS, or HTTP to this computer or an explicitly allowlisted LAN host; no credentials,
 * query or fragment in the URL.
 */
export function validBaseUrl(value: string, allowedLocalHosts: readonly string[] = []): boolean {
  if (value.length === 0 || value.length > 2048) return false
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  if (url.username || url.password || url.search || url.hash) return false
  if (url.protocol === 'https:') return true
  if (url.protocol !== 'http:') return false
  const host = normalizedHost(url.hostname)
  if (host === '127.0.0.1' || host === '::1' || host === 'localhost') return true
  return allowedLocalHosts.some(entry => allowedHostEntry(entry) === host)
}

function headers(protocol: ProviderProtocol, key: string | undefined): Record<string, string> {
  const anthropic = protocol === 'anthropic-messages'
  return {
    ...(anthropic ? { 'anthropic-version': '2023-06-01' } : {}),
    ...(key
      ? protocol === 'gemini'
        ? { 'x-goog-api-key': key }
        : protocol === 'azure'
          ? { 'api-key': key }
          : anthropic
            ? { 'x-api-key': key }
            : { authorization: `Bearer ${key}` }
      : {}),
  }
}

function positiveNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
}

function explicitBoolean(...values: readonly unknown[]): boolean | undefined {
  for (const value of values) {
    if (typeof value === 'boolean') return value
  }
  return undefined
}

function discoveredCapabilities(entry: Record<string, unknown>): Partial<ModelCapabilities> {
  const capabilities = record(entry.capabilities) ? entry.capabilities : undefined
  const topProvider = record(entry.top_provider) ? entry.top_provider : undefined
  const nestedTopProvider = capabilities && record(capabilities.top_provider) ? capabilities.top_provider : undefined
  const contextWindow =
    positiveNumber(entry.context_length) ??
    positiveNumber(entry.inputTokenLimit) ??
    positiveNumber(entry.max_context_length) ??
    positiveNumber(capabilities?.context_length) ??
    positiveNumber(capabilities?.inputTokenLimit) ??
    positiveNumber(capabilities?.max_context_length)
  const maxOutputTokens =
    positiveNumber(entry.max_output_tokens) ??
    positiveNumber(entry.outputTokenLimit) ??
    positiveNumber(topProvider?.max_completion_tokens) ??
    positiveNumber(capabilities?.max_output_tokens) ??
    positiveNumber(capabilities?.outputTokenLimit) ??
    positiveNumber(nestedTopProvider?.max_completion_tokens)
  const supportsVision = explicitBoolean(
    entry.supportsVision,
    entry.supports_vision,
    capabilities?.supportsVision,
    capabilities?.supports_vision,
  )
  const supportsReasoning = explicitBoolean(
    entry.supportsReasoning,
    entry.supports_reasoning,
    capabilities?.supportsReasoning,
    capabilities?.supports_reasoning,
  )
  return {
    ...(contextWindow !== undefined ? { contextWindow } : {}),
    ...(maxOutputTokens !== undefined ? { maxOutputTokens } : {}),
    ...(supportsVision !== undefined ? { supportsVision } : {}),
    ...(supportsReasoning !== undefined ? { supportsReasoning } : {}),
  }
}

function descriptorLabel(entry: Record<string, unknown>, gemini: boolean, id: string): string | undefined {
  const displayName = typeof entry.displayName === 'string' ? entry.displayName.trim() : ''
  if (displayName) return displayName.slice(0, 200)
  if (!gemini && typeof entry.name === 'string') {
    const name = entry.name.trim()
    if (name) return name.slice(0, 200)
  }
  if (gemini && typeof entry.name === 'string') {
    const name = entry.name.replace(/^models\//, '').trim()
    if (name && name !== id) return name.slice(0, 200)
  }
  return undefined
}

async function boundedJson(response: Response): Promise<unknown> {
  if (!response.body) throw new ProviderCheckError('PROVIDER_PROTOCOL')
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  try {
    while (true) {
      const part = await reader.read()
      if (part.done) break
      bytes += part.value.byteLength
      if (bytes > catalogBodyLimit) throw new ProviderCheckError('PROVIDER_PROTOCOL')
      chunks.push(part.value)
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch (error) {
    if (error instanceof ProviderCheckError) throw error
    throw new ProviderCheckError('PROVIDER_PROTOCOL')
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

/** Lists the provider's models with metadata (FR-058): at most ten pages and 5000 descriptors. */
export async function listModelDescriptors(
  endpoint: ProviderEndpoint,
  key: string | undefined,
  options: { signal?: AbortSignal; pages?: number; timeoutMs?: number } = {},
): Promise<readonly ModelDescriptor[]> {
  const signal = AbortSignal.any([
    AbortSignal.timeout(options.timeoutMs ?? 20_000),
    ...(options.signal ? [options.signal] : []),
  ])
  const gemini = endpoint.protocol === 'gemini'
  const anthropic = endpoint.protocol === 'anthropic-messages'
  const azure = endpoint.protocol === 'azure'
  const descriptors = new Map<string, ModelDescriptor>()
  const seen = new Set<string>()
  let cursor: string | undefined

  try {
    for (let page = 0; page < (options.pages ?? 10); page++) {
      const url = new URL(`${endpoint.baseUrl.replace(/\/+$/, '')}/models`)
      if (azure) url.searchParams.set('api-version', endpoint.apiVersion ?? '2024-10-21')
      if (cursor) url.searchParams.set(gemini ? 'pageToken' : 'after_id', cursor)
      const response = await fetch(url, {
        signal,
        redirect: 'error',
        headers: headers(endpoint.protocol, key),
      })
      if (!response.ok) {
        // A provider error body can echo the key; it is never read.
        await response.body?.cancel().catch(() => {})
        throw new ProviderCheckError(
          response.status === 401 || response.status === 403
            ? 'PROVIDER_REFUSED_KEY'
            : response.status === 429
              ? 'PROVIDER_RATE_LIMIT'
              : 'PROVIDER_HTTP',
          response.status,
        )
      }
      const data = await boundedJson(response)
      if (!record(data)) throw new ProviderCheckError('PROVIDER_PROTOCOL')
      const entries = gemini ? data.models : data.data
      if (entries !== undefined && !Array.isArray(entries)) throw new ProviderCheckError('PROVIDER_PROTOCOL')
      for (const entry of entries ?? []) {
        if (!record(entry)) throw new ProviderCheckError('PROVIDER_PROTOCOL')
        const raw = gemini ? entry.name : entry.id
        if (typeof raw !== 'string') throw new ProviderCheckError('PROVIDER_PROTOCOL')
        if (
          gemini &&
          (!Array.isArray(entry.supportedGenerationMethods) ||
            !entry.supportedGenerationMethods.includes('generateContent'))
        )
          continue
        const id = gemini ? raw.replace(/^models\//, '') : raw
        if (!/^[\x21-\x7e]{1,200}$/.test(id)) throw new ProviderCheckError('PROVIDER_PROTOCOL')
        if (descriptors.has(id)) continue
        const label = descriptorLabel(entry, gemini, id)
        descriptors.set(id, {
          id,
          ...(label !== undefined ? { label } : {}),
          capabilities: resolveModelCapabilities(endpoint.protocol, id, discoveredCapabilities(entry)),
        })
        if (descriptors.size > maxProviderCatalogModels) throw new ProviderCheckError('PROVIDER_PROTOCOL')
      }
      const next = gemini ? data.nextPageToken : anthropic && data.has_more === true ? data.last_id : undefined
      if (next === undefined || next === '') return [...descriptors.values()]
      if (typeof next !== 'string' || next.length > 2048 || seen.has(next))
        throw new ProviderCheckError('PROVIDER_PROTOCOL')
      seen.add(next)
      cursor = next
    }
    return [...descriptors.values()]
  } catch (error) {
    if (error instanceof ProviderCheckError) throw error
    const code = transportCode(error)
    throw new ProviderCheckError(code && isCertificateCode(code) ? 'PROVIDER_TLS' : 'PROVIDER_NO_ANSWER')
  }
}

/**
 * Lists the provider's model IDs (FR-058): at most ten pages and 5000 IDs. With `pages: 1` it is the key
 * and connection check before saving (FR-041); a provider that does not answer counts as a refusal.
 */
export async function listModels(
  endpoint: ProviderEndpoint,
  key: string | undefined,
  options: { signal?: AbortSignal; pages?: number; timeoutMs?: number } = {},
): Promise<readonly string[]> {
  const descriptors = await listModelDescriptors(endpoint, key, options)
  return descriptors.map(descriptor => descriptor.id)
}

interface TestRequest {
  readonly url: string
  readonly method: 'GET' | 'POST'
  readonly headers: Record<string, string>
  readonly body?: string
}

function testRequest(endpoint: ProviderEndpoint, key: string | undefined, model: string | undefined): TestRequest {
  const base = endpoint.baseUrl.replace(/\/+$/, '')
  const apiVersion = endpoint.apiVersion ?? '2024-10-21'
  if (model === undefined) {
    return {
      url:
        endpoint.protocol === 'azure'
          ? `${base}/models?api-version=${encodeURIComponent(apiVersion)}`
          : `${base}/models`,
      method: 'GET',
      headers: headers(endpoint.protocol, key),
    }
  }

  const jsonHeaders = { ...headers(endpoint.protocol, key), 'content-type': 'application/json' }
  if (endpoint.protocol === 'azure') {
    return {
      url: `${base}/deployments/${encodeURIComponent(model)}/chat/completions?api-version=${encodeURIComponent(apiVersion)}`,
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        max_tokens: 16,
      }),
    }
  }
  if (endpoint.protocol === 'chat-completions') {
    return {
      url: `${base}/chat/completions`,
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        max_tokens: 16,
        stream: false,
      }),
    }
  }
  if (endpoint.protocol === 'responses') {
    return {
      url: `${base}/responses`,
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        model,
        input: 'Reply with OK.',
        max_output_tokens: 16,
        stream: false,
      }),
    }
  }
  if (endpoint.protocol === 'anthropic-messages') {
    return {
      url: `${base}/messages`,
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        model,
        max_tokens: 16,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
      }),
    }
  }
  return {
    url: `${base}/models/${encodeURIComponent(model)}:generateContent`,
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: 'Reply with OK.' }] }],
      generationConfig: { maxOutputTokens: 16 },
    }),
  }
}

async function boundedText(response: Response, limit: number): Promise<string> {
  if (!response.body) return ''
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  try {
    while (bytes < limit) {
      const part = await reader.read()
      if (part.done) break
      const remaining = limit - bytes
      const value = part.value.byteLength > remaining ? part.value.subarray(0, remaining) : part.value
      chunks.push(value)
      bytes += value.byteLength
    }
    return Buffer.concat(chunks).toString('utf8')
  } catch {
    return ''
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

function extractErrorMessage(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  try {
    const parsed: unknown = JSON.parse(trimmed)
    if (record(parsed)) {
      if (typeof parsed.error === 'string') return parsed.error
      if (record(parsed.error)) {
        if (typeof parsed.error.message === 'string') return parsed.error.message
        if (typeof parsed.error.code === 'string') return parsed.error.code
        if (typeof parsed.error.type === 'string') return parsed.error.type
      }
      if (typeof parsed.message === 'string') return parsed.message
      if (typeof parsed.detail === 'string') return parsed.detail
    }
  } catch {
    return trimmed
  }
  return trimmed
}

function sanitizeDetail(value: string, key: string | undefined): string | undefined {
  let text = value.replace(/\s+/g, ' ').trim()
  if (!text) return undefined
  if (key && key.length >= 4) text = text.split(key).join('[redacted]')
  text = text
    .replace(/Bearer\s+[^\s"'`]+/gi, 'Bearer [redacted]')
    .replace(/sk-[A-Za-z0-9._-]+/g, '[redacted]')
    .replace(/AIza[0-9A-Za-z._-]+/g, '[redacted]')
    .trim()
    .slice(0, detailLimit)
  return text || undefined
}

function hasQuotaPayload(raw: string): boolean {
  return /(?:insufficient[_\s-]?(?:quota|credits?|funds)|quota|credits?|billing|payment required)/i.test(raw)
}

function testKindForStatus(status: number, model: string | undefined, quotaPayload: boolean): ProviderTestKind {
  if (status === 401) return 'auth_failed'
  if (status === 403) return 'forbidden'
  if (status === 404) return model ? 'model_not_found' : 'protocol_error'
  if (status === 402 || quotaPayload) return 'quota_exceeded'
  if (status === 429) return 'rate_limited'
  if (status >= 500 && status <= 599) return 'upstream_error'
  return 'protocol_error'
}

function testErrorOutcome(
  error: unknown,
  signal: AbortSignal,
): { readonly kind: ProviderTestKind; readonly detail: string } {
  const name = record(error) && typeof error.name === 'string' ? error.name : undefined
  if (name === 'AbortError' || name === 'TimeoutError' || signal.aborted)
    return { kind: 'timeout', detail: 'The provider request timed out.' }
  const code = transportCode(error)
  if (code && isCertificateCode(code))
    return { kind: 'tls_error', detail: 'The provider TLS certificate could not be verified.' }
  return { kind: 'network_error', detail: 'The provider could not be reached.' }
}

/** Runs one minimal live provider request and returns a scrubbed outcome (FR-041, BR-005). */
export async function testProviderConnection(
  endpoint: ProviderEndpoint,
  key: string | undefined,
  model: string | undefined,
  signal?: AbortSignal,
  allowedLocalHosts: readonly string[] = [],
): Promise<ProviderTestResponse> {
  if (!validBaseUrl(endpoint.baseUrl, allowedLocalHosts)) throw new ProviderCheckError('INVALID_PROVIDER')
  const started = performance.now()
  const request = testRequest(endpoint, key, model)
  const combined = AbortSignal.any([AbortSignal.timeout(testTimeoutMs), ...(signal ? [signal] : [])])

  try {
    const response = await fetch(request.url, {
      method: request.method,
      headers: request.headers,
      ...(request.body !== undefined ? { body: request.body } : {}),
      signal: combined,
      redirect: 'error',
    })
    const latencyMs = Math.max(0, Math.round(performance.now() - started))
    if (response.ok) {
      await response.body?.cancel().catch(() => {})
      return {
        ok: true,
        kind: 'ok',
        latencyMs,
        httpStatus: response.status,
        ...(model !== undefined ? { resolvedModel: model } : {}),
      }
    }
    const raw = await boundedText(response, errorBodyLimit)
    const detail = sanitizeDetail(extractErrorMessage(raw), key)
    const quotaPayload = hasQuotaPayload(raw)
    return {
      ok: false,
      kind: testKindForStatus(response.status, model, quotaPayload),
      latencyMs,
      httpStatus: response.status,
      ...(detail !== undefined ? { detail } : {}),
    }
  } catch (error) {
    if (error instanceof ProviderCheckError) throw error
    const latencyMs = Math.max(0, Math.round(performance.now() - started))
    const outcome = testErrorOutcome(error, combined)
    return {
      ok: false,
      kind: outcome.kind,
      latencyMs,
      detail: sanitizeDetail(outcome.detail, key) ?? outcome.detail,
    }
  }
}
