import type { AttachmentChats } from '../attachments/index.ts'
import type { DeckChats } from '../deck/index.ts'
import type { RunOwner } from '../../runs/ports.ts'
import type {
  AttachmentView,
  MarkedSlideRegion,
  ModelSelection,
  StoredActivity,
  StoredRequest,
  WebSession,
} from '@deckagent/host-contracts'
import type { WorkspaceChats, WorkspaceLookup } from '../workspaces/index.ts'
import type { ResearchChats } from '../research/index.ts'
import { ChatError } from './chats.errors.ts'

export interface ChatInfo {
  readonly workspaceId: string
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
  readonly title: string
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
  moveToDefault(workspaceId: string): Promise<void>
}

/** One stored request of a chat, with the run owner that the run store keeps. */
export type ChatRunRecord = Omit<StoredRequest, 'sessionId'> & { readonly owner: RunOwner }

/** The runs of a chat as the run store reads them. */
export interface ChatRuns {
  activeFor(owner: RunOwner): string | undefined
  activities(owner: RunOwner): readonly StoredActivity[]
  list(owner: RunOwner): readonly ChatRunRecord[]
}

/** The model choice rules of the Browser settings. `SettingsService` implements it. */
export interface ChatModels {
  lastSelection(): ModelSelection | undefined
  selectable(value: ModelSelection | undefined): boolean
  rememberSelection(value: ModelSelection): void
}

function translateChatStoreError(error: unknown): never {
  if (error instanceof ChatError) throw error
  if (error instanceof Error && 'code' in error && typeof error.code === 'string') {
    if (error.code === 'SESSION_NOT_FOUND') throw new ChatError('SESSION_NOT_FOUND')
    if (error.code === 'SESSION_CORRUPT') throw new ChatError('CHAT_UNREADABLE')
    if (error.code === 'DRAFT_TOO_LARGE') throw new ChatError('DRAFT_TOO_LARGE')
  }
  throw error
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
  ) {}

  getInfo(id: string): Promise<ChatInfo | undefined> {
    return this.store.getInfo(id)
  }

  async hasActiveRequest(workspaceId: string): Promise<boolean> {
    return (await this.store.list())
      .filter(chat => chat.workspaceId === workspaceId)
      .some(chat => this.runs.activeFor({ kind: 'chat', id: chat.sessionId }))
  }

  moveToDefault(workspaceId: string): Promise<void> {
    return this.store.moveToDefault(workspaceId)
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
    // FR-053: without an explicit choice, the most recent model choice in any chat when still selectable.
    const resolved = chosen === undefined ? this.models.lastSelection() : chosen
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
      return (await this.store.chats()).map(chat => this.withActive(this.project(chat)))
    } catch (error) {
      translateChatStoreError(error)
    }
  }

  async search(words: string): Promise<readonly WebSession[]> {
    try {
      const chats = await this.store.chats()
      const found = new Set(
        await this.store.search(
          words,
          chats.map(item => item.sessionId),
        ),
      )
      return chats.filter(item => found.has(item.sessionId)).map(chat => this.withActive(this.project(chat)))
    } catch (error) {
      translateChatStoreError(error)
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
      hasSlides: chat.readable && this.marks.hasSlides(chat.sessionId),
      selectable: this.models.selectable(chat.selection),
      ...(chat.selection ? { selection: chat.selection } : {}),
      ...(chat.removedSelection ? { removedSelection: chat.removedSelection } : {}),
      hasDraft: this.marks.hasDraft(chat.sessionId),
    }
  }

  private withActive(session: WebSession): WebSession {
    const activeRequestId = this.runs.activeFor({ kind: 'chat', id: session.sessionId })
    return { ...session, ...(activeRequestId ? { activeRequestId } : {}) }
  }

  private async chat(id: string): Promise<WebSession> {
    const found = (await this.store.chats()).find(item => item.sessionId === id)
    if (!found) throw new ChatError('SESSION_NOT_FOUND')
    return this.project(found)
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
