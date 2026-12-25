import {
  decodePricingContent,
  type PricingDraftRequest,
  decodeDesignSystemSaveResult,
  decodePricingDeck,
  type PricingSave,
} from '@deckagent/host-contracts'
import { apiJson } from './client.ts'

export const pricingKey = (id: string) => ['design-systems', 'pricing', id] as const
const path = (id: string) => '/api/design-systems/' + encodeURIComponent(id) + '/pricing'

const post = (body: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

export function createNeutralCopy(name: string, expectedVersion: number) {
  return apiJson('/api/design-systems/quick-start', decodeDesignSystemSaveResult, post({ name, expectedVersion }))
}

export function readPricing(id: string, signal: AbortSignal) {
  return apiJson(path(id), decodePricingDeck, { signal })
}

export function savePricing(id: string, body: PricingSave) {
  return apiJson(path(id), decodePricingDeck, post(body))
}

export function draftPricing(id: string, request: PricingDraftRequest, signal: AbortSignal) {
  return apiJson(path(id) + '/draft', decodePricingContent, { ...post(request), signal })
}
