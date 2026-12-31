import type { HttpErrorDetail, HttpFailureResponse } from '../../http/route-helpers.ts'
import type { FolderRefusal } from './workspace.types.ts'

export type WorkspaceErrorCode =
  | 'WORKSPACE_NOT_FOUND'
  | 'WORKSPACE_DEFAULT'
  | 'WORKSPACE_FOLDER_REQUIRED'
  | 'WORKSPACE_FOLDER_INVALID'
  | 'WORKSPACE_FOLDER_UNREADABLE'
  | 'WORKSPACE_FOLDER_REFUSED'
  | 'WORKSPACE_FOLDER_IN_USE'
  | 'WORKSPACE_NAME_EMPTY'
  | 'WORKSPACE_NAME_TOO_LONG'
  | 'WORKSPACES_STALE'
  | 'WORKSPACE_REQUEST_ACTIVE'
  | 'WORKSPACE_TARGET_INVALID'
  | 'WORKSPACE_STORAGE'
  | 'WORKSPACE_SCHEMA'
  | 'PICKER_BUSY'
  | 'PICKER_UNAVAILABLE'
  | 'REVEAL_UNAVAILABLE'
  | 'WORKSPACE_FILE_NOT_FOUND'
  | 'WORKSPACE_FILE_FORBIDDEN'
  | 'WORKSPACE_FILE_UNREADABLE'
  | 'WORKSPACE_LINKED_FOLDER_LIMIT'
  | 'WORKSPACE_LINKED_FOLDER_DUPLICATE'
  | 'WORKSPACE_LINKED_FOLDER_NOT_FOUND'
  | 'WORKSPACE_GRANT_NOT_FOUND'

export interface WorkspaceErrorDetail {
  /** Name of the workspace that already has the folder. */
  readonly workspaceName?: string
  readonly reason?: FolderRefusal
  /** True when a folder inside the refused one may be chosen. */
  readonly allowInside?: boolean
  /** Chat that currently has an active request in the workspace. */
  readonly activeSessionId?: string
}

export class WorkspaceError extends Error {
  constructor(
    public readonly code: WorkspaceErrorCode,
    message: string,
    public readonly detail: WorkspaceErrorDetail = {},
    public readonly status?: number,
  ) {
    super(message)
    this.name = 'WorkspaceError'
  }
}

const workspaceStatus: Readonly<Record<WorkspaceErrorCode, number>> = {
  WORKSPACE_NOT_FOUND: 404,
  WORKSPACE_DEFAULT: 409,
  WORKSPACE_FOLDER_REQUIRED: 400,
  WORKSPACE_FOLDER_INVALID: 400,
  WORKSPACE_FOLDER_UNREADABLE: 422,
  WORKSPACE_FOLDER_REFUSED: 422,
  WORKSPACE_FOLDER_IN_USE: 409,
  WORKSPACE_NAME_EMPTY: 400,
  WORKSPACE_NAME_TOO_LONG: 400,
  WORKSPACES_STALE: 409,
  WORKSPACE_REQUEST_ACTIVE: 409,
  WORKSPACE_TARGET_INVALID: 400,
  WORKSPACE_STORAGE: 500,
  WORKSPACE_SCHEMA: 500,
  PICKER_BUSY: 409,
  PICKER_UNAVAILABLE: 503,
  REVEAL_UNAVAILABLE: 409,
  WORKSPACE_FILE_NOT_FOUND: 404,
  WORKSPACE_FILE_FORBIDDEN: 403,
  WORKSPACE_FILE_UNREADABLE: 422,
  WORKSPACE_LINKED_FOLDER_LIMIT: 400,
  WORKSPACE_LINKED_FOLDER_DUPLICATE: 409,
  WORKSPACE_LINKED_FOLDER_NOT_FOUND: 404,
  WORKSPACE_GRANT_NOT_FOUND: 404,
}

/** Safe details only: a workspace name, a chat ID or a refusal reason, never a path. */
export function mapWorkspaceError(error: unknown): HttpFailureResponse | undefined {
  if (!(error instanceof WorkspaceError)) return undefined
  const { workspaceName, reason, allowInside, activeSessionId } = error.detail
  const detail: HttpErrorDetail = {
    ...(workspaceName === undefined ? {} : { workspaceName }),
    ...(reason === undefined ? {} : { reason }),
    ...(allowInside === undefined ? {} : { allowInside }),
    ...(activeSessionId === undefined ? {} : { activeSessionId }),
  }
  return {
    status: error.status ?? workspaceStatus[error.code],
    code: error.code,
    ...(Object.keys(detail).length > 0 ? { detail } : {}),
  }
}
