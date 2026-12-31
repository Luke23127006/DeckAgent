import type { SearchProviderKind } from '@deckagent/host-contracts'
import type { ResearchResult, TavilyErrorCode } from './tavily.ts'

export type SearchProviderErrorCode = TavilyErrorCode

export class SearchProviderError extends Error {
  constructor(readonly code: SearchProviderErrorCode) {
    super(code)
    this.name = 'SearchProviderError'
  }
}

export interface SearchProviderConfig {
  readonly key?: string
  readonly freeOnly?: boolean
  readonly baseUrl?: string
  readonly allowedLocalHosts?: readonly string[]
}

/** One public search service adapter. */
export interface SearchProvider {
  readonly kind: SearchProviderKind
  check(config: SearchProviderConfig, signal: AbortSignal): Promise<void>
  search(config: SearchProviderConfig, query: string, signal: AbortSignal): Promise<ResearchResult>
}

export const recordValue = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

export function validateSearchQuery(query: string): void {
  if (!query.trim() || query.length > 1000 || !query.isWellFormed())
    throw new SearchProviderError('SOURCE_ARGUMENTS_INVALID')
}

export function isValidResultUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
  } catch {
    return false
  }
}

export function searchFailure(status: number): SearchProviderError {
  return new SearchProviderError(
    status === 401 || status === 403
      ? 'RESEARCH_KEY_REJECTED'
      : status === 432 || status === 433 || status === 429
        ? 'RESEARCH_QUOTA_EXHAUSTED'
        : 'RESEARCH_UNAVAILABLE',
  )
}

export async function readBoundedJson(
  response: Response,
  signal: AbortSignal,
  max = 256 * 1024,
): Promise<Record<string, unknown>> {
  const reader = response.body?.getReader()
  if (!reader) throw new SearchProviderError('RESEARCH_UNAVAILABLE')
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      signal.throwIfAborted()
      const part = await reader.read()
      if (part.done) break
      size += part.value.byteLength
      if (size > max) throw new SearchProviderError('RESEARCH_RESPONSE_TOO_LARGE')
      chunks.push(part.value)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  let value: unknown
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new SearchProviderError('RESEARCH_UNAVAILABLE')
  }
  if (!recordValue(value)) throw new SearchProviderError('RESEARCH_UNAVAILABLE')
  return value
}
