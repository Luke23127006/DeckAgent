import type { SqliteWorkspaceStore } from './workspaces.store.ts'

export { SqliteWorkspaceStore } from './workspaces.store.ts'
export { WorkspaceService } from './workspaces.service.ts'
export type { WorkspaceChats, WorkspaceRemoveOptions, WorkspaceServiceOptions } from './workspaces.service.ts'
export { WorkspaceFileService } from './workspace-files.service.ts'
export type { WorkspaceFileAccess, WorkspaceFileReads } from './workspace-files.service.ts'
export { createWindowsFolderPicker } from './native-folder-dialog.ts'
export type { FolderPicker, WindowsFolderPickerOptions } from './native-folder-dialog.ts'
export { createWorkspaceRoutes } from './workspaces.routes.ts'
export { WorkspaceError, mapWorkspaceError } from './workspaces.errors.ts'
export type { WorkspaceErrorCode, WorkspaceErrorDetail } from './workspaces.errors.ts'

export type WorkspaceLookup = Pick<SqliteWorkspaceStore, 'selectedId' | 'get' | 'folders'>
export type { FolderIdentity, FolderPolicyOptions } from './folder-policy.ts'
export type { Workspace, WorkspaceState } from './workspace.types.ts'
