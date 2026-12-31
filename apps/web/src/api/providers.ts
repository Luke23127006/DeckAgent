import {
  decodeCatalog,
  decodeProviderCatalogResponse,
  decodeProviderTestResponse,
  decodeSettings,
  decodeSettingsSaved,
} from '@deckagent/host-contracts'
import type {
  ProviderCatalogRequest,
  ProviderCatalogResponse,
  ProviderProtocol,
  ProviderTestRequest,
  ProviderTestResponse,
} from '@deckagent/host-contracts'
import { apiJson } from './client.ts'

export const providersKeys = { all: ['providers'] as const, settings: ['settings'] as const }

export interface ProviderDraft {
  displayName: string
  protocol: ProviderProtocol
  baseUrl: string
  apiVersion?: string
  models: readonly string[]
  key?: string
  new?: boolean
}

export function getSettings(signal?: AbortSignal) {
  return apiJson('/api/settings', decodeSettings, { signal: signal ?? null })
}

export function saveProvider(id: string, provider: ProviderDraft, expectedVersion: number) {
  return apiJson(`/api/providers/${encodeURIComponent(id)}`, decodeSettingsSaved, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...provider, expectedVersion }),
  })
}

export function removeProvider(id: string, expectedVersion: number) {
  return apiJson(`/api/providers/${encodeURIComponent(id)}`, decodeSettingsSaved, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedVersion }),
  })
}

export function getCatalog(id: string) {
  return apiJson(`/api/providers/${encodeURIComponent(id)}/catalog`, decodeCatalog)
}

/** Runs one minimal provider request for a saved provider or an unsaved draft. */
export function testProviderConnection(body: ProviderTestRequest, signal?: AbortSignal): Promise<ProviderTestResponse> {
  return apiJson('/api/providers/test', decodeProviderTestResponse, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ?? null,
  })
}

/** Lists model descriptors for a saved provider or an unsaved draft without saving anything. */
export function fetchDraftCatalog(
  body: ProviderCatalogRequest,
  signal?: AbortSignal,
): Promise<ProviderCatalogResponse> {
  return apiJson('/api/providers/catalog', decodeProviderCatalogResponse, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ?? null,
  })
}
