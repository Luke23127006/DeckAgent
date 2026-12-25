import type { LayoutMatch } from '@deckagent/design'
import { bindSlots, decodeSlots, slotShape } from './resource-binding-validation.ts'
import { resolvePackages, type Pin } from './resource-graph.ts'
import { decodeNeed, type ResourceRow } from './resource-index-validation.ts'
import { searchResources, type SharedSearch } from './resource-search.ts'

type Preparation =
  | { status: 'ready'; match: LayoutMatch; pins: Pin[]; data: ReturnType<typeof bindSlots> }
  | { status: 'draft' | 'invalid' | 'partial' | 'forbidden' }

export async function prepareResource(
  input: unknown,
  slots: unknown,
  members: ResourceRow[],
  search: SharedSearch,
  read: Parameters<typeof resolvePackages>[1],
  limits: Parameters<typeof resolvePackages>[2],
): Promise<Preparation> {
  let need, values
  try {
    need = decodeNeed(input)
    values = decodeSlots(slots)
  } catch {
    return { status: 'invalid' }
  }
  const shape = slotShape(values)
  if (
    need.count !== shape.items.length ||
    need.slot !== shape.slot ||
    need.intent !== shape.intent ||
    need.ratio !== values.ratio
  )
    return { status: 'invalid' }
  const result = await searchResources(need, members, search)
  if (result.status === 'no_match') return { status: 'draft' }
  if (result.status !== 'ok') return { status: result.status }
  for (const match of result.matches) {
    const row = match.supports[0]
    if (!row) continue
    try {
      const pins = await resolvePackages({ ref: match.ref, digest: match.digest }, read, limits)
      return { status: 'ready', match, pins, data: bindSlots(row, values) }
    } catch (error) {
      if (error instanceof Error && error.message === 'FORBIDDEN') return { status: 'forbidden' }
      if (!(error instanceof Error) || !['CYCLE', 'MISSING', 'DIGEST', 'SCOPE', 'LIMIT'].includes(error.message))
        return { status: 'partial' }
    }
  }
  return { status: 'invalid' }
}
