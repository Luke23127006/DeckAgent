import { isProviderBaseUrl } from '@deckagent/host-contracts'
import {
  SearchProviderError,
  isValidResultUrl,
  readBoundedJson,
  recordValue,
  searchFailure,
  validateSearchQuery,
} from './search-provider.ts'
import type { ResearchResult } from './tavily.ts'

export interface SearxngSearchConfig {
  readonly baseUrl: string
  readonly key?: string
  readonly allowedLocalHosts?: readonly string[]
}

export interface SearxngSearchOptions {
  readonly key?: string
  readonly allowedLocalHosts?: readonly string[]
}

/** SearXNG JSON API adapter. Accepts HTTPS or approved local loopback hosts only. */
export class SearxngSearchClient {
  constructor(private readonly fetcher: typeof fetch = fetch) {}

  async check(config: SearxngSearchConfig, signal: AbortSignal): Promise<void>
  async check(baseUrl: string, signal: AbortSignal, options?: SearxngSearchOptions): Promise<void>
  async check(input: SearxngSearchConfig | string, signal: AbortSignal, options?: SearxngSearchOptions): Promise<void> {
    const config: SearxngSearchConfig =
      typeof input === 'string'
        ? {
            baseUrl: input,
            ...(options?.key === undefined ? {} : { key: options.key }),
            ...(options?.allowedLocalHosts === undefined ? {} : { allowedLocalHosts: options.allowedLocalHosts }),
          }
        : input
    await this.request(config, 'test', signal)
  }

  async search(config: SearxngSearchConfig, query: string, signal: AbortSignal): Promise<ResearchResult>
  async search(
    baseUrl: string,
    query: string,
    signal: AbortSignal,
    options?: SearxngSearchOptions,
  ): Promise<ResearchResult>
  async search(
    input: SearxngSearchConfig | string,
    query: string,
    signal: AbortSignal,
    options?: SearxngSearchOptions,
  ): Promise<ResearchResult> {
    validateSearchQuery(query)
    const config: SearxngSearchConfig =
      typeof input === 'string'
        ? {
            baseUrl: input,
            ...(options?.key === undefined ? {} : { key: options.key }),
            ...(options?.allowedLocalHosts === undefined ? {} : { allowedLocalHosts: options.allowedLocalHosts }),
          }
        : input
    const value = await this.request(config, query, signal)
    if (!Array.isArray(value.results)) throw new SearchProviderError('RESEARCH_UNAVAILABLE')
    const results: ResearchResult['results'][number][] = []
    for (const entry of value.results.slice(0, 5)) {
      if (!recordValue(entry) || !isValidResultUrl(entry.url)) throw new SearchProviderError('RESEARCH_UNAVAILABLE')
      const title = typeof entry.title === 'string' ? entry.title : ''
      const content =
        typeof entry.content === 'string' ? entry.content : typeof entry.snippet === 'string' ? entry.snippet : ''
      results.push({
        title: title.slice(0, 300),
        url: entry.url,
        content: content.slice(0, 6000),
        partial: true,
      })
    }
    return { results }
  }

  private async request(
    config: SearxngSearchConfig,
    query: string,
    signal: AbortSignal,
  ): Promise<Record<string, unknown>> {
    const allowed = config.allowedLocalHosts ?? []
    if (!isProviderBaseUrl(config.baseUrl, allowed)) throw new SearchProviderError('RESEARCH_UNAVAILABLE')
    const base = config.baseUrl.replace(/\/+$/, '')
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(15_000)])
    try {
      const response = await this.fetcher(`${base}/search?q=${encodeURIComponent(query)}&format=json`, {
        method: 'GET',
        redirect: 'error',
        signal: deadline,
        headers: {
          Accept: 'application/json',
          ...(config.key ? { Authorization: `Bearer ${config.key}`, 'X-API-Key': config.key } : {}),
        },
      })
      if (!response.ok) {
        await response.body?.cancel()
        throw searchFailure(response.status)
      }
      return await readBoundedJson(response, deadline)
    } catch (error) {
      if (error instanceof SearchProviderError) throw error
      throw new SearchProviderError('RESEARCH_UNAVAILABLE')
    }
  }
}
