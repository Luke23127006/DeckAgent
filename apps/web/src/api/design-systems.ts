import { decodeDesignSystemList } from '@deckagent/host-contracts'
import { apiJson } from './client.ts'

export const designSystemKeys = { list: ['design-systems'] as const }

/** Reads the design systems that the user can choose, with the version of the list. */
export function readDesignSystems(signal?: AbortSignal) {
  return apiJson('/api/design-systems', decodeDesignSystemList, { signal: signal ?? null })
}

/** Deletes one custom design system and returns the list after the delete. */
export function deleteDesignSystem(id: string, expectedVersion: number) {
  return apiJson(`/api/design-systems/${encodeURIComponent(id)}`, decodeDesignSystemList, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedVersion }),
  })
}
