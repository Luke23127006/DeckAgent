import type {
  DesignChangeRequest,
  DesignSystemProposalStart,
  DesignSystemSaveBody,
  DesignSystemView,
  ModelSelection,
  WebSession,
  WebSettings,
} from '@deckagent/host-contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, type ReactNode, useCallback, useContext, useState } from 'react'
import { ApiClientError, CLIENT_ERROR_CODES, type ClientErrorCode } from '../api/client.ts'
import { changeDeckDesignSystem } from '../api/deck.ts'
import {
  deleteDesignSystem,
  designSystemKeys,
  readDesignSystemProposal,
  readDesignSystems,
  saveDesignSystem,
  startDesignSystemProposal,
  stopDesignSystemProposal,
} from '../api/design-systems.ts'
import { deckText } from '../text.ts'

/** The design systems that ChatScreen loaded. A part of the chat reads them without a query, so its tests need no QueryClient. */
export const DesignSystemsContext = createContext<readonly DesignSystemView[] | undefined>(undefined)

/**
 * The page of the design systems, while its route is open. ChatScreen shows it in place of the conversation, so its
 * navigation stays and the chat and its draft stay mounted. `leave` closes the page and shows the screen that opened it.
 */
export interface LibrarySlot {
  readonly page: ReactNode
  readonly leave: () => void
}

export const LibrarySlotContext = createContext<LibrarySlot | undefined>(undefined)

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

/** Reads a reading of brand rules, again every 750 ms while it runs. */
export function useDesignSystemProposal(requestId: string | undefined) {
  return useQuery({
    queryKey: designSystemKeys.proposal(requestId ?? ''),
    queryFn: ({ signal }) => readDesignSystemProposal(requestId ?? '', signal),
    enabled: requestId !== undefined,
    refetchInterval: query => (query.state.data?.status === 'reading' ? 750 : false),
  })
}

/** Starts a reading of brand rules and puts the first view into the cache. */
export function useStartDesignSystemProposal() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: DesignSystemProposalStart) => startDesignSystemProposal(body),
    onSuccess: view => client.setQueryData(designSystemKeys.proposal(view.requestId), view),
  })
}

/** Saves a proposal and puts the returned list into the cache. */
export function useSaveDesignSystem() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: DesignSystemSaveBody) => saveDesignSystem(body),
    onSuccess: result => client.setQueryData(designSystemKeys.list, result.list),
  })
}

/** The ID of the design system that has the name of a refused save, else `undefined`. */
export function nameTakenBy(error: unknown): string | undefined {
  if (!(error instanceof ApiClientError) || error.code !== 'DESIGN_SYSTEM_NAME_TAKEN') return undefined
  const id = error.detail.designSystemId
  return typeof id === 'string' ? id : undefined
}

/** Stops a reading of brand rules. */
export function useStopDesignSystemProposal() {
  return useMutation({ mutationFn: (requestId: string) => stopDesignSystemProposal(requestId) })
}

/** The client error code of a failed reading. A code that the Browser does not know gives `HOST_REQUEST_FAILED`. */
export function proposalError(code: string | null): ClientErrorCode {
  return CLIENT_ERROR_CODES.find(item => item === code) ?? 'HOST_REQUEST_FAILED'
}

/**
 * The model that reads the brand rules at first: the model of the chat behind the dialog when a provider still has
 * it, else the first model of the first provider that has a model.
 */
export function readerSelection(
  settings: Pick<WebSettings, 'providers'> | undefined,
  chats: readonly WebSession[] | undefined,
  background: string,
): ModelSelection | undefined {
  const providers = settings?.providers ?? []
  const chatId = /^\/chats\/([^/]+)/.exec(background)?.[1]
  const selection = chats?.find(chat => chat.sessionId === chatId)?.selection
  if (
    selection &&
    providers.some(provider => provider.id === selection.provider && provider.models.includes(selection.model))
  )
    return selection
  const first = providers.find(provider => provider.models.length > 0)
  const model = first?.models[0]
  return first && model !== undefined ? { provider: first.id, model } : undefined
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
