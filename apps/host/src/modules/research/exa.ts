import {
  SearchProviderError,
  isValidResultUrl,
  readBoundedJson,
  recordValue,
  searchFailure,
  validateSearchQuery,
} from './search-provider.ts'
import type { ResearchResult } from './tavily.ts'

/** Exa search API adapter with a fixed endpoint, no redirects and bounded responses. */
export class ExaSearchClient {
  constructor(private readonly fetcher: typeof fetch = fetch) {}

  async check(key: string, signal: AbortSignal): Promise<void> {
    await this.request(key, 'test', signal)
  }

  async search(key: string, query: string, signal: AbortSignal): Promise<ResearchResult> {
    validateSearchQuery(query)
    const value = await this.request(key, query, signal)
    if (!Array.isArray(value.results)) throw new SearchProviderError('RESEARCH_UNAVAILABLE')
    const results: ResearchResult['results'][number][] = []
    for (const entry of value.results.slice(0, 5)) {
      if (!recordValue(entry) || !isValidResultUrl(entry.url)) throw new SearchProviderError('RESEARCH_UNAVAILABLE')
      const title = typeof entry.title === 'string' ? entry.title : ''
      const content =
        typeof entry.text === 'string'
          ? entry.text
          : typeof entry.summary === 'string'
            ? entry.summary
            : typeof entry.snippet === 'string'
              ? entry.snippet
              : ''
      results.push({
        title: title.slice(0, 300),
        url: entry.url,
        content: content.slice(0, 6000),
        partial: true,
      })
    }
    return { results }
  }

  private async request(key: string, query: string, signal: AbortSignal): Promise<Record<string, unknown>> {
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(15_000)])
    try {
      const response = await this.fetcher('https://api.exa.ai/search', {
        method: 'POST',
        redirect: 'error',
        signal: deadline,
        headers: { 'x-api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query, numResults: 5, contents: { text: { maxCharacters: 4000 } } }),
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
