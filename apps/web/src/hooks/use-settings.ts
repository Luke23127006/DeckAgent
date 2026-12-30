import type { ProviderCatalogRequest, ProviderTestRequest } from '@deckagent/host-contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiClientError } from '../api/client.ts'
import {
  fetchDraftCatalog,
  getCatalog,
  getSettings,
  providersKeys,
  removeProvider,
  saveProvider,
  testProviderConnection,
} from '../api/providers.ts'
import type { ProviderDraft } from '../api/providers.ts'

export function useSettings() {
  return useQuery({ queryKey: providersKeys.settings, queryFn: ({ signal }) => getSettings(signal), retry: false })
}

export function useProviderMutation() {
  const cache = useQueryClient()
  async function refresh() {
    await Promise.all([
      cache.invalidateQueries({ queryKey: providersKeys.settings }),
      cache.invalidateQueries({ queryKey: providersKeys.all }),
      cache.invalidateQueries({ queryKey: ['chats'] }),
    ])
  }
  return useMutation({
    gcTime: 0,
    mutationFn: (change: { id: string; expectedVersion: number; provider?: ProviderDraft }) =>
      change.provider
        ? saveProvider(change.id, change.provider, change.expectedVersion)
        : removeProvider(change.id, change.expectedVersion),
    onSuccess: refresh,
    onError: async error => {
      if (error instanceof ApiClientError && error.code === 'PROVIDERS_STALE') await refresh()
    },
  })
}

export function useProviderCatalog() {
  return useMutation({ mutationFn: getCatalog })
}

export function useDraftProviderCatalog() {
  return useMutation({ mutationFn: (body: ProviderCatalogRequest) => fetchDraftCatalog(body) })
}

export function useProviderConnectionTest() {
  return useMutation({ mutationFn: (body: ProviderTestRequest) => testProviderConnection(body) })
}

export function settingsError(error: unknown) {
  return error instanceof ApiClientError ? error.code : 'HOST_REQUEST_FAILED'
}

export function settingsErrorDetail(error: unknown): Readonly<Record<string, string | boolean>> {
  return error instanceof ApiClientError ? error.detail : {}
}
