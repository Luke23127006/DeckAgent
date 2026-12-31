import {
  SearchProviderError,
  isValidResultUrl,
  readBoundedJson,
  recordValue,
  searchFailure,
  validateSearchQuery,
} from './search-provider.ts'
import type { ResearchResult } from './tavily.ts'

/** Brave Search API adapter with a fixed endpoint, no redirects and bounded responses. */
export class BraveSearchClient {
  constructor(private readonly fetcher: typeof fetch = fetch) {}

  async check(key: string, signal: AbortSignal): Promise<void> {
    await this.request(key, 'test', signal)
  }

  async search(key: string, query: string, signal: AbortSignal): Promise<ResearchResult> {
    validateSearchQuery(query)
    const value = await this.request(key, query, signal)
    const web = value.web
    if (!recordValue(web) || !Array.isArray(web.results)) throw new SearchProviderError('RESEARCH_UNAVAILABLE')
    const results: ResearchResult['results'][number][] = []
    for (const entry of web.results.slice(0, 5)) {
      if (!recordValue(entry) || typeof entry.title !== 'string' || !isValidResultUrl(entry.url))
        throw new SearchProviderError('RESEARCH_UNAVAILABLE')
      results.push({
        title: entry.title.slice(0, 300),
        url: entry.url,
        content: (typeof entry.description === 'string' ? entry.description : '').slice(0, 6000),
        partial: true,
      })
    }
    return { results }
  }

  private async request(key: string, query: string, signal: AbortSignal): Promise<Record<string, unknown>> {
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(15_000)])
    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=5`
    try {
      const response = await this.fetcher(url, {
        method: 'GET',
        redirect: 'error',
        signal: deadline,
        headers: { 'X-Subscription-Token': key, Accept: 'application/json' },
      })
      if (!response.ok) {
        await response.body?.cancel()
        throw searchFailure(response.status)
      }
      return await readBoundedJson(response, deadline)
    } catch (error) {
      if (error instanceof SearchProviderError) throw error
      if (deadline.aborted) throw new SearchProviderError('RESEARCH_UNAVAILABLE')
      throw new SearchProviderError('RESEARCH_UNAVAILABLE')
    }
  }
}
