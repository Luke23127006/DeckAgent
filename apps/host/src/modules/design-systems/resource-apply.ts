import type { Pin } from './resource-graph.ts'
import type { ResourceMembers } from './resource-members.store.ts'

export interface SavedChange {
  id: string
  sessionId: string
  slideId: string
  revision: number
  design: string
  expected: number
  role: string
  kind: 'use' | 'style' | 'content'
  pin: Pin
}

export function applySavedChange(store: ResourceMembers, change: SavedChange): number {
  return store.apply(change)
}
