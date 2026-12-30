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
} from '@deckagent/host-contracts'
import { apiJson } from './client.ts'

export const workspacesKeys = {
  all: ['workspaces'] as const,
  fileList: (workspaceId: string, path?: string) => ['workspaces', workspaceId, 'files', 'list', path ?? ''] as const,
  fileSearch: (workspaceId: string, query: string) => ['workspaces', workspaceId, 'files', 'search', query] as const,
  filePreview: (workspaceId: string, path: string) => ['workspaces', workspaceId, 'files', 'preview', path] as const,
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
