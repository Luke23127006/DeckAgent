import type { ChatPatchBody, ChatSearchMatch, WebSession } from '@deckagent/host-contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import {
  chatsKeys,
  deleteChat,
  listChats,
  listSessionGrants,
  patchChat,
  revokeSessionGrant,
  searchChats,
} from '../api/chats.ts'
import { ApiClientError } from '../api/client.ts'
import type { ClientErrorCode } from '../api/client.ts'
import { workspacesKeys } from '../api/workspaces.ts'

/** The state of the open chat that the conversation screen owns. */
export interface OpenChatState {
  readonly currentSessionId: string | undefined
  /** An open or a send in progress blocks switching (UC-003 A13). */
  readonly locked: boolean
  /** The chats with draft text that the conversation screen has not saved yet. */
  readonly draftIds: readonly string[]
  /** True while the open chat is a new chat with nothing in it: the screen shows the page of its workspace. */
  readonly onPage: boolean
}

/** The code and the safe detail of a refused chat write. */
export interface ChatFailure {
  readonly code: ClientErrorCode
  readonly detail: Readonly<Record<string, string | boolean>>
}

/** Reads every saved chat. A `chats` change notice refreshes the list. */
export function useChats() {
  return useQuery({ queryKey: chatsKeys.list, queryFn: ({ signal }) => listChats(signal) })
}

function pinOrder(chat: WebSession): string | null {
  return chat.pinnedAt ?? null
}

/**
 * The chats that the list shows under one workspace, pinned first and then newest first (UC-006 S1, BR-004.V1). A chat
 * with nothing in it stays out of the list unless it is open or holds a draft, archived chats stay in the archived
 * section, and the new chat that the page of the workspace shows is not a chat of the list yet. `undefined` until the
 * Host has answered.
 */
export function useWorkspaceChats(workspaceId: string, open: OpenChatState): readonly WebSession[] | undefined {
  const chats = useChats()
  const listed = (chat: WebSession) =>
    chat.sessionId === open.currentSessionId ||
    !!chat.messageCount ||
    !!chat.selection ||
    !!chat.hasSlides ||
    !chat.readable ||
    !!chat.hasDraft ||
    open.draftIds.includes(chat.sessionId)

  return chats.data
    ?.filter(
      chat =>
        chat.workspaceId === workspaceId &&
        !chat.archivedAt &&
        !(open.onPage && chat.sessionId === open.currentSessionId) &&
        listed(chat),
    )
    .toSorted((a, b) => {
      const left = pinOrder(a)
      const right = pinOrder(b)
      if (left !== null || right !== null) {
        if (left === null) return 1
        if (right === null) return -1
        const byPin = right.localeCompare(left)
        if (byPin !== 0) return byPin
      }
      return b.updatedAt.localeCompare(a.updatedAt) || a.sessionId.localeCompare(b.sessionId)
    })
}

export interface ChatSearchState {
  readonly matches: readonly ChatSearchMatch[]
  readonly total: number
  readonly searching: boolean
}

export interface ChatSearchOptions {
  readonly enabled?: boolean
  readonly includeArchived?: boolean
  readonly workspaceId?: string
}

interface SearchResult {
  readonly key: string
  readonly matches: readonly ChatSearchMatch[]
  readonly total: number
  readonly searching: boolean
}

/** Runs the debounced 200ms FTS5 chat search through POST /api/sessions/search. */
export function useChatSearch(query: string, options: ChatSearchOptions = {}): ChatSearchState {
  const { enabled = true, includeArchived, workspaceId } = options
  const words = query.trim().slice(0, 500)
  const key = `${words}\u0000${workspaceId ?? ''}\u0000${includeArchived === true ? '1' : '0'}`
  const [result, setResult] = useState<SearchResult>({ key: '', matches: [], total: 0, searching: false })

  useEffect(() => {
    if (!enabled || !words) return
    const control = new AbortController()
    const timer = setTimeout(() => {
      setResult(previous => ({ ...previous, key, matches: [], total: 0, searching: true }))
      void searchChats(
        {
          words,
          ...(workspaceId === undefined ? {} : { workspaceId }),
          ...(includeArchived === undefined ? {} : { includeArchived }),
        },
        control.signal,
      )
        .then(response => {
          if (control.signal.aborted) return
          setResult({ key, matches: response.matches, total: response.total, searching: false })
        })
        .catch(() => {
          if (control.signal.aborted) return
          setResult({ key, matches: [], total: 0, searching: false })
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      control.abort()
    }
  }, [enabled, words, key, workspaceId, includeArchived])

  const active = enabled && words.length > 0
  const settled = active && result.key === key && !result.searching
  return {
    matches: settled ? result.matches : [],
    total: settled ? result.total : 0,
    searching: active && (result.key !== key || result.searching),
  }
}

/** Renames, pins, archives or moves one chat and keeps the chat list current. */
export function usePatchChat() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: ({ sessionId, patch }: { readonly sessionId: string; readonly patch: ChatPatchBody }) =>
      patchChat(sessionId, patch),
    onSuccess: updated => {
      cache.setQueryData<readonly WebSession[]>(chatsKeys.list, previous =>
        previous?.map(chat => (chat.sessionId === updated.sessionId ? updated : chat)),
      )
      void cache.invalidateQueries({ queryKey: chatsKeys.all })
      void cache.invalidateQueries({ queryKey: workspacesKeys.all })
    },
    onError: async error => {
      if (error instanceof ApiClientError && error.code === 'SESSION_NOT_FOUND')
        await cache.invalidateQueries({ queryKey: chatsKeys.all })
    },
  })
}

/** Deletes one chat and removes it from the chat list cache. */
export function useDeleteChat() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: (sessionId: string) => deleteChat(sessionId),
    onSuccess: result => {
      cache.setQueryData<readonly WebSession[]>(chatsKeys.list, previous =>
        previous?.filter(chat => chat.sessionId !== result.sessionId),
      )
      void cache.invalidateQueries({ queryKey: chatsKeys.all })
      void cache.invalidateQueries({ queryKey: workspacesKeys.all })
    },
    onError: async error => {
      if (error instanceof ApiClientError && error.code === 'SESSION_NOT_FOUND')
        await cache.invalidateQueries({ queryKey: chatsKeys.all })
    },
  })
}

/** Reads the saved approval grants of one chat. */
export function useSessionGrants(sessionId: string, enabled = true) {
  return useQuery({
    queryKey: chatsKeys.grants(sessionId),
    queryFn: ({ signal }) => listSessionGrants(sessionId, signal),
    enabled: sessionId.length > 0 && enabled,
    retry: false,
  })
}

/** Revokes one saved approval grant of a chat and refreshes its grant list. */
export function useRevokeSessionGrant() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: (input: { readonly sessionId: string; readonly grantId: string; readonly expectedVersion?: number }) =>
      revokeSessionGrant(input.sessionId, input.grantId, input.expectedVersion),
    onSuccess: async (_result, input) => {
      await cache.invalidateQueries({ queryKey: chatsKeys.grants(input.sessionId) })
    },
  })
}

/** Converts a chat mutation error to the code and detail that the chat text needs. */
export function chatFailure(error: unknown): ChatFailure {
  return error instanceof ApiClientError
    ? { code: error.code, detail: error.detail }
    : { code: 'HOST_REQUEST_FAILED', detail: {} }
}

/** Returns a function that marks the chat list and the workspace list as stale. */
export function useRefreshChatList(): () => void {
  const cache = useQueryClient()
  return useCallback(() => {
    void cache.invalidateQueries({ queryKey: chatsKeys.all })
    void cache.invalidateQueries({ queryKey: workspacesKeys.all })
  }, [cache])
}
