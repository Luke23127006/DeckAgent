import type { LayoutMatch } from '@deckagent/design'
import { decodeNeed, decodeResourceRows, type Need, type ResourceRow } from './resource-index-validation.ts'
import { selectResources } from './resource-selection.ts'

export type SharedSearch = (need: Need) => Promise<{ status: 200 | 403 | 503; rows: unknown }>

interface Result {
  status: 'ok' | 'partial' | 'forbidden' | 'no_match'
  matches: LayoutMatch[]
}

function registered({ intent, slot }: Need): boolean {
  return (intent === 'pricing' && slot === 'plans') || (intent === 'highlight-metrics' && slot === 'metrics')
}

export async function searchResources(need: Need, members: ResourceRow[], search: SharedSearch): Promise<Result> {
  const partial: Result = { status: 'partial', matches: [] }
  try {
    const request = decodeNeed(need)
    if (!registered(request)) return partial
    const local = selectResources(request, decodeResourceRows(members))
    if (local.length) return { status: 'ok', matches: local }
    const response = await search(decodeNeed(request))
    if (response.status === 403) return { status: 'forbidden', matches: [] }
    if (response.status !== 200) return partial
    const rows = decodeResourceRows(response.rows)
    if (rows.some(row => row.ref.origin !== 'server')) return partial
    const matches = selectResources(request, rows)
    return { status: matches.length ? 'ok' : 'no_match', matches }
  } catch {
    return partial
  }
}
