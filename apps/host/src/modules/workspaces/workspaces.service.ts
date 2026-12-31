import { spawn } from 'node:child_process'
import type {
  ApprovalOperation,
  PickFolderResponse,
  WorkspaceDeleteChatAction,
  WorkspaceGrantView,
  WorkspaceLinkedFolderView,
  WorkspaceList,
} from '@deckagent/host-contracts'
import type { SqliteWorkspaceStore } from './workspaces.store.ts'
import { WorkspaceError } from './workspaces.errors.ts'
import { createWindowsFolderPicker } from './native-folder-dialog.ts'
import type { FolderPicker } from './native-folder-dialog.ts'

export interface WorkspaceChats {
  activeRequestSessionId?(workspaceId: string): Promise<string | undefined>
  /** Legacy compatibility for the pre-Task-02 chat service; replaced by activeRequestSessionId. */
  hasActiveRequest?(workspaceId: string): Promise<boolean>
  moveToDefault(workspaceId: string): Promise<void>
  moveToWorkspace?(fromWorkspaceId: string, toWorkspaceId: string): Promise<void>
  deleteWorkspaceChats?(workspaceId: string): Promise<void>
}

export interface WorkspaceServiceOptions {
  readonly picker?: FolderPicker
  readonly revealPath?: (folder: string) => void | Promise<void>
  readonly platform?: NodeJS.Platform
}

export interface WorkspaceRemoveOptions {
  readonly chatAction?: WorkspaceDeleteChatAction
  readonly targetWorkspaceId?: string
}

function isFolderPicker(value: unknown): value is FolderPicker {
  return typeof value === 'object' && value !== null && 'pick' in value && typeof value.pick === 'function'
}

function defaultRevealPath(folder: string, platform: NodeJS.Platform): void {
  if (platform !== 'win32') throw new WorkspaceError('REVEAL_UNAVAILABLE', 'Reveal is not available')
  const child = spawn('explorer.exe', [folder], { detached: true, stdio: 'ignore', windowsHide: true })
  child.on('error', () => {})
  child.unref()
}

/** Coordinates workspace store changes with folders, recent folders, active requests and chat actions. */
export class WorkspaceService {
  private readonly picker: FolderPicker
  private readonly revealPath: (folder: string) => void | Promise<void>
  private readonly platform: NodeJS.Platform

  constructor(
    private readonly store: SqliteWorkspaceStore,
    private readonly chats: WorkspaceChats,
    options: WorkspaceServiceOptions | FolderPicker | ((folder: string) => void | Promise<void>) = {},
    revealPath?: (folder: string) => void | Promise<void>,
  ) {
    if (typeof options === 'function') {
      this.platform = process.platform
      this.picker = createWindowsFolderPicker()
      this.revealPath = options
      return
    }
    if (isFolderPicker(options)) {
      this.platform = process.platform
      this.picker = options
      this.revealPath = revealPath ?? (folder => defaultRevealPath(folder, this.platform))
      return
    }
    this.platform = options.platform ?? process.platform
    this.picker = options.picker ?? createWindowsFolderPicker()
    this.revealPath = options.revealPath ?? (folder => defaultRevealPath(folder, this.platform))
  }

  async list(): Promise<WorkspaceList> {
    return this.listWorkspaces()
  }

  async add(folder: unknown, expectedVersion: number): Promise<WorkspaceList> {
    await this.store.add(folder, expectedVersion)
    return this.listWorkspaces()
  }

  async select(id: string, expectedVersion: number): Promise<WorkspaceList> {
    this.store.select(id, expectedVersion)
    return this.listWorkspaces()
  }

  async rename(id: string, name: unknown, expectedVersion: number): Promise<WorkspaceList> {
    this.store.rename(id, name, expectedVersion)
    return this.listWorkspaces()
  }

  async relink(id: string, folder: unknown, expectedVersion: number): Promise<WorkspaceList> {
    await this.requireNoActiveRequest(id)
    await this.store.relink(id, folder, expectedVersion)
    return this.listWorkspaces()
  }

  async listLinkedFolders(id: string): Promise<readonly WorkspaceLinkedFolderView[]> {
    return this.store.listLinkedFolders(id)
  }

  async addLinkedFolder(id: string, folder: unknown, expectedVersion?: number): Promise<WorkspaceList> {
    await this.store.addLinkedFolder(id, folder, expectedVersion)
    return this.listWorkspaces()
  }

  async removeLinkedFolder(id: string, linkedFolderId: string, expectedVersion?: number): Promise<WorkspaceList> {
    this.store.removeLinkedFolder(id, linkedFolderId, expectedVersion)
    return this.listWorkspaces()
  }

  listGrants(id: string): readonly WorkspaceGrantView[] {
    return this.store.listGrants(id)
  }

  addGrant(id: string, operation: ApprovalOperation, scopeKey: string): WorkspaceGrantView {
    return this.store.addGrant(id, operation, scopeKey)
  }

  hasGrant(id: string, operation: ApprovalOperation, scopeKey: string): boolean {
    return this.store.hasGrant(id, operation, scopeKey)
  }

  revokeGrant(id: string, grantId: string, expectedVersion?: number): boolean {
    return this.store.revokeGrant(id, grantId, expectedVersion)
  }

  async remove(
    id: string,
    expectedVersion: number,
    chatActionOrOptions: WorkspaceDeleteChatAction | WorkspaceRemoveOptions = 'move-default',
    targetWorkspaceId?: string,
  ): Promise<WorkspaceList> {
    const chatAction =
      typeof chatActionOrOptions === 'string' ? chatActionOrOptions : (chatActionOrOptions.chatAction ?? 'move-default')
    const requestedTarget =
      typeof chatActionOrOptions === 'string' ? targetWorkspaceId : chatActionOrOptions.targetWorkspaceId
    await this.requireNoActiveRequest(id)
    let target: string | undefined
    if (chatAction === 'move-workspace') {
      if (requestedTarget === undefined || requestedTarget === id || !this.store.exists(requestedTarget))
        throw new WorkspaceError('WORKSPACE_TARGET_INVALID', 'The target workspace is not available')
      target = requestedTarget
    }
    this.store.assertRemovable(id, expectedVersion)

    if (chatAction === 'move-default') await this.chats.moveToDefault(id)
    else if (chatAction === 'move-workspace') {
      if (target === undefined)
        throw new WorkspaceError('WORKSPACE_TARGET_INVALID', 'The target workspace is not available')
      if (this.chats.moveToWorkspace) await this.chats.moveToWorkspace(id, target)
      else await this.chats.moveToDefault(id)
    } else if (chatAction === 'delete-chats') {
      if (this.chats.deleteWorkspaceChats) await this.chats.deleteWorkspaceChats(id)
      else await this.chats.moveToDefault(id)
    } else throw new WorkspaceError('WORKSPACE_TARGET_INVALID', 'The chat action is not supported')

    const version = this.store.remove(id, expectedVersion, { publish: false })
    this.store.publishVersion(version)
    return this.listWorkspaces()
  }

  async pickFolder(signal?: AbortSignal): Promise<PickFolderResponse> {
    const picked = await this.picker.pick(undefined, signal)
    if (picked.cancelled) return picked
    const canonical = await this.store.inspectFolder(picked.folder)
    this.store.recordRecentFolder(canonical)
    return { cancelled: false, folder: canonical }
  }

  async revealFolder(id: string): Promise<{ readonly revealed: true }> {
    const workspace = await this.store.get(id)
    if (!workspace.folder || workspace.folderStatus !== 'available')
      throw new WorkspaceError('REVEAL_UNAVAILABLE', 'The workspace folder is not available')
    let verified: string
    try {
      verified = await this.store.inspectFolder(workspace.folder)
    } catch {
      throw new WorkspaceError('REVEAL_UNAVAILABLE', 'The workspace folder is not available')
    }
    if (verified !== workspace.folder)
      throw new WorkspaceError('REVEAL_UNAVAILABLE', 'The workspace folder is not available')
    try {
      await this.revealPath(verified)
    } catch {
      throw new WorkspaceError('REVEAL_UNAVAILABLE', 'Reveal is not available')
    }
    return { revealed: true }
  }

  close(): void {
    this.picker.close?.()
  }

  private async listWorkspaces(): Promise<WorkspaceList> {
    const workspaces = await this.store.list()
    const recentFolders = this.store.listRecentFolders(this.store.folders())
    return {
      workspaces,
      selectedId: this.store.selectedId(),
      version: this.store.version(),
      recentFolders,
    }
  }

  // UC-013 A5: a workspace with an active request in one of its chats is not removed or moved; no request is stopped.
  private async requireNoActiveRequest(workspaceId: string): Promise<void> {
    if (this.chats.activeRequestSessionId) {
      const activeSessionId = await this.chats.activeRequestSessionId(workspaceId)
      if (activeSessionId !== undefined)
        throw new WorkspaceError('WORKSPACE_REQUEST_ACTIVE', 'Workspace has an active request', { activeSessionId })
      return
    }
    if (this.chats.hasActiveRequest && (await this.chats.hasActiveRequest(workspaceId)))
      throw new WorkspaceError('WORKSPACE_REQUEST_ACTIVE', 'Workspace has an active request')
  }
}
