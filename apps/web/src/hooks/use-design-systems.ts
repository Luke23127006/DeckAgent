import type { DesignChangeRequest, DesignSystemView } from '@deckagent/host-contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useState } from 'react'
import { ApiClientError } from '../api/client.ts'
import { changeDeckDesignSystem } from '../api/deck.ts'
import { deleteDesignSystem, designSystemKeys, readDesignSystems } from '../api/design-systems.ts'
import { deckText } from '../text.ts'

/** The design systems that ChatScreen loaded. A part of the chat reads them without a query, so its tests need no QueryClient. */
export const DesignSystemsContext = createContext<readonly DesignSystemView[] | undefined>(undefined)

/** Reads the list of design systems from the Host. */
export function useDesignSystems() {
  return useQuery({ queryKey: designSystemKeys.list, queryFn: ({ signal }) => readDesignSystems(signal) })
}

/** Reads the design systems that ChatScreen loaded. */
export function useDesignSystemList(): readonly DesignSystemView[] | undefined {
  return useContext(DesignSystemsContext)
}

/** Deletes a custom design system and puts the returned list into the cache. */
export function useDeleteDesignSystem() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { readonly id: string; readonly expectedVersion: number }) =>
      deleteDesignSystem(input.id, input.expectedVersion),
    onSuccess: list => client.setQueryData(designSystemKeys.list, list),
  })
}

/** Gives the name of a design system: from the list, else from the built-in names, else the ID. */
export function designSystemName(id: string, list: readonly DesignSystemView[] | undefined): string {
  return list?.find(item => item.id === id)?.name ?? deckText.brief.designSystemNames[id] ?? id
}

/** The error code of a failed read or delete of the design systems. */
export function designSystemsError(error: unknown) {
  return error instanceof ApiClientError ? error.code : 'HOST_REQUEST_FAILED'
}

/** Sends a change of the design system of a deck, and tells while the change runs. */
export function useDeckDesignChange() {
  const [running, setRunning] = useState(false)
  const change = useCallback(async (sessionId: string, body: DesignChangeRequest) => {
    setRunning(true)
    try {
      return await changeDeckDesignSystem(sessionId, body)
    } finally {
      setRunning(false)
    }
  }, [])
  return { running, change }
}
