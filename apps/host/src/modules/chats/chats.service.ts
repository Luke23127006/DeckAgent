import type { AttachmentChats } from '../attachments/index.ts'
import type { DeckChats } from '../deck/index.ts'
import type { RunOwner } from '../../runs/ports.ts'
import type {
  ActiveRequestStatus,
  AttachmentView,
  ChatDeleteResult,
  ChatPatchBody,
  ChatSearchResponse,
  MarkedSlideRegion,
  ModelSelection,
  PermissionMode,
  SessionGrantView,
  StoredActivity,
  StoredRequest,
  TitleSource,
  WebSession,
} from '@deckagent/host-contracts'
import type { WorkspaceChats, WorkspaceLookup } from '../workspaces/index.ts'
import type { ResearchChats } from '../research/index.ts'
import { ChatError, type ChatErrorCode } from './chats.errors.ts'
import type { ChatPatchInput, ChatSearchQuery } from './chats.store.ts'

export interface ChatInfo {
  readonly workspaceId: string
  readonly selection?: ModelSelection
  readonly removedSelection?: ModelSelection
  readonly permissionMode?: PermissionMode
}

/** One saved chat as the chat store reads it. */
export interface ChatRecord {
  readonly sessionId: string
  readonly createdAt: string
  readonly updatedAt: string
  readonly messageCount: number
  readonly workspaceId: string
  readonly selection?: ModelSelection
  readonly removedSelection?: ModelSelection
  readonly permissionMode?: PermissionMode
  readonly title: string
  readonly titleSource?: TitleSource
  readonly pinnedAt?: string | null
  readonly archivedAt?: string | null
  readonly readable: boolean
}

/** The chat part of the session database. `SqliteChatStore` implements it. */
export interface ChatStore {
  getInfo(sessionId: string): Promise<ChatInfo | undefined>
  read(sessionId: string): Promise<readonly ChatHistoryMessage[]>
  chats(): Promise<readonly ChatRecord[]>
  list(): Promise<readonly { readonly sessionId: string; readonly workspaceId: string }[]>
  create(workspaceId: string, selection?: ModelSelection): Promise<{ readonly sessionId: string }>
  select(sessionId: string, selection: ModelSelection): Promise<unknown>
  search(words: string, chatIds: readonly string[]): Promise<readonly string[]>
  searchFts(query: ChatSearchQuery): Promise<ChatSearchResponse>
  patch(sessionId: string, patch: ChatPatchInput): Promise<ChatRecord>
  delete(sessionId: string): Promise<void>
  moveToDefault(workspaceId: string): Promise<void>
  moveToWorkspace?(fromWorkspaceId: string, toWorkspaceId: string): Promise<readonly string[]>
}

/** One stored request of a chat, with the run owner that the run store keeps. */
export type ChatRunRecord = Omit<StoredRequest, 'sessionId'> & { readonly owner: RunOwner }

/** The runs of a chat as the run store reads them. */
export interface ChatRuns {
  activeFor(owner: RunOwner): string | undefined
  activities(owner: RunOwner): readonly StoredActivity[]
  list(owner: RunOwner): readonly ChatRunRecord[]
  activeStatus?(owner: RunOwner): ActiveRequestStatus | undefined
  queuedCount?(owner: RunOwner): number
  stopAndWaitIdle?(owner: RunOwner): Promise<void>
  unbind?(ownerKey: string): void
  listSessionGrants?(sessionId: string): readonly SessionGrantView[]
  revokeSessionGrant?(sessionId: string, grantId: string): boolean
}

/** Removes the deck rows and files of a deleted chat. `DeckService` implements it. */
export interface ChatDeckCleanup {
  deleteChat(sessionId: string): Promise<void> | void
}

/** Removes the attachment files and draft rows of a deleted chat. `AttachmentService` implements it. */
export interface ChatAttachmentCleanup {
  /** Cancels in-flight uploads and preparations and returns the attachment IDs to erase after commit. */
  prepareDeleteChat(sessionId: string): Promise<readonly string[]>
  finishDeleteChat(sessionId: string, attachmentIds: readonly string[]): Promise<void>
  restoreDeleteChat?(sessionId: string): void
}

/** Removes the per-chat runtime data of a deleted chat. Runtime adapters implement it. */
export interface ChatRuntimeCleanup {
  readonly name?: string
  deleteOwnerData(ownerKey: string): Promise<void>
}

export interface ChatCleanupPorts {
  readonly deck?: ChatDeckCleanup
  readonly attachments?: ChatAttachmentCleanup
  readonly runtime?: ChatRuntimeCleanup
  readonly runtimes?: readonly ChatRuntimeCleanup[]
  reportFailure?(sessionId: string, target: 'attachments' | 'deck' | 'runtime', error: unknown, detail?: string): void
}

/** The model choice rules of the Browser settings. `SettingsService` implements it. */
export interface ChatModels {
  lastSelection(): ModelSelection | undefined
  resolveInitialSelection?(): ModelSelection | undefined
  selectable(value: ModelSelection | undefined): boolean
  rememberSelection(value: ModelSelection): void
}

const maxStopAttempts = 5

const translatableStoreCodes: Readonly<Record<string, ChatErrorCode>> = {
  SESSION_NOT_FOUND: 'SESSION_NOT_FOUND',
  SESSION_CORRUPT: 'CHAT_UNREADABLE',
  DRAFT_TOO_LARGE: 'DRAFT_TOO_LARGE',
  INVALID_REQUEST: 'INVALID_REQUEST',
  QUEUE_FULL: 'QUEUE_FULL',
  QUEUED_REQUEST_NOT_FOUND: 'QUEUED_REQUEST_NOT_FOUND',
}

function translateChatStoreError(error: unknown): never {
  if (error instanceof ChatError) throw error
  if (error instanceof Error && 'code' in error && typeof error.code === 'string') {
    const mapped = translatableStoreCodes[error.code]
    if (mapped) throw new ChatError(mapped)
  }
  throw error
}

function sortChatRecords(records: readonly ChatRecord[]): readonly ChatRecord[] {
  return [...records].toSorted((left, right) => {
    const leftPinned = left.pinnedAt ?? null
    const rightPinned = right.pinnedAt ?? null
    if (leftPinned !== null || rightPinned !== null) {
      if (leftPinned === null) return 1
      if (rightPinned === null) return -1
      const byPin = rightPinned.localeCompare(leftPinned)
      if (byPin !== 0) return byPin
    }
    const byUpdated = right.updatedAt.localeCompare(left.updatedAt)
    if (byUpdated !== 0) return byUpdated
    return left.sessionId.localeCompare(right.sessionId)
  })
}

/** Marks that other stores own. */
export interface ChatMarks {
  hasSlides(sessionId: string): boolean
  hasDraft(sessionId: string): boolean
}

/** Coordinates chat creation, model selection, listing, search, and Browser projection. */
export class ChatService implements WorkspaceChats, AttachmentChats, ResearchChats, DeckChats {
  constructor(
    private readonly store: ChatStore,
    private readonly runs: ChatRuns,
    private readonly registry: WorkspaceLookup,
    private readonly models: ChatModels,
    private readonly marks: ChatMarks,
    private readonly cleanup: ChatCleanupPorts = {},
    private readonly prepareRuntime?: (runtimeId?: string) => Promise<void>,
  ) {}

  private async prepareSelection(selection: ModelSelection | undefined): Promise<void> {
    if (!this.prepareRuntime || !selection) return
    if (selection.runtimeId !== 'claude-code' && selection.runtimeId !== 'codex') return
    await this.prepareRuntime(selection.runtimeId)
  }

  getInfo(id: string): Promise<ChatInfo | undefined> {
    return this.store.getInfo(id)
  }

  async activeRequestSessionId(workspaceId: string): Promise<string | undefined> {
    for (const chat of await this.store.list()) {
      if (chat.workspaceId !== workspaceId) continue
      if (this.runs.activeFor({ kind: 'chat', id: chat.sessionId })) return chat.sessionId
    }
    return undefined
  }

  async hasActiveRequest(workspaceId: string): Promise<boolean> {
    return (await this.activeRequestSessionId(workspaceId)) !== undefined
  }

  async moveToDefault(workspaceId: string): Promise<void> {
    await this.store.moveToDefault(workspaceId)
  }

  async moveToWorkspace(fromWorkspaceId: string, toWorkspaceId: string): Promise<void> {
    if (!this.store.moveToWorkspace) {
      await this.store.moveToDefault(fromWorkspaceId)
      return
    }
    const moved = await this.store.moveToWorkspace(fromWorkspaceId, toWorkspaceId)
    for (const sessionId of moved) this.runs.unbind?.(`chat:${sessionId}`)
  }

  async deleteWorkspaceChats(workspaceId: string): Promise<void> {
    const chats = (await this.store.list()).filter(chat => chat.workspaceId === workspaceId)
    for (const chat of chats) {
      try {
        await this.delete(chat.sessionId)
      } catch (error) {
        if (error instanceof ChatError && error.code === 'SESSION_NOT_FOUND') continue
        throw error
      }
    }
  }

  async history(id: string): Promise<readonly ChatHistoryMessage[]> {
    try {
      return (await this.store.read(id)).filter(message => message.role !== 'system').map(projectHistoryMessage)
    } catch (error) {
      translateChatStoreError(error)
    }
  }

  async activities(id: string): Promise<readonly StoredActivity[]> {
    try {
      if (!(await this.store.getInfo(id))) throw new ChatError('SESSION_NOT_FOUND')
      return this.runs.activities({ kind: 'chat', id })
    } catch (error) {
      translateChatStoreError(error)
    }
  }

  async requests(id: string): Promise<readonly StoredRequest[]> {
    try {
      if (!(await this.store.getInfo(id))) throw new ChatError('SESSION_NOT_FOUND')
      return this.runs.list({ kind: 'chat', id }).map(toChatRequest)
    } catch (error) {
      translateChatStoreError(error)
    }
  }

  async create(chosen?: ModelSelection): Promise<WebSession> {
    // FR-053: without an explicit choice, the saved default model wins, then the most recent choice.
    const resolved =
      chosen === undefined ? (this.models.resolveInitialSelection?.() ?? this.models.lastSelection()) : chosen
    await this.prepareSelection(resolved)
    if (resolved && !this.models.selectable(resolved)) throw new ChatError('MODEL_NOT_SELECTABLE')
    try {
      const created = await this.store.create(this.registry.selectedId(), resolved)
      if (chosen !== undefined) this.models.rememberSelection(chosen)
      return await this.chat(created.sessionId)
    } catch (error) {
      translateChatStoreError(error)
    }
  }

  async selectModel(id: string, chosen: ModelSelection): Promise<WebSession> {
    await this.prepareSelection(chosen)
    if (!this.models.selectable(chosen)) throw new ChatError('MODEL_NOT_SELECTABLE')
    try {
      await this.store.select(id, chosen)
      this.models.rememberSelection(chosen)
      return await this.chat(id)
    } catch (error) {
      translateChatStoreError(error)
    }
  }

  async list(): Promise<readonly WebSession[]> {
    try {
      return sortChatRecords(await this.store.chats()).map(chat => this.withActive(this.project(chat)))
    } catch (error) {
      translateChatStoreError(error)
    }
  }

  async search(body: ChatSearchQuery): Promise<ChatSearchResponse> {
    try {
      return await this.store.searchFts(body)
    } catch (error) {
      translateChatStoreError(error)
    }
  }

  async patch(sessionId: string, body: ChatPatchBody): Promise<WebSession> {
    const existing = await this.store.getInfo(sessionId)
    if (!existing) throw new ChatError('SESSION_NOT_FOUND')
    if (body.workspaceId !== undefined) {
      if (this.runs.activeFor({ kind: 'chat', id: sessionId })) throw new ChatError('SESSION_BUSY')
      try {
        const workspace = await this.registry.get(body.workspaceId)
        if (!workspace) throw new ChatError('WORKSPACE_NOT_FOUND')
      } catch (error) {
        if (error instanceof ChatError) throw error
        if (error instanceof Error && 'code' in error && error.code === 'WORKSPACE_NOT_FOUND')
          throw new ChatError('WORKSPACE_NOT_FOUND')
        throw error
      }
      if (this.runs.activeFor({ kind: 'chat', id: sessionId })) throw new ChatError('SESSION_BUSY')
    }
    try {
      await this.store.patch(sessionId, body)
      if (body.workspaceId !== undefined) this.runs.unbind?.(`chat:${sessionId}`)
      return await this.chat(sessionId)
    } catch (error) {
      translateChatStoreError(error)
    }
  }

  async listGrants(sessionId: string): Promise<readonly SessionGrantView[]> {
    try {
      if (!(await this.store.getInfo(sessionId))) throw new ChatError('SESSION_NOT_FOUND')
      if (!this.runs.listSessionGrants) throw new ChatError('SESSION_UNAVAILABLE')
      return this.runs.listSessionGrants(sessionId)
    } catch (error) {
      translateChatStoreError(error)
    }
  }

  async revokeGrant(sessionId: string, grantId: string): Promise<{ readonly deleted: true; readonly id: string }> {
    try {
      if (!(await this.store.getInfo(sessionId))) throw new ChatError('SESSION_NOT_FOUND')
      if (!this.runs.revokeSessionGrant) throw new ChatError('SESSION_UNAVAILABLE')
      if (!this.runs.revokeSessionGrant(sessionId, grantId)) throw new ChatError('SESSION_GRANT_NOT_FOUND')
      return { deleted: true, id: grantId }
    } catch (error) {
      translateChatStoreError(error)
    }
  }

  async delete(sessionId: string): Promise<ChatDeleteResult> {
    const existing = await this.store.getInfo(sessionId)
    if (!existing) throw new ChatError('SESSION_NOT_FOUND')
    const owner: RunOwner = { kind: 'chat', id: sessionId }
    const stopForDelete = async () => {
      if (this.runs.stopAndWaitIdle) {
        let attempts = 0
        while (attempts < maxStopAttempts && (attempts === 0 || this.runs.activeFor(owner))) {
          await this.runs.stopAndWaitIdle(owner)
          attempts += 1
        }
      }
      if (this.runs.activeFor(owner)) throw new ChatError('SESSION_BUSY')
    }
    await stopForDelete()
    const attachmentIds = (await this.cleanup.attachments?.prepareDeleteChat(sessionId)) ?? []
    try {
      if (this.runs.activeFor(owner)) await stopForDelete()
      await this.store.delete(sessionId)
    } catch (error) {
      this.cleanup.attachments?.restoreDeleteChat?.(sessionId)
      if (error instanceof ChatError) throw error
      translateChatStoreError(error)
    }
    await this.bestEffortCleanup(sessionId, 'attachments', () =>
      this.cleanup.attachments?.finishDeleteChat(sessionId, attachmentIds),
    )
    await this.bestEffortCleanup(sessionId, 'deck', () => this.cleanup.deck?.deleteChat(sessionId))
    const runtimes = this.cleanup.runtimes ?? (this.cleanup.runtime ? [this.cleanup.runtime] : [])
    for (const runtime of runtimes)
      await this.bestEffortCleanup(
        sessionId,
        'runtime',
        () => runtime.deleteOwnerData(`chat:${sessionId}`),
        runtime.name,
      )
    return { deleted: true, sessionId }
  }

  private async bestEffortCleanup(
    sessionId: string,
    target: 'attachments' | 'deck' | 'runtime',
    operation: () => Promise<void> | void,
    detail?: string,
  ): Promise<void> {
    try {
      await operation()
    } catch (error) {
      try {
        this.cleanup.reportFailure?.(sessionId, target, error, detail)
      } catch {
        /* The chat deletion already committed; a reporting failure must not replace its result. */
      }
    }
  }

  /** Browser projection of a chat. A chat with no user message yet is shown as a new chat. */
  private project(chat: ChatRecord): WebSession {
    return {
      sessionId: chat.sessionId,
      createdAt: chat.createdAt,
      updatedAt: chat.updatedAt,
      messageCount: chat.messageCount,
      workspaceId: chat.workspaceId,
      readable: chat.readable,
      title: chat.title || 'New chat',
      ...(chat.titleSource ? { titleSource: chat.titleSource } : {}),
      pinnedAt: chat.pinnedAt ?? null,
      archivedAt: chat.archivedAt ?? null,
      permissionMode: chat.permissionMode ?? 'ask',
      hasSlides: chat.readable && this.marks.hasSlides(chat.sessionId),
      selectable: this.models.selectable(chat.selection),
      ...(chat.selection ? { selection: chat.selection } : {}),
      ...(chat.removedSelection ? { removedSelection: chat.removedSelection } : {}),
      hasDraft: this.marks.hasDraft(chat.sessionId),
    }
  }

  private withActive(session: WebSession): WebSession {
    const owner: RunOwner = { kind: 'chat', id: session.sessionId }
    const activeRequestId = this.runs.activeFor(owner)
    const activeRequestStatus = activeRequestId ? this.runs.activeStatus?.(owner) : undefined
    return {
      ...session,
      ...(activeRequestId ? { activeRequestId } : {}),
      ...(activeRequestStatus ? { activeRequestStatus } : {}),
      queuedCount: this.runs.queuedCount?.(owner) ?? 0,
    }
  }

  private async chat(id: string): Promise<WebSession> {
    const found = (await this.store.chats()).find(item => item.sessionId === id)
    if (!found) throw new ChatError('SESSION_NOT_FOUND')
    return this.withActive(this.project(found))
  }
}

function projectHistoryMessage(message: ChatHistoryMessage) {
  return {
    role: message.role,
    content: message.content,
    ...(message.role === 'user' && message.attachments
      ? {
          attachments: message.attachments.map(item => ({
            attachmentId: item.attachmentId,
            name: item.name,
            state: item.state,
            byteSize: item.byteSize,
            ...(item.detectedType ? { detectedType: item.detectedType } : {}),
            ...(item.rejectionCode ? { rejectionCode: item.rejectionCode } : {}),
            ...(item.preparation ? { preparation: item.preparation } : {}),
            ...(item.source
              ? {
                  source: {
                    sourceId: item.source.sourceId,
                    version: item.source.version,
                    kind: item.source.kind,
                    label: item.source.label,
                  },
                }
              : {}),
          })),
        }
      : {}),
    ...(message.role === 'assistant' && message.interrupted ? { interrupted: true } : {}),
    ...(message.role === 'user' && message.markedRegions?.length ? { markedRegions: message.markedRegions } : {}),
    ...(message.role === 'tool'
      ? { toolCallId: message.toolCallId, name: message.name, isError: message.isError === true }
      : {}),
  }
}

export interface ChatHistoryMessage {
  readonly role: 'system' | 'user' | 'assistant' | 'tool'
  readonly content: string
  readonly interrupted?: boolean
  readonly toolCallId?: string
  readonly name?: string
  readonly isError?: boolean
  readonly attachments?: readonly AttachmentView[]
  readonly markedRegions?: readonly MarkedSlideRegion[]
}

/** Replaces the run owner of a stored request with the chat that owns it. */
export function toChatRequest<T extends { readonly owner: RunOwner }>(
  value: T,
): Omit<T, 'owner'> & { readonly sessionId: string } {
  const { owner, ...fields } = value
  return { ...fields, sessionId: owner.id }
}
