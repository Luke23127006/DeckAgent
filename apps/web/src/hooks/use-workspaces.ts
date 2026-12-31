import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { WorkspaceList } from '@deckagent/host-contracts'
import { ApiClientError } from '../api/client.ts'
import type { ClientErrorCode } from '../api/client.ts'
import { chatsKeys } from '../api/chats.ts'
import {
  addLinkedFolder,
  changeWorkspaces,
  getWorkspaces,
  listWorkspaceGrants,
  pickWorkspaceFolder,
  removeLinkedFolder,
  revealWorkspaceFolder,
  revokeWorkspaceGrant,
  workspacesKeys,
} from '../api/workspaces.ts'
import type { WorkspaceChange } from '../api/workspaces.ts'

export type { WorkspaceChange }

/** The code and the safe detail of a refused workspace write, such as `activeSessionId` of an active request. */
export interface WorkspaceFailure {
  readonly code: ClientErrorCode
  readonly detail: Readonly<Record<string, string | boolean>>
}

/** Reads the workspace list. A `workspaces` change notice refreshes it. */
export function useWorkspaces() {
  return useQuery({ queryKey: workspacesKeys.all, queryFn: ({ signal }) => getWorkspaces(signal) })
}

/**
 * Sends one workspace write. A success stores the returned list. A stale or missing workspace refreshes the list.
 * A removal also refreshes the chats, because the chats of the removed workspace become ungrouped.
 */
export function useWorkspaceChange() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: changeWorkspaces,
    onSuccess: async (next, change) => {
      cache.setQueryData<WorkspaceList>(workspacesKeys.all, previous =>
        previous && previous.version > next.version ? previous : next,
      )
      if (change.kind === 'remove') await cache.invalidateQueries({ queryKey: chatsKeys.all })
    },
    onError: async error => {
      if (
        error instanceof ApiClientError &&
        (error.code === 'WORKSPACES_STALE' || error.code === 'WORKSPACE_NOT_FOUND')
      )
        await cache.invalidateQueries({ queryKey: workspacesKeys.all })
    },
  })
}

/** Opens the native folder picker on the Host and refreshes the recent folders after a choice. */
export function usePickWorkspaceFolder() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: pickWorkspaceFolder,
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: workspacesKeys.all })
    },
  })
}

/** Opens a workspace folder in Windows Explorer through the Host. */
export function useRevealWorkspaceFolder() {
  return useMutation({
    mutationFn: (workspaceId: string) => revealWorkspaceFolder(workspaceId),
  })
}

function useWorkspaceListWrite<TInput>(mutationFn: (input: TInput) => Promise<WorkspaceList>) {
  const cache = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: next => {
      cache.setQueryData<WorkspaceList>(workspacesKeys.all, previous =>
        previous && previous.version > next.version ? previous : next,
      )
      void cache.invalidateQueries({ queryKey: workspacesKeys.all })
    },
  })
}

/** Adds one linked folder to a workspace and stores the returned workspace list. */
export function useAddLinkedFolder() {
  return useWorkspaceListWrite(
    (input: { readonly workspaceId: string; readonly folder: string; readonly expectedVersion: number }) =>
      addLinkedFolder(input.workspaceId, input.folder, input.expectedVersion),
  )
}

/** Removes one linked folder from a workspace and stores the returned workspace list. */
export function useRemoveLinkedFolder() {
  return useWorkspaceListWrite(
    (input: { readonly workspaceId: string; readonly linkedFolderId: string; readonly expectedVersion: number }) =>
      removeLinkedFolder(input.workspaceId, input.linkedFolderId, input.expectedVersion),
  )
}

/** Reads the saved approval grants of one workspace. */
export function useWorkspaceGrants(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: workspacesKeys.grants(workspaceId),
    queryFn: ({ signal }) => listWorkspaceGrants(workspaceId, signal),
    enabled: workspaceId.length > 0 && enabled,
    retry: false,
  })
}

/** Revokes one saved approval grant of a workspace and refreshes the grant list. */
export function useRevokeWorkspaceGrant() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      readonly workspaceId: string
      readonly grantId: string
      readonly expectedVersion?: number
    }) => revokeWorkspaceGrant(input.workspaceId, input.grantId, input.expectedVersion),
    onSuccess: async (_result, input) => {
      await cache.invalidateQueries({ queryKey: workspacesKeys.grants(input.workspaceId) })
      await cache.invalidateQueries({ queryKey: workspacesKeys.all })
    },
  })
}

/** Converts a mutation error to the code and the detail that the workspace text needs. */
export function workspaceFailure(error: unknown): WorkspaceFailure {
  return error instanceof ApiClientError
    ? { code: error.code, detail: error.detail }
    : { code: 'HOST_REQUEST_FAILED', detail: {} }
}
