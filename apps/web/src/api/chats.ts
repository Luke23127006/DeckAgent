import {
  decodeChat,
  decodeChatDeleteResult,
  decodeChatList,
  decodeChatSearchResponse,
  decodeHistory,
  decodeStoredActivities,
  decodeStoredRequests,
} from '@deckagent/host-contracts'
import type { ChatPatchBody, ChatSearchResponse, ModelSelection, SessionGrantView } from '@deckagent/host-contracts'
import { approvalOperations } from '@deckagent/host-contracts'
import { apiJson } from './client.ts'

/** Keys of the chat list. Each key starts with `chats`, so a `chats` notice invalidates all of them. */
export const chatsKeys = {
  all: ['chats'] as const,
  list: ['chats', 'list'] as const,
  grants: (sessionId: string) => ['chats', sessionId, 'grants'] as const,
}

function chatBase(sessionId: string): string {
  return `/api/sessions/${encodeURIComponent(sessionId)}`
}

function chatPath(sessionId: string, part: string): string {
  return `${chatBase(sessionId)}/${part}`
}

export interface CompactChatReply {
  readonly compacted: true
  readonly requestId: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function decodeCompactChatReply(value: unknown): CompactChatReply {
  if (!isRecord(value) || value.compacted !== true || typeof value.requestId !== 'string' || !value.requestId)
    throw new Error('INVALID_RESPONSE')
  return { compacted: true, requestId: value.requestId }
}

export interface ChatSearchBody {
  readonly words: string
  readonly workspaceId?: string
  readonly includeArchived?: boolean
}

/** Reads every saved chat from GET /api/sessions. */
export function listChats(signal?: AbortSignal) {
  return apiJson('/api/sessions', decodeChatList, { signal: signal ?? null })
}

/** Searches chat titles and message text through POST /api/sessions/search. */
export function searchChats(body: ChatSearchBody, signal?: AbortSignal): Promise<ChatSearchResponse> {
  return apiJson('/api/sessions/search', decodeChatSearchResponse, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ?? null,
  })
}

/**
 * Creates an empty chat in the workspace in use. The Host gives it the most recent model choice (FR-053) unless
 * `selection` is given.
 */
export function createChat(selection?: ModelSelection) {
  return apiJson('/api/sessions', decodeChat, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(selection === undefined ? {} : { selection }),
  })
}

/** Saves the model choice of one chat. The choice starts no request. */
export function selectModel(sessionId: string, selection: ModelSelection) {
  return apiJson(chatPath(sessionId, 'selection'), decodeChat, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(selection),
  })
}

/** Renames, pins, archives or moves one chat through PATCH /api/sessions/:id. */
export function patchChat(sessionId: string, patch: ChatPatchBody) {
  return apiJson(chatBase(sessionId), decodeChat, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(patch),
  })
}

/** Deletes a chat and its saved work through DELETE /api/sessions/:id. */
export function deleteChat(sessionId: string) {
  return apiJson(chatBase(sessionId), decodeChatDeleteResult, { method: 'DELETE' })
}

/** Reads the public history of one chat. */
export function readHistory(sessionId: string) {
  return apiJson(chatPath(sessionId, 'history'), decodeHistory)
}

/** Reads the saved requests of one chat. */
export function listRequests(sessionId: string) {
  return apiJson(chatPath(sessionId, 'requests'), decodeStoredRequests)
}

/** Reads the saved activities of one chat. */
export function listActivities(sessionId: string) {
  return apiJson(chatPath(sessionId, 'activities'), decodeStoredActivities)
}

/** Starts a bounded summary of the conversation in a chat. */
export function compactChat(sessionId: string): Promise<CompactChatReply> {
  return apiJson(chatPath(sessionId, 'compact'), decodeCompactChatReply, { method: 'POST' })
}

function decodeSessionGrants(value: unknown): { readonly grants: readonly SessionGrantView[] } {
  if (!isRecord(value) || !Array.isArray(value.grants)) throw new Error('INVALID_RESPONSE')
  const grants = value.grants.map(item => {
    if (!isRecord(item)) throw new Error('INVALID_RESPONSE')
    if (typeof item.id !== 'string' || typeof item.scopeKey !== 'string' || typeof item.createdAt !== 'string')
      throw new Error('INVALID_RESPONSE')
    const operation = approvalOperations.find(operation => operation === item.operation)
    if (!operation) throw new Error('INVALID_RESPONSE')
    return { id: item.id, operation, scopeKey: item.scopeKey, createdAt: item.createdAt }
  })
  return { grants }
}

function decodeDeletedSessionGrant(value: unknown, id: string): { readonly deleted: true; readonly id: string } {
  if (!isRecord(value) || value.deleted !== true || value.id !== id) throw new Error('INVALID_RESPONSE')
  return { deleted: true, id }
}

/** Lists the saved approval grants of one chat. */
export function listSessionGrants(sessionId: string, signal?: AbortSignal) {
  return apiJson(chatPath(sessionId, 'grants'), decodeSessionGrants, { signal: signal ?? null })
}

/** Revokes one saved approval grant of a chat. */
export function revokeSessionGrant(sessionId: string, grantId: string, expectedVersion?: number) {
  return apiJson(
    chatPath(sessionId, `grants/${encodeURIComponent(grantId)}`),
    value => decodeDeletedSessionGrant(value, grantId),
    {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(expectedVersion === undefined ? {} : { expectedVersion }),
    },
  )
}
