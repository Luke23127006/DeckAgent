import type { PricingContent, PricingDeck, PricingDraftRequest, PricingSave } from '@deckagent/host-contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { designSystemKeys } from '../api/design-systems.ts'
import { createNeutralCopy, draftPricing, pricingKey, readPricing, savePricing } from '../api/pricing.ts'
import { designSystemsError } from './use-design-systems.ts'

export function usePricingStart(expectedVersion: number, onStart: (id: string) => void) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => createNeutralCopy(name, expectedVersion),
    onSuccess: result => {
      client.setQueryData(designSystemKeys.list, result.list)
      onStart(result.saved.id)
    },
    onError: error => {
      if (designSystemsError(error) === 'DESIGN_SYSTEMS_STALE')
        void client.invalidateQueries({ queryKey: designSystemKeys.list, exact: true })
    },
  })
}

function pricingQuery(id: string) {
  return {
    queryKey: pricingKey(id),
    queryFn: ({ signal }: { signal: AbortSignal }) => readPricing(id, signal),
    staleTime: 0,
  }
}

export function usePricingDeck(id: string) {
  return useQuery({ ...pricingQuery(id), refetchOnWindowFocus: false, gcTime: 0 })
}

export function usePricingSave(id: string, onSaved: (deck: PricingDeck) => void) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: PricingSave) => savePricing(id, body),
    onSuccess: result => {
      client.setQueryData(pricingKey(id), result)
      onSaved(result)
    },
  })
}

export function usePricingReload(id: string, onLoaded: (deck: PricingDeck) => void) {
  const client = useQueryClient()
  return useMutation({ mutationFn: () => client.fetchQuery(pricingQuery(id)), onSuccess: onLoaded })
}

export function usePricingDraft(
  id: string,
  onDraft: (content: PricingContent) => void,
  onRunning: (running: boolean) => void,
) {
  const current = useRef<AbortController | null>(null)
  useEffect(() => () => current.current?.abort(), [])
  const draft = useMutation({
    mutationFn: (request: PricingDraftRequest) => {
      const controller = new AbortController()
      current.current = controller
      return draftPricing(id, request, controller.signal)
    },
    onMutate: () => onRunning(true),
    onSuccess: onDraft,
    onSettled: () => {
      current.current = null
      onRunning(false)
    },
  })
  return { draft, stop: () => current.current?.abort() }
}
