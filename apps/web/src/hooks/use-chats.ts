import type { WebSession } from '@deckagent/host-contracts'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { chatsKeys, listChats } from '../api/chats.ts'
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

/** Reads every saved chat. A `chats` change notice refreshes the list. */
export function useChats() {
  return useQuery({ queryKey: chatsKeys.list, queryFn: ({ signal }) => listChats(signal) })
}

/** The chats that an earlier query loaded. It sends no request, so the deck reads a chat title from the cache. */
export function useLoadedChats() {
  return useQuery({ queryKey: chatsKeys.list, queryFn: ({ signal }) => listChats(signal), enabled: false })
}

/**
 * The chats that the list shows under one workspace, newest first (UC-006 S1, BR-004.V1). A chat with nothing in it
 * stays out of the list unless it is open or holds a draft, and the new chat that the page of the workspace shows is
 * not a chat of the list yet. `undefined` until the Host has answered.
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
        chat.workspaceId === workspaceId && !(open.onPage && chat.sessionId === open.currentSessionId) && listed(chat),
    )
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.sessionId.localeCompare(b.sessionId))
}

/** Returns a function that marks the chat list and the workspace list as stale. */
export function useRefreshChatList(): () => void {
  const cache = useQueryClient()
  return useCallback(() => {
    void cache.invalidateQueries({ queryKey: chatsKeys.all })
    void cache.invalidateQueries({ queryKey: workspacesKeys.all })
  }, [cache])
}
