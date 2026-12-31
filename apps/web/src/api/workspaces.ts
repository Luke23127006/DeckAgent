import {
  decodePickFolderResponse,
  decodeWorkspaceFileListResponse,
  decodeWorkspaceFilePreviewResponse,
  decodeWorkspaceFileSearchResponse,
  decodeWorkspaceList,
} from '@deckagent/host-contracts'
import type {
  WorkspaceDeleteChatAction,
  WorkspaceFileListBody,
  WorkspaceFilePreviewBody,
  WorkspaceFileSearchBody,
  WorkspaceGrantView,
} from '@deckagent/host-contracts'
import { approvalOperations } from '@deckagent/host-contracts'
import { apiJson } from './client.ts'

export const workspacesKeys = {
  all: ['workspaces'] as const,
  grants: (workspaceId: string) => ['workspaces', workspaceId, 'grants'] as const,
  fileList: (workspaceId: string, path?: string, linkedFolderId?: string) =>
    [
      'workspaces',
      workspaceId,
      'files',
      'list',
      path ?? '',
      ...(linkedFolderId === undefined ? [] : [linkedFolderId]),
    ] as const,
  fileSearch: (workspaceId: string, query: string, linkedFolderId?: string) =>
    [
      'workspaces',
      workspaceId,
      'files',
      'search',
      query,
      ...(linkedFolderId === undefined ? [] : [linkedFolderId]),
    ] as const,
  filePreview: (workspaceId: string, path: string, linkedFolderId?: string) =>
    [
      'workspaces',
      workspaceId,
      'files',
      'preview',
      path,
      ...(linkedFolderId === undefined ? [] : [linkedFolderId]),
    ] as const,
}

/** One write to the workspace list. Each write sends the list version that the client read. */
export type WorkspaceChange =
  | { readonly kind: 'add'; readonly folder: string; readonly expectedVersion: number }
  | { readonly kind: 'select'; readonly id: string; readonly expectedVersion: number }
  | { readonly kind: 'rename'; readonly id: string; readonly name: string; readonly expectedVersion: number }
  | { readonly kind: 'relink'; readonly id: string; readonly folder: string; readonly expectedVersion: number }
  | {
      readonly kind: 'remove'
      readonly id: string
      readonly expectedVersion: number
      readonly chatAction?: WorkspaceDeleteChatAction
      readonly targetWorkspaceId?: string
    }

function send(path: string, method: string, body: unknown) {
  return apiJson(path, decodeWorkspaceList, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function workspacePath(id: string, part: string): string {
  return `/api/workspaces/${encodeURIComponent(id)}/${part}`
}

function decodeRevealed(value: unknown): { readonly revealed: true } {
  if (typeof value !== 'object' || value === null || !('revealed' in value) || value.revealed !== true)
    throw new Error('INVALID_RESPONSE')
  return { revealed: true }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function decodeWorkspaceGrants(value: unknown): { readonly grants: readonly WorkspaceGrantView[] } {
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

function decodeDeleted(value: unknown, id: string): { readonly deleted: true; readonly id: string } {
  if (!isRecord(value) || value.deleted !== true || value.id !== id) throw new Error('INVALID_RESPONSE')
  return { deleted: true, id }
}

export function getWorkspaces(signal?: AbortSignal) {
  return apiJson('/api/workspaces', decodeWorkspaceList, { signal: signal ?? null })
}

/** Sends one workspace write. Folder paths go only to the local Host; the Browser reads no folder. */
export function changeWorkspaces(change: WorkspaceChange) {
  const { expectedVersion } = change
  switch (change.kind) {
    case 'add':
      return send('/api/workspaces', 'POST', { folder: change.folder, expectedVersion })
    case 'select':
      return send('/api/workspaces/selected', 'PUT', { id: change.id, expectedVersion })
    case 'rename':
      return send(`/api/workspaces/${encodeURIComponent(change.id)}`, 'PUT', { name: change.name, expectedVersion })
    case 'relink':
      return send(workspacePath(change.id, 'folder'), 'PUT', { folder: change.folder, expectedVersion })
    case 'remove':
      return send(`/api/workspaces/${encodeURIComponent(change.id)}`, 'DELETE', {
        expectedVersion,
        ...(change.chatAction === undefined ? {} : { chatAction: change.chatAction }),
        ...(change.targetWorkspaceId === undefined ? {} : { targetWorkspaceId: change.targetWorkspaceId }),
      })
  }
  const unreachable: never = change
  return unreachable
}

/** Opens the native Windows folder picker on the Host. */
export function pickWorkspaceFolder() {
  return apiJson('/api/workspaces/pick-folder', decodePickFolderResponse, { method: 'POST' })
}

/** Opens a workspace folder in Windows Explorer through the Host. */
export function revealWorkspaceFolder(id: string) {
  return apiJson(workspacePath(id, 'reveal'), decodeRevealed, { method: 'POST' })
}

/** Adds one linked folder to a workspace. */
export function addLinkedFolder(workspaceId: string, folder: string, expectedVersion: number) {
  return apiJson(workspacePath(workspaceId, 'linked-folders'), decodeWorkspaceList, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ folder, expectedVersion }),
  })
}

/** Removes one linked folder from a workspace. */
export function removeLinkedFolder(workspaceId: string, linkedFolderId: string, expectedVersion: number) {
  return apiJson(
    workspacePath(workspaceId, `linked-folders/${encodeURIComponent(linkedFolderId)}`),
    decodeWorkspaceList,
    {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedVersion }),
    },
  )
}

/** Lists the saved approval grants of one workspace. */
export function listWorkspaceGrants(workspaceId: string, signal?: AbortSignal) {
  return apiJson(workspacePath(workspaceId, 'grants'), decodeWorkspaceGrants, { signal: signal ?? null })
}

/** Revokes one saved approval grant of a workspace. */
export function revokeWorkspaceGrant(workspaceId: string, grantId: string, expectedVersion?: number) {
  return apiJson(
    workspacePath(workspaceId, `grants/${encodeURIComponent(grantId)}`),
    value => decodeDeleted(value, grantId),
    {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(expectedVersion === undefined ? {} : { expectedVersion }),
    },
  )
}

/** Lists one directory of a workspace folder. */
export function listWorkspaceFiles(workspaceId: string, body: WorkspaceFileListBody, signal?: AbortSignal) {
  return apiJson(workspacePath(workspaceId, 'files/list'), decodeWorkspaceFileListResponse, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ?? null,
  })
}

/** Searches file and folder names in a workspace folder. */
export function searchWorkspaceFiles(workspaceId: string, body: WorkspaceFileSearchBody, signal?: AbortSignal) {
  return apiJson(workspacePath(workspaceId, 'files/search'), decodeWorkspaceFileSearchResponse, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ?? null,
  })
}

/** Reads a bounded read-only preview of one workspace file. */
export function previewWorkspaceFile(workspaceId: string, body: WorkspaceFilePreviewBody, signal?: AbortSignal) {
  return apiJson(workspacePath(workspaceId, 'files/preview'), decodeWorkspaceFilePreviewResponse, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ?? null,
  })
}
