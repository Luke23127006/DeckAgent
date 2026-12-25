import { selectVariants, type LayoutMatch } from '@deckagent/design'
import type { Need, ResourceRow } from './resource-index-validation.ts'

export function selectResources(need: Need, rows: ResourceRow[]): LayoutMatch[] {
  const digests = new Map<string, string | null>()
  const release = ({ ref }: ResourceRow) => JSON.stringify([ref.origin, ref.id, ref.version])
  for (const row of rows) {
    const key = release(row)
    const prior = digests.get(key)
    digests.set(key, prior === undefined || prior === row.digest ? row.digest : null)
  }
  return selectVariants(
    need,
    rows.filter(row => digests.get(release(row)) === row.digest),
  )
}
