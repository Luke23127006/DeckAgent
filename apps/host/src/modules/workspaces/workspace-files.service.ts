import type {
  WorkspaceFileEntry,
  WorkspaceFileListResponse,
  WorkspaceFilePreviewResponse,
  WorkspaceFileSearchResponse,
} from '@deckagent/host-contracts'
import type { SqliteWorkspaceStore } from './workspaces.store.ts'
import { WorkspaceError } from './workspaces.errors.ts'

export interface WorkspaceFileListResult {
  readonly entries: readonly WorkspaceFileEntry[]
  readonly truncated: boolean
}

export interface WorkspaceFilePreviewResult {
  readonly kind: 'text' | 'image'
  readonly contentType: string
  readonly text?: string
  readonly imageBase64?: string
  readonly truncated: boolean
  readonly omitted?: readonly string[]
}

export interface WorkspaceFileAccess {
  list(folder: string, path: string | undefined, signal: AbortSignal): Promise<WorkspaceFileListResult>
  search(
    folder: string,
    query: string,
    limit: number | undefined,
    signal: AbortSignal,
  ): Promise<WorkspaceFileListResult>
  preview(folder: string, path: string, signal: AbortSignal): Promise<WorkspaceFilePreviewResult>
}

export type WorkspaceFileReads =
  | { readonly readByAgent: (workspaceId: string) => Promise<readonly string[]> }
  | ((workspaceId: string) => Promise<readonly string[]>)

function errorCodeOf(error: unknown): string | undefined {
  if (!error || typeof error !== 'object' || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

function translateFileError(error: unknown): never {
  if (error instanceof WorkspaceError) throw error
  const code = errorCodeOf(error)
  if (code === 'WORKSPACE_FILE_NOT_FOUND' || code === 'WORKSPACE_FILE_FORBIDDEN')
    throw new WorkspaceError(code, 'The workspace file is not available')
  throw new WorkspaceError('WORKSPACE_FILE_UNREADABLE', 'The workspace file cannot be read')
}

/** Read-only workspace file use cases. Never writes, deletes or renames project files. */
export class WorkspaceFileService {
  constructor(
    private readonly workspaces: Pick<SqliteWorkspaceStore, 'get'>,
    private readonly access: WorkspaceFileAccess,
    private readonly reads?: WorkspaceFileReads,
  ) {}

  async list(
    workspaceId: string,
    path?: string,
    signalOrLinked?: AbortSignal | string,
    linkedFolderId?: string,
  ): Promise<WorkspaceFileListResponse> {
    const target = this.target(signalOrLinked, linkedFolderId)
    const folder = await this.availableFolder(workspaceId, target.linkedFolderId)
    const result = await this.run(() => this.access.list(folder, path, target.signal))
    const labels = await this.agentLabels(workspaceId, target.linkedFolderId)
    return {
      workspaceId,
      path: path ?? '',
      entries: this.markRead(result.entries, labels),
      truncated: result.truncated,
    }
  }

  async search(
    workspaceId: string,
    query: string,
    limitOrLinked?: number | string,
    signalOrLinked?: AbortSignal | string,
    linkedFolderId?: string,
  ): Promise<WorkspaceFileSearchResponse> {
    const limit = typeof limitOrLinked === 'string' ? undefined : limitOrLinked
    const linkedFromLimit = typeof limitOrLinked === 'string' ? limitOrLinked : undefined
    const target = this.target(signalOrLinked, linkedFromLimit ?? linkedFolderId)
    const folder = await this.availableFolder(workspaceId, target.linkedFolderId)
    const result = await this.run(() => this.access.search(folder, query, limit, target.signal))
    const labels = await this.agentLabels(workspaceId, target.linkedFolderId)
    return {
      workspaceId,
      entries: this.markRead(result.entries, labels),
      truncated: result.truncated,
    }
  }

  async preview(
    workspaceId: string,
    path: string,
    signalOrLinked?: AbortSignal | string,
    linkedFolderId?: string,
  ): Promise<WorkspaceFilePreviewResponse> {
    const target = this.target(signalOrLinked, linkedFolderId)
    const folder = await this.availableFolder(workspaceId, target.linkedFolderId)
    const result = await this.run(() => this.access.preview(folder, path, target.signal))
    return {
      workspaceId,
      path,
      kind: result.kind,
      contentType: result.contentType,
      ...(result.text === undefined ? {} : { text: result.text }),
      ...(result.imageBase64 === undefined ? {} : { imageBase64: result.imageBase64 }),
      truncated: result.truncated,
      ...(result.omitted === undefined ? {} : { omitted: result.omitted }),
    }
  }

  private target(
    signalOrLinked?: AbortSignal | string,
    linkedFolderId?: string,
  ): { readonly signal: AbortSignal; readonly linkedFolderId?: string } {
    const signal = signalOrLinked instanceof AbortSignal ? signalOrLinked : new AbortController().signal
    const linked = typeof signalOrLinked === 'string' ? signalOrLinked : linkedFolderId
    return { signal, ...(linked === undefined ? {} : { linkedFolderId: linked }) }
  }

  private async availableFolder(workspaceId: string, linkedFolderId?: string): Promise<string> {
    const workspace = await this.workspaces.get(workspaceId)
    if (linkedFolderId !== undefined) {
      const linked = workspace.linkedFolders.find(item => item.id === linkedFolderId)
      if (!linked) throw new WorkspaceError('WORKSPACE_LINKED_FOLDER_NOT_FOUND', 'Linked folder is not set up')
      if (linked.folderStatus !== 'available')
        throw new WorkspaceError('WORKSPACE_FILE_UNREADABLE', 'The linked folder is not available', {}, 409)
      return linked.folder
    }
    if (!workspace.folder || workspace.folderStatus !== 'available')
      throw new WorkspaceError('WORKSPACE_FILE_UNREADABLE', 'The workspace folder is not available', {}, 409)
    return workspace.folder
  }

  private async run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation()
    } catch (error) {
      translateFileError(error)
    }
  }

  private async agentLabels(workspaceId: string, linkedFolderId?: string): Promise<ReadonlySet<string> | undefined> {
    if (!this.reads) return undefined
    try {
      const reads = this.reads
      const labels = typeof reads === 'function' ? await reads(workspaceId) : await reads.readByAgent(workspaceId)
      if (linkedFolderId === undefined) return new Set(labels.map(label => label.replaceAll('\\', '/')))
      const linked = (await this.workspaces.get(workspaceId)).linkedFolders.find(item => item.id === linkedFolderId)
      if (!linked) return new Set()
      const prefix = `@linked/${linked.name}/`
      return new Set(
        labels
          .filter(label => label.replaceAll('\\', '/').startsWith(prefix))
          .map(label => label.replaceAll('\\', '/').slice(prefix.length)),
      )
    } catch {
      return new Set()
    }
  }

  private markRead(
    entries: readonly WorkspaceFileEntry[],
    labels: ReadonlySet<string> | undefined,
  ): readonly WorkspaceFileEntry[] {
    if (!labels) return entries
    return entries.map(entry => (entry.kind === 'file' ? { ...entry, readByAgent: labels.has(entry.path) } : entry))
  }
}
