import type { WebSettings } from '@deckagent/host-contracts'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ApiClientError } from '../api/client.ts'
import { getSettings, providersKeys } from '../api/providers.ts'
import { listResearchSources, removeResearch, saveResearch, testResearch } from '../api/research.ts'
import type { ResearchSaveInput } from '../api/research.ts'

export type { ResearchSaveInput, ResearchTestResult } from '../api/research.ts'

/** The client error code of a research change, or an empty string. */
export function researchErrorCode(error: unknown): string {
  return error instanceof ApiClientError ? error.code : ''
}

/** Saves one search provider configuration and refreshes the settings. */
export function useSaveResearch() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: (input: { readonly value: ResearchSaveInput; readonly version: number }) =>
      saveResearch(input.value, input.version),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: providersKeys.settings })
    },
  })
}

/** Tests one search provider configuration without saving it. */
export function useTestResearch() {
  return useMutation({ mutationFn: (body: ResearchSaveInput) => testResearch(body) })
}

/** Saves or removes the research configuration and reads the saved excerpts of a chat. */
export function useResearchActions() {
  const cache = useQueryClient()
  return {
    save: saveResearch,
    remove: removeResearch,
    test: testResearch,
    sources: (sessionId: string) => listResearchSources(sessionId),
    /** Reads the settings again, so the research state and the preferences version are current. */
    refresh: async () => {
      await cache.fetchQuery({ queryKey: providersKeys.settings, queryFn: () => getSettings(), staleTime: 0 })
    },
    preferencesVersion: () => cache.getQueryData<WebSettings>(providersKeys.settings)?.preferencesVersion ?? 0,
  }
}
