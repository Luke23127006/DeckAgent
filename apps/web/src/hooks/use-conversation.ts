import type {
  ApprovalDecisionBody,
  AttachmentView,
  ChangeNotice,
  ChatDraft,
  ComposerMode,
  ConfirmationTarget,
  ContextRef,
  DeckRequest,
  DeckSnapshot,
  HistoryMessage,
  MarkedSlideRegion,
  McpServerListResponse,
  ModelSelection,
  OutlineProposal,
  OutlineSnapshot,
  PermissionMode,
  QueueListResponse,
  QueuedRequestView,
  RequestSnapshot,
  RuntimeStatusView,
  RunUsageView,
  StoredActivity,
  StoredRequest,
  WebPreferences,
  WebSession,
  WebSettings,
  WorkspaceList,
} from '@deckagent/host-contracts'
import type { QueryClient } from '@tanstack/react-query'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, useSyncExternalStore } from 'react'
import {
  chatsKeys,
  compactChat,
  createChat,
  listActivities,
  listChats,
  listRequests,
  patchChat,
  readHistory,
  selectModel,
} from '../api/chats.ts'
import { ApiClientError } from '../api/client.ts'
import { confirmOutline, readOutlines } from '../api/deck.ts'
import * as drafts from '../api/drafts.ts'
import { mcpKeys } from '../api/mcp.ts'
import { preferencesKeys } from '../api/preferences.ts'
import { getSettings, providersKeys } from '../api/providers.ts'
import {
  continueRequest,
  decideApproval,
  enqueueRequest,
  isActive,
  maxQueuedRequests,
  readRequest,
  requestsKeys,
  sendRequest,
  stopRequest,
} from '../api/requests.ts'
import { getWorkspaces, workspacesKeys } from '../api/workspaces.ts'
import { conversationText, failureFeedback, runtimesText } from '../text.ts'
import { useChatNotices } from './use-chat-notices.ts'
import { useChats } from './use-chats.ts'
import { ParallelUploadQueue, useParallelUploads } from './use-parallel-uploads.ts'
import type { LocalUpload } from './use-parallel-uploads.ts'
import { usePreferences } from './use-preferences.ts'
import { useRequestStream } from './use-request-stream.ts'
import { useSettings } from './use-settings.ts'
import type {
  ProviderRetryState,
  RequestStreamProgress,
  RequestStreamTarget,
  StreamConnectionState,
  StreamConnectionStatus,
  ToolLoopWarning,
} from './use-request-stream.ts'

/** The longest request text in code points. */
export const requestLimit = 16000

/** The ratio of the composer or context window at which the soft budget warning shows. */
export const contextBudgetWarnRatio = 0.75

/** The number of Unicode code points at which a paste becomes an attachment. */
export const longPasteAutoAttachChars = 8000

export interface ComposerSnapshot {
  readonly text: string
  readonly markedRegions: readonly MarkedSlideRegion[]
  readonly contextRefs: readonly ContextRef[]
  readonly publicResearch: boolean
  readonly mode: ComposerMode
  readonly mcpServerIds: readonly string[] | undefined
}

/** The deck screens of the open chat: the Brief workflow and the published deck. The conversation calls this port. */
export interface ConversationDeck {
  readonly briefVersion: number | undefined
  readonly preparingDeck: boolean
  readonly deck: DeckSnapshot | undefined
  openChat(sessionId: string): void
  openWorkflow(sessionId: string): Promise<void>
  refreshWorkflow(sessionId: string): Promise<void>
  requestRevision(): void
  /** The deck part of a request, or `undefined` for a chat request. `proposal` is the current Outline. */
  command(skip: boolean, proposal: OutlineProposal | undefined): DeckRequest | undefined
  /** Whether the user selected interview answers that the next request sends. */
  hasAnswers(): boolean
  /** Forgets the selected answers after a request took them. */
  clearAnswers(): void
}

export interface ConversationStatus {
  readonly text: string
  readonly kind?: 'error' | 'sending'
  readonly title?: string
}

export type AttachmentOmission = string | { readonly code: string; readonly entry?: string }

export interface AttachmentPreview {
  readonly name: string
  readonly text?: string
  readonly imageUrl?: string
  readonly omitted?: readonly AttachmentOmission[]
}

export interface ConversationOptions {
  readonly initialSessionId?: string
  /** Opens the settings; `research` opens them at the key of public sources, `add` at a new provider. */
  readonly openSettings: (sessionId?: string, section?: 'research' | 'add') => void
  readonly missingChat: () => void
  /** Moves the URL to a chat that this screen created for the first persistent action. */
  readonly navigateToChat?: (sessionId: string) => void
}

function emptySettings(): WebSettings {
  return {
    providers: [],
    providersVersion: 0,
    preferencesVersion: 0,
    persistentKeys: false,
    builtIns: [],
    runtime: { available: false },
  }
}

function errorCode(error: unknown): string {
  if (error instanceof ApiClientError) return error.code
  return error instanceof Error ? error.message : ''
}

function cliRuntimeForSelection(
  settings: WebSettings,
  selection: ModelSelection | undefined,
): RuntimeStatusView | undefined {
  const runtimeId = selection?.runtimeId
  if (runtimeId !== 'claude-code' && runtimeId !== 'codex') return undefined
  const runtime = settings.runtimes?.find(item => item.id === runtimeId)
  if (!runtime || runtime.kind !== 'cli-subscription') {
    return {
      id: runtimeId,
      label: runtimeId === 'claude-code' ? 'Claude Code (Subscription)' : 'Codex CLI (Subscription)',
      kind: 'cli-subscription',
      available: false,
      authStatus: 'unknown',
    }
  }
  return runtime
}

/** Why a CLI subscription selection cannot run now, or `undefined` when the runtime is ready. */
function cliSelectionBlocked(runtime: RuntimeStatusView): string | undefined {
  if (!runtime.available) return runtimesText.unavailableBlock(runtime.label, runtime.detail?.fixHint)
  if (runtime.authStatus === 'missing')
    return runtimesText.authMissingBlock(runtime.label, runtime.authHint ?? runtime.detail?.fixHint)
  return undefined
}

/** Whether a CLI subscription runtime can run a request now. */
function readyCliRuntimes(settings: WebSettings): readonly RuntimeStatusView[] {
  return (settings.runtimes ?? []).filter(
    runtime =>
      runtime.kind === 'cli-subscription' &&
      runtime.available &&
      runtime.authStatus !== 'missing' &&
      (runtime.models?.length ?? 0) > 0,
  )
}

function normalizedRuntimeId(runtimeId: string | undefined): string | undefined {
  return runtimeId === 'opencode' ? undefined : runtimeId
}

/** Whether the settings offer `selection` as a model that can be used now. */
function modelSelectable(settings: WebSettings, selection: ModelSelection): boolean {
  const runtimeId = normalizedRuntimeId(selection.runtimeId)
  if (runtimeId === 'claude-code' || runtimeId === 'codex') {
    const runtime = settings.runtimes?.find(item => item.id === runtimeId && item.kind === 'cli-subscription')
    return (
      runtime !== undefined &&
      runtime.available &&
      runtime.authStatus !== 'missing' &&
      (runtime.models ?? []).some(model => model.id === selection.model)
    )
  }
  if (runtimeId !== undefined) return false
  const provider = settings.providers.find(item => item.id === selection.provider)
  return !!provider && provider.models.includes(selection.model) && !(provider.hasKey && !provider.keyAvailable)
}

/** Why Send is not offered for the open chat (FR-046, UC-003 A17); `undefined` when it is. The draft is always kept. */
export function sendBlocked(
  chat: WebSession | undefined,
  settings: WebSettings,
  selection?: ModelSelection,
): string | undefined {
  const effectiveSelection = selection ?? chat?.removedSelection ?? chat?.selection
  const cliRuntime = cliRuntimeForSelection(settings, effectiveSelection)
  if (cliRuntime) return cliSelectionBlocked(cliRuntime)

  const byokRuntime =
    cliRuntime === undefined && effectiveSelection?.runtimeId !== undefined
      ? settings.runtimes?.find(runtime => runtime.id === effectiveSelection.runtimeId && runtime.kind === 'byok')
      : undefined
  if (byokRuntime) {
    if (!byokRuntime.available) {
      const feedback = failureFeedback(byokRuntime.reason)
      return `${feedback.label}. ${feedback.detail}`
    }
  } else if (!settings.runtime.available) {
    const feedback = failureFeedback(settings.runtime.reason)
    return `${feedback.label}. ${feedback.detail}`
  }

  const hasReadyCliRuntime = readyCliRuntimes(settings).length > 0

  if (chat) {
    if (chat.selectable) return undefined
    const removed = chat.removedSelection ?? chat.selection
    if (!settings.providers.length)
      return hasReadyCliRuntime && !removed ? conversationText.noModel : conversationText.noProviders
    if (!settings.providers.some(provider => provider.models.length))
      return hasReadyCliRuntime && !removed ? conversationText.noModel : conversationText.noModels

    if (removed) return conversationText.removedModel(removed.model)

    return conversationText.noModel
  }

  if (!settings.providers.length)
    return hasReadyCliRuntime && !selection ? conversationText.noModel : conversationText.noProviders
  if (!settings.providers.some(provider => provider.models.length))
    return hasReadyCliRuntime && !selection ? conversationText.noModel : conversationText.noModels
  const usable = (provider: WebSettings['providers'][number]) =>
    provider.models.length > 0 && !(provider.hasKey && !provider.keyAvailable)

  if (!selection) return conversationText.noModel

  const provider = settings.providers.find(item => item.id === selection.provider)
  if (!provider || !usable(provider) || !provider.models.includes(selection.model)) return conversationText.noModel
  return undefined
}

/**
 * The open chat and its work: history, requests, activities, the draft and the Outline snapshot. The Host owns each
 * value; this object keeps the last read and the live state of the stream, and guards each read with a generation, so
 * that a late reply of another chat never changes the open chat.
 */
export class Conversation<D extends ConversationDeck = ConversationDeck> {
  version = 0
  input: HTMLTextAreaElement | null = null
  currentId: string | undefined
  private chatEntry: WebSession | undefined
  private draftWorkspaceId: string | undefined
  private unsentText = ''
  private draftModelSelection: ModelSelection | undefined
  private unsentModelChosen = false
  private draftResearch = false
  private unsentMode: ComposerMode = 'chat'
  private unsentMcpServerIds: readonly string[] | undefined
  private unsentMarked: readonly MarkedSlideRegion[] = []
  private unsentContextRefs: readonly ContextRef[] = []
  private readonly localMarked = new Map<string, readonly MarkedSlideRegion[]>()
  private readonly localContextRefs = new Map<string, readonly ContextRef[]>()
  private readonly localModes = new Map<string, ComposerMode>()
  private readonly localMcpServerIds = new Map<string, readonly string[]>()
  private readonly localPermissionModes = new Map<string, PermissionMode>()
  private optimisticSubmit: { id: string | undefined; snapshot: ComposerSnapshot } | undefined
  private freshSessionId: string | undefined
  private pendingDeckCommand: DeckRequest | undefined
  private hasPendingDeckCommand = false
  activeRequestId: string | undefined
  private readonly endedRequests = new Set<string>()
  history: readonly HistoryMessage[] = []
  requests: readonly StoredRequest[] = []
  activities: readonly StoredActivity[] = []
  readonly live = new Map<string, RequestSnapshot>()
  readonly thinkingText = new Map<string, string>()
  readonly thinkingActive = new Map<string, boolean>()
  readonly toolLoopWarnings = new Map<string, ToolLoopWarning>()
  readonly disconnected = new Set<string>()
  readonly summarized = new Set<string>()
  readonly compacting = new Set<string>()
  private readonly usages = new Map<string, RunUsageView>()
  private readonly streamReconnects = new Map<string, () => void>()
  streamStatus: StreamConnectionStatus = 'idle'
  streamAttempt = 0
  streamMaxAttempts = 5
  providerRetry: ProviderRetryState | undefined
  outlines: OutlineSnapshot | undefined
  historyPresent = false
  chatTitle: string = conversationText.newChat
  opening: number | undefined
  creating = false
  private creationWork: Promise<WebSession | undefined> | undefined
  generation = 0
  reconnecting = false
  readonly sending = new Set<string>()
  readonly selecting = new Set<string>()
  readonly stopping = new Set<string>()
  status: ConversationStatus | undefined
  preview: AttachmentPreview | undefined
  private readonly research = new Map<string, boolean>()
  private readonly confirmationTargets = new Map<string, ConfirmationTarget>()
  private readonly listeners = new Set<() => void>()
  private disposed = false
  private polling = false
  // The draft mirror: what this page last read or typed for each chat. It is not a second store (FR-038).
  private readonly drafts = new Map<string, string>()
  private readonly draftStates = new Map<string, ChatDraft>()
  private readonly serverDraftIds = new Set<string>()
  private readonly draftWork = new Map<string, Promise<void>>()
  private readonly pendingDrafts = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly pendingNotices = new Map<string, number>()
  private readonly noticeVersions = new Map<string, number>()
  private readonly syncingNotices = new Set<string>()
  private readonly attachmentBusy = new Set<string>()

  readonly deck: D
  readonly uploads: ParallelUploadQueue

  constructor(
    private readonly cache: QueryClient,
    createDeck: (owner: Conversation<D>) => D,
    private readonly options: ConversationOptions,
    uploads: ParallelUploadQueue = new ParallelUploadQueue(),
  ) {
    this.deck = createDeck(this)
    this.uploads = uploads
    this.uploads.setListener(() => this.changed())
  }

  /** The composer gives its text field. */
  attachInput(node: HTMLTextAreaElement): void {
    this.input = node
  }

  detachInput(node: HTMLTextAreaElement): void {
    if (this.input === node) this.input = null
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  readonly getVersion = (): number => this.version

  changed(): void {
    if (this.disposed) return
    this.version++
    for (const listener of this.listeners) listener()
  }

  get settings(): WebSettings {
    return this.cache.getQueryData<WebSettings>(providersKeys.settings) ?? emptySettings()
  }

  get chats(): readonly WebSession[] {
    return this.cache.getQueryData<readonly WebSession[]>(chatsKeys.list) ?? []
  }

  get workspaces(): WorkspaceList | undefined {
    return this.cache.getQueryData<WorkspaceList>(workspacesKeys.all)
  }

  private defaultModelSelection(): ModelSelection | undefined {
    const preferred = this.cache.getQueryData<WebPreferences>(preferencesKeys.all)?.defaultModel
    if (!preferred) return undefined
    return modelSelectable(this.settings, preferred) ? preferred : undefined
  }

  /** Applies the saved default model to an unsent page when the user has not chosen another model there. */
  hydrateDefaultModel(): void {
    if (!this.isUnsent() || this.unsentModelChosen || this.draftModelSelection !== undefined) return
    const preferred = this.defaultModelSelection()
    if (!preferred) return
    this.draftModelSelection = preferred
    this.changed()
  }

  /** The open chat as the chat list shows it, with the request that is active now. */
  get current(): WebSession | undefined {
    if (!this.currentId) return undefined
    const listed = this.chats.find(chat => chat.sessionId === this.currentId) ?? this.chatEntry
    if (!listed) return undefined
    const { activeRequestId: _listed, ...rest } = listed
    return this.activeRequestId ? { ...rest, activeRequestId: this.activeRequestId } : rest
  }

  /** True while the screen shows the unsent page of a workspace and has no chat on the Host yet. */
  isUnsent(): boolean {
    return this.currentId === undefined && this.draftWorkspaceId !== undefined
  }

  get workspaceId(): string | undefined {
    if (this.currentId)
      return this.current?.workspaceId ?? this.chatEntry?.workspaceId ?? this.workspaces?.selectedId ?? 'default'
    return this.draftWorkspaceId
  }

  /** The model that the composer shows: the saved choice of the chat, or the local choice of an unsent page. */
  get selectedModel(): ModelSelection | undefined {
    if (this.isUnsent()) return this.draftModelSelection
    const current = this.current
    return current?.selectable ? current.selection : undefined
  }

  get text(): string {
    if (this.optimisticActive()) return ''
    if (this.input) return this.input.value
    return this.isUnsent() ? this.unsentText : ''
  }

  private optimisticActive(): boolean {
    return this.optimisticSubmit !== undefined && this.optimisticSubmit.id === this.currentId
  }

  private beginOptimistic(id: string | undefined, snapshot: ComposerSnapshot): void {
    this.optimisticSubmit = { id, snapshot }
    if (this.input) this.input.value = ''
    this.changed()
  }

  private restoreOptimistic(snapshot: ComposerSnapshot, id: string | undefined): void {
    if (this.optimisticSubmit?.snapshot === snapshot) this.optimisticSubmit = undefined
    if (id === undefined) {
      if (this.input) this.input.value = snapshot.text
      if (this.isUnsent()) this.unsentText = snapshot.text
      this.unsentMarked = snapshot.markedRegions
      this.unsentContextRefs = snapshot.contextRefs
      this.draftResearch = snapshot.publicResearch
      this.unsentMode = snapshot.mode
      this.unsentMcpServerIds = snapshot.mcpServerIds
    } else {
      if (this.input) this.input.value = snapshot.text
      this.drafts.set(id, snapshot.text)
      this.localMarked.set(id, snapshot.markedRegions)
      this.localContextRefs.set(id, snapshot.contextRefs)
      this.research.set(id, snapshot.publicResearch)
      this.localModes.set(id, snapshot.mode)
      if (snapshot.mcpServerIds === undefined) this.localMcpServerIds.delete(id)
      else this.localMcpServerIds.set(id, snapshot.mcpServerIds)
    }
    this.changed()
  }

  private captureSnapshot(text: string): ComposerSnapshot {
    return {
      text,
      markedRegions: [...this.markedRegions()],
      contextRefs: [...this.contextRefs()],
      publicResearch: this.researchEnabled(),
      mode: this.mode,
      mcpServerIds: this.mcpServerIds,
    }
  }

  /** The latest usage of the open chat, preferring the active request and then the newest saved request. */
  get usage(): RunUsageView | undefined {
    const active = this.activeRequestId
      ? (this.usages.get(this.activeRequestId) ?? this.live.get(this.activeRequestId)?.usage)
      : undefined
    if (active) return active

    const ordered = [...this.requests].toSorted((a, b) => a.historyStart - b.historyStart)
    for (let index = ordered.length - 1; index >= 0; index--) {
      const request = ordered[index]
      if (!request) continue
      const usage = this.usages.get(request.requestId) ?? request.usage
      if (usage) return usage
    }

    const live = [...this.live.values()]
    for (let index = live.length - 1; index >= 0; index--) {
      const usage = live[index]?.usage
      if (usage) return usage
    }
    return undefined
  }

  isCompacting(): boolean {
    return !!this.currentId && this.compacting.has(this.currentId)
  }

  setStreamConnection(state: StreamConnectionState): void {
    if (
      this.streamStatus === state.status &&
      this.streamAttempt === state.attempt &&
      this.streamMaxAttempts === state.maxAttempts
    )
      return
    this.streamStatus = state.status
    this.streamAttempt = state.attempt
    this.streamMaxAttempts = state.maxAttempts
    this.changed()
  }

  setProviderRetry(state: ProviderRetryState | undefined): void {
    const current = this.providerRetry
    const same =
      current === state ||
      (current !== undefined &&
        state !== undefined &&
        current.attempt === state.attempt &&
        current.maxRetries === state.maxRetries &&
        current.delayMs === state.delayMs)
    if (same) return
    this.providerRetry = state
    this.changed()
  }

  setStreamReconnect(requestId: string, generation: number, reconnect: (() => void) | undefined): void {
    const key = `${requestId}/${generation}`
    if (reconnect) this.streamReconnects.set(key, reconnect)
    else this.streamReconnects.delete(key)
  }

  /** Restarts the stream of the active request now. */
  reconnectStream(): void {
    const target = this.streamTarget()
    if (!target) return
    this.streamReconnects.get(`${target.requestId}/${target.generation}`)?.()
  }

  recordUsage(requestId: string, usage: RunUsageView): void {
    this.usages.set(requestId, usage)
    if (this.currentId && this.live.has(requestId)) {
      const snapshot = this.live.get(requestId)
      if (snapshot) this.live.set(requestId, { ...snapshot, usage })
    }
    this.changed()
  }

  private setText(value: string): void {
    if (this.input && this.input.value !== value) this.input.value = value
    if (this.isUnsent()) this.unsentText = value
  }

  setStatus(status: ConversationStatus | undefined): void {
    this.status = status
    this.changed()
  }

  run(work: Promise<void>): void {
    work.catch((error: unknown) => {
      if (this.disposed) return
      const feedback = failureFeedback(errorCode(error))
      this.setStatus({
        text: `${feedback.label}. ${feedback.detail}`,
        kind: 'error',
        ...(feedback.code ? { title: conversationText.errorCode(feedback.code) } : {}),
      })
    })
  }

  /** Only an open or a send in progress blocks switching. A running request keeps going in the Host (UC-003 A13). */
  switchingBlocked(): boolean {
    return this.opening !== undefined || (!!this.currentId && this.sending.has(this.currentId))
  }

  get locked(): boolean {
    return this.switchingBlocked() || this.creating
  }

  get busy(): boolean {
    return this.opening !== undefined || this.creating
  }

  /** The chats with draft text that this tab has not saved yet. The chat list keeps them listed. */
  draftIds(): readonly string[] {
    return this.chats.filter(chat => this.hasDraftText(chat.sessionId)).map(chat => chat.sessionId)
  }

  draft(): ChatDraft | undefined {
    return this.currentId ? this.draftStates.get(this.currentId) : undefined
  }

  /** The marked regions of the open chat or of the unsent page. */
  markedRegions(): readonly MarkedSlideRegion[] {
    if (this.optimisticActive()) return []
    if (this.isUnsent()) return this.unsentMarked
    if (!this.currentId) return []
    return this.localMarked.get(this.currentId) ?? this.draftStates.get(this.currentId)?.markedRegions ?? []
  }

  /** The @mention context references of the open chat or of the unsent page. */
  contextRefs(): readonly ContextRef[] {
    if (this.optimisticActive()) return []
    return this.underlyingContextRefs()
  }

  private underlyingContextRefs(): readonly ContextRef[] {
    if (this.isUnsent()) return this.unsentContextRefs
    if (!this.currentId) return []
    return this.localContextRefs.get(this.currentId) ?? this.draftStates.get(this.currentId)?.contextRefs ?? []
  }

  private sameContextRefs(left: readonly ContextRef[], right: readonly ContextRef[]): boolean {
    if (left.length !== right.length) return false
    return left.every((item, index) => {
      const other = right[index]
      if (!other || item.kind !== other.kind) return false
      if (item.kind === 'workspace-file' && other.kind === 'workspace-file')
        return item.path === other.path && item.label === other.label
      if (item.kind === 'workspace-folder' && other.kind === 'workspace-folder')
        return item.path === other.path && item.label === other.label
      if (item.kind === 'attachment' && other.kind === 'attachment')
        return item.attachmentId === other.attachmentId && item.label === other.label
      if (item.kind === 'slide' && other.kind === 'slide')
        return item.slideId === other.slideId && item.label === other.label
      if (item.kind === 'url' && other.kind === 'url') return item.url === other.url && item.label === other.label
      return false
    })
  }

  private setContextRefs(next: readonly ContextRef[]): void {
    if (this.isUnsent()) {
      this.unsentContextRefs = next
      this.changed()
      return
    }
    const id = this.currentId
    if (!id) return
    this.localContextRefs.set(id, next)
    const text = this.input ? this.input.value : (this.drafts.get(id) ?? this.draftStates.get(id)?.text ?? '')
    this.saveDraft(text)
    this.changed()
  }

  addContextRef(reference: ContextRef): void {
    const current = this.underlyingContextRefs()
    const exists = current.some(item => {
      if (item.kind !== reference.kind) return false
      if (item.kind === 'workspace-file' && reference.kind === 'workspace-file') return item.path === reference.path
      if (item.kind === 'workspace-folder' && reference.kind === 'workspace-folder') return item.path === reference.path
      if (item.kind === 'attachment' && reference.kind === 'attachment')
        return item.attachmentId === reference.attachmentId
      if (item.kind === 'slide' && reference.kind === 'slide') return item.slideId === reference.slideId
      if (item.kind === 'url' && reference.kind === 'url') return item.url === reference.url
      return false
    })
    if (exists) return
    this.setContextRefs([...current, reference])
  }

  /** Adds one HTTPS URL as a context reference of the open chat or the unsent page. */
  addUrlRef(value: string, label?: string): void {
    const url = value.trim()
    if (!url) return
    try {
      const parsed = new URL(url)
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return
    } catch {
      return
    }
    this.addContextRef({ kind: 'url', url, ...(label ? { label } : {}) })
  }

  removeContextRef(reference: ContextRef): void {
    const current = this.underlyingContextRefs()
    const next = current.filter(item => {
      if (item.kind !== reference.kind) return true
      if (item.kind === 'workspace-file' && reference.kind === 'workspace-file') return item.path !== reference.path
      if (item.kind === 'workspace-folder' && reference.kind === 'workspace-folder') return item.path !== reference.path
      if (item.kind === 'attachment' && reference.kind === 'attachment')
        return item.attachmentId !== reference.attachmentId
      if (item.kind === 'slide' && reference.kind === 'slide') return item.slideId !== reference.slideId
      if (item.kind === 'url' && reference.kind === 'url') return item.url !== reference.url
      return true
    })
    if (next.length !== current.length) this.setContextRefs(next)
  }

  private clearContextRefs(id: string, expected: readonly ContextRef[]): void {
    const current = this.localContextRefs.get(id) ?? this.draftStates.get(id)?.contextRefs ?? []
    if (!this.sameContextRefs(current, expected)) return
    this.localContextRefs.set(id, [])
    const draft = this.draftStates.get(id)
    if (draft?.contextRefs?.length) {
      const { contextRefs: _refs, ...rest } = draft
      this.draftStates.set(id, rest)
    }
  }

  private sameMarkedRegions(left: readonly MarkedSlideRegion[], right: readonly MarkedSlideRegion[]): boolean {
    if (left.length !== right.length) return false
    return left.every((item, index) => {
      const other = right[index]
      return (
        other !== undefined &&
        item.slideId === other.slideId &&
        item.nodeId === other.nodeId &&
        item.subPath === other.subPath &&
        item.label === other.label
      )
    })
  }

  private setMarkedRegions(next: readonly MarkedSlideRegion[]): void {
    if (this.isUnsent()) {
      this.unsentMarked = next
      this.changed()
      return
    }
    const id = this.currentId
    if (!id) return
    this.localMarked.set(id, next)
    const text = this.input ? this.input.value : (this.drafts.get(id) ?? this.draftStates.get(id)?.text ?? '')
    this.saveDraft(text)
    this.changed()
  }

  toggleMarkedRegion(region: MarkedSlideRegion): void {
    const current = this.markedRegions()
    const exists = current.some(
      item => item.slideId === region.slideId && item.nodeId === region.nodeId && item.subPath === region.subPath,
    )
    this.setMarkedRegions(
      exists
        ? current.filter(
            item =>
              !(item.slideId === region.slideId && item.nodeId === region.nodeId && item.subPath === region.subPath),
          )
        : [...current, region],
    )
  }

  removeMarkedRegion(region: MarkedSlideRegion): void {
    const current = this.markedRegions()
    const next = current.filter(
      item => !(item.slideId === region.slideId && item.nodeId === region.nodeId && item.subPath === region.subPath),
    )
    if (next.length !== current.length) this.setMarkedRegions(next)
  }

  private clearMarkedRegions(id: string, expected: readonly MarkedSlideRegion[]): void {
    const current = this.localMarked.get(id) ?? this.draftStates.get(id)?.markedRegions ?? []
    if (!this.sameMarkedRegions(current, expected)) return
    this.localMarked.set(id, [])
    const draft = this.draftStates.get(id)
    if (draft?.markedRegions?.length) {
      const { markedRegions: _marked, ...rest } = draft
      this.draftStates.set(id, rest)
    }
  }

  attachmentsBusy(): boolean {
    if (this.currentId) return this.attachmentBusy.has(this.currentId) || this.uploads.hasBusy(this.currentId)
    return this.isUnsent() && this.creating
  }

  localUploads(): readonly LocalUpload[] {
    if (!this.currentId) return []
    return this.uploads.listFor(this.currentId)
  }

  uploadThumbnails(): ReadonlyMap<string, string> {
    return this.uploads.thumbnails()
  }

  retryUpload(id: string): void {
    this.uploads.retry(id)
  }

  removeUpload(id: string): void {
    this.uploads.remove(id)
  }

  private underlyingResearchEnabled(): boolean {
    if (this.currentId) return this.research.get(this.currentId) === true
    return this.isUnsent() && this.draftResearch
  }

  researchEnabled(): boolean {
    if (this.optimisticActive()) return false
    return this.underlyingResearchEnabled()
  }

  setResearch(enabled: boolean): void {
    if (this.currentId) {
      this.research.set(this.currentId, enabled)
      const text = this.input
        ? this.input.value
        : (this.drafts.get(this.currentId) ?? this.draftStates.get(this.currentId)?.text ?? '')
      this.saveDraft(text)
      this.changed()
      return
    }
    if (!this.isUnsent()) return
    this.draftResearch = enabled
    this.changed()
  }

  /** The composer mode of the open chat or of the unsent page. */
  get mode(): ComposerMode {
    if (this.optimisticActive()) return 'chat'
    if (this.isUnsent()) return this.unsentMode
    if (!this.currentId) return 'chat'
    return this.localModes.get(this.currentId) ?? this.draftStates.get(this.currentId)?.mode ?? 'chat'
  }

  setMode(mode: ComposerMode): void {
    if (this.isUnsent()) {
      this.unsentMode = mode
      this.changed()
      return
    }
    const id = this.currentId
    if (!id) return
    this.localModes.set(id, mode)
    const text = this.input ? this.input.value : (this.drafts.get(id) ?? this.draftStates.get(id)?.text ?? '')
    this.saveDraft(text)
    this.changed()
  }

  /** The selected MCP servers of the open chat or of the unsent page; `undefined` means no selection. */
  get mcpServerIds(): readonly string[] | undefined {
    if (this.optimisticActive()) return undefined
    if (this.isUnsent()) return this.unsentMcpServerIds
    if (!this.currentId) return undefined
    return this.localMcpServerIds.get(this.currentId) ?? this.draftStates.get(this.currentId)?.mcpServerIds
  }

  toggleMcpServer(serverId: string): void {
    const cached = this.cache.getQueryData<McpServerListResponse>(mcpKeys.servers)
    const enabledIds = cached?.servers.filter(server => server.enabled).map(server => server.id) ?? []
    const current = this.mcpServerIds ?? enabledIds
    const next = current.includes(serverId) ? current.filter(item => item !== serverId) : [...current, serverId]
    if (this.isUnsent()) {
      this.unsentMcpServerIds = next
      this.changed()
      return
    }
    const id = this.currentId
    if (!id) return
    this.localMcpServerIds.set(id, next)
    const text = this.input ? this.input.value : (this.drafts.get(id) ?? this.draftStates.get(id)?.text ?? '')
    this.saveDraft(text)
    this.changed()
  }

  /** The permission mode of the open chat. */
  get permissionMode(): PermissionMode {
    const pending = this.currentId ? this.localPermissionModes.get(this.currentId) : undefined
    return pending ?? this.current?.permissionMode ?? 'ask'
  }

  /** Saves the permission mode of the open chat through PATCH /api/sessions/:id. */
  async setPermissionMode(mode: PermissionMode): Promise<void> {
    const current = this.current
    const id = this.currentId
    if (!current || !id || this.permissionMode === mode) return
    this.localPermissionModes.set(id, mode)
    this.changed()
    try {
      const updated = await patchChat(id, { permissionMode: mode })
      if (this.currentId === id) this.chatEntry = updated
      await this.refresh()
    } catch (error) {
      await this.refresh().catch(() => {})
      throw error
    } finally {
      if (this.localPermissionModes.get(id) === mode) this.localPermissionModes.delete(id)
      this.changed()
    }
  }

  /** The queued turns of the open chat that the Browser last read. */
  queueItems(): readonly QueuedRequestView[] {
    if (!this.currentId) return []
    return this.cache.getQueryData<QueueListResponse>(requestsKeys.queue(this.currentId))?.items ?? []
  }

  private queueFull(): boolean {
    return this.queueItems().length >= maxQueuedRequests
  }

  /** Why Send is unavailable now, as a list of conditions. The composer shows the text of `sendBlocked`. */
  submitDisabled(): boolean {
    const current = this.current
    const draft = this.draft()
    const selection = this.isUnsent() ? this.draftModelSelection : undefined
    return (
      !!sendBlocked(current, this.settings, selection) ||
      (!current && !this.isUnsent()) ||
      this.creating ||
      this.reconnecting ||
      this.opening !== undefined ||
      (!!this.currentId && (this.sending.has(this.currentId) || this.selecting.has(this.currentId))) ||
      this.attachmentsBusy() ||
      (draft?.attachments?.some(item => item.state !== 'ready') ?? false) ||
      (!!this.activeRequestId && this.queueFull())
    )
  }

  /** The Outline proposal that is current now. */
  currentProposal(): OutlineProposal | undefined {
    return this.outlines?.proposals.find(proposal => proposal.outlineId === this.outlines?.currentId)
  }

  /** A request is active or a send is in progress for the open chat. */
  working(): boolean {
    return !!this.activeRequestId || (!!this.currentId && this.sending.has(this.currentId))
  }

  private describeHistory(history: readonly HistoryMessage[]): void {
    this.historyPresent = history.length > 0
    const user = history.find(message => message.role === 'user')
    const name = user?.content.replace(/\s+/g, ' ').trim() || user?.attachments?.[0]?.name
    this.chatTitle = name ? (name.length > 64 ? `${name.slice(0, 64)}…` : name) : conversationText.newChat
  }

  /** Reads the settings, the chat list and the workspace list again. */
  async refresh(): Promise<void> {
    await Promise.all([
      this.cache.fetchQuery({ queryKey: providersKeys.settings, queryFn: () => getSettings(), staleTime: 0 }),
      this.cache.fetchQuery({ queryKey: chatsKeys.list, queryFn: () => listChats(), staleTime: 0 }),
      this.cache.fetchQuery({ queryKey: workspacesKeys.all, queryFn: () => getWorkspaces(), staleTime: 0 }),
    ])
    this.adoptListedRequest()
    this.changed()
  }

  /** A request that another interface started for the open chat shows here too. */
  adoptListedRequest(): void {
    const listed = this.chats.find(chat => chat.sessionId === this.currentId)
    if (listed) this.chatEntry = listed
    const id = listed?.activeRequestId
    if (id && !this.activeRequestId && !this.endedRequests.has(id) && this.opening === undefined) {
      this.activeRequestId = id
      this.changed()
    }
  }

  async showHistory(id: string, expected: number): Promise<void> {
    const history = await readHistory(id)
    if (this.generation !== expected) return
    this.history = history
    this.describeHistory(history)
    this.changed()
  }

  async showActivities(id: string, expected: number): Promise<void> {
    const [entries, requests] = await Promise.all([listActivities(id), listRequests(id)])
    if (this.generation !== expected) return
    this.setRecords(requests, entries)
  }

  async showOutlines(id: string, expected: number): Promise<void> {
    const next = await readOutlines(id)
    if (this.generation !== expected || this.currentId !== id) return
    if (this.outlines?.sessionId === id && this.outlines.version > next.version) return
    this.outlines = next
    await this.deck.refreshWorkflow(id)
    this.changed()
  }

  /** Saved records only move forward: an older response never turns an ended request active again. */
  setRecords(requests: readonly StoredRequest[], activities: readonly StoredActivity[]): void {
    const knownRequests = new Map(this.requests.map(request => [request.requestId, request]))

    for (const request of requests) {
      const previous = knownRequests.get(request.requestId)
      if (!previous || isActive(previous.status) || !isActive(request.status))
        knownRequests.set(request.requestId, request)
    }

    this.requests = [...knownRequests.values()]
    const knownActivities = new Map(this.activities.map(activity => [`${activity.requestId}/${activity.id}`, activity]))

    for (const activity of activities) {
      const key = `${activity.requestId}/${activity.id}`
      const previous = knownActivities.get(key)
      if (!previous || previous.status === 'running' || activity.status !== 'running') {
        const startedAt = activity.startedAt ?? previous?.startedAt
        const endedAt = activity.endedAt ?? previous?.endedAt
        const summary = activity.summary ?? previous?.summary
        const inputPreview = activity.inputPreview ?? previous?.inputPreview
        const outputPreview = activity.outputPreview ?? previous?.outputPreview
        const errorDetail = activity.errorDetail ?? previous?.errorDetail
        knownActivities.set(key, {
          ...activity,
          sequence: previous?.sequence ?? activity.sequence,
          ...(startedAt === undefined ? {} : { startedAt }),
          ...(endedAt === undefined ? {} : { endedAt }),
          ...(summary === undefined ? {} : { summary }),
          ...(inputPreview === undefined ? {} : { inputPreview }),
          ...(outputPreview === undefined ? {} : { outputPreview }),
          ...(errorDetail === undefined ? {} : { errorDetail }),
        })
      }
    }

    this.activities = [...knownActivities.values()].toSorted((a, b) =>
      a.requestId === b.requestId ? a.sequence - b.sequence : a.requestId < b.requestId ? -1 : 1,
    )

    this.changed()
  }

  /** The live state of a request from the stream or a reply of the Host. */
  snapshot(value: RequestSnapshot, progress?: RequestStreamProgress): void {
    const previous = this.live.get(value.requestId)
    if (previous && !isActive(previous.status) && isActive(value.status)) return
    if (previous && previous.sequence > value.sequence) return
    const previousUsage = this.usages.get(value.requestId) ?? previous?.usage
    const next = value.usage === undefined && previousUsage !== undefined ? { ...value, usage: previousUsage } : value
    if (next.usage) this.usages.set(value.requestId, next.usage)
    this.live.set(value.requestId, next)
    this.disconnected.delete(value.requestId)
    if (progress) {
      if (progress.thinkingText) this.thinkingText.set(value.requestId, progress.thinkingText)
      this.thinkingActive.set(value.requestId, progress.thinkingActive && isActive(value.status))
      if (progress.toolLoopWarning) this.toolLoopWarnings.set(value.requestId, progress.toolLoopWarning)
    } else if (!isActive(value.status)) {
      this.thinkingActive.set(value.requestId, false)
    }
    this.changed()
  }

  private resetRecords(): void {
    this.history = []
    this.requests = []
    this.activities = []
    this.live.clear()
    this.thinkingText.clear()
    this.thinkingActive.clear()
    this.toolLoopWarnings.clear()
    this.disconnected.clear()
    this.summarized.clear()
    this.usages.clear()
    this.streamReconnects.clear()
    this.streamStatus = 'idle'
    this.streamAttempt = 0
    this.streamMaxAttempts = 5
    this.providerRetry = undefined
    this.outlines = undefined
  }

  async open(listed: WebSession): Promise<void> {
    this.closePreview()
    const id = listed.sessionId
    const switching = this.currentId !== id
    if (switching && this.switchingBlocked()) return

    // Read everything before replacing current state. A failed open leaves the old chat intact.
    const previousGeneration = this.generation

    if (this.currentId) {
      this.saveDraft()
      await this.flushDraft(this.currentId)
    }

    const [history, activities, requests, outlines, text] = await Promise.all([
      readHistory(id),
      listActivities(id),
      listRequests(id),
      readOutlines(id),
      this.readDraft(id),
    ])
    if (this.generation !== previousGeneration || (switching && this.switchingBlocked())) return

    this.draftWorkspaceId = undefined
    this.unsentText = ''
    this.draftModelSelection = undefined
    this.unsentModelChosen = false
    this.draftResearch = false
    this.unsentMode = 'chat'
    this.unsentMcpServerIds = undefined
    this.unsentMarked = []
    this.unsentContextRefs = []
    this.optimisticSubmit = undefined
    this.freshSessionId = undefined
    this.pendingDeckCommand = undefined
    this.hasPendingDeckCommand = false
    this.setText(text)
    this.generation++
    if (switching) this.resetRecords()
    // The saved records say whether a request is active now; the list entry may be older.
    this.activeRequestId = requests.find(request => isActive(request.status))?.requestId
    this.currentId = id
    this.chatEntry = listed
    this.deck.openChat(id)

    try {
      sessionStorage.setItem('deckagent-session', id)
    } catch {
      /* The chat can still be selected from the list. */
    }

    const expected = this.generation
    this.opening = expected
    this.status = undefined
    if (this.activeRequestId)
      this.snapshot({ requestId: this.activeRequestId, sessionId: id, status: 'active', text: '', sequence: 0 })
    this.history = history
    this.describeHistory(history)
    this.setRecords(requests, activities)
    this.outlines = outlines
    this.changed()
    await this.deck.openWorkflow(id)
    if (this.opening === expected) this.opening = undefined
    this.changed()
  }

  private enterUnsent(workspaceId: string): void {
    this.closePreview()
    this.generation++
    this.currentId = undefined
    this.chatEntry = undefined
    this.draftWorkspaceId = workspaceId
    this.unsentText = ''
    if (!this.unsentModelChosen) this.draftModelSelection = this.defaultModelSelection()
    this.draftResearch = false
    this.unsentMode = 'chat'
    this.unsentMcpServerIds = undefined
    this.unsentMarked = []
    this.unsentContextRefs = []
    this.optimisticSubmit = undefined
    this.freshSessionId = undefined
    this.pendingDeckCommand = undefined
    this.hasPendingDeckCommand = false
    this.activeRequestId = undefined
    this.status = undefined
    this.opening = undefined
    this.resetRecords()
    this.historyPresent = false
    this.chatTitle = conversationText.newChat
    if (this.input) this.input.value = ''

    try {
      sessionStorage.removeItem('deckagent-session')
    } catch {
      /* The list stays available. */
    }

    this.changed()
  }

  async newChat(): Promise<void> {
    if (this.switchingBlocked() || this.creating) return
    const selected = this.workspaces?.selectedId ?? 'default'

    if (this.isUnsent()) {
      if (this.draftWorkspaceId === selected) {
        this.input?.focus()
        return
      }
      this.enterUnsent(selected)
      return
    }

    if (this.currentId) {
      this.saveDraft()
      if (!(await this.flushDraft(this.currentId))) return
    }
    this.enterUnsent(selected)
  }

  /** Opens the chat of the URL, or the remembered chat, or starts a new chat. */
  async start(): Promise<void> {
    await this.refresh()
    if (this.disposed) return

    const wanted = this.options.initialSessionId
    if (wanted !== undefined) {
      const target = this.chats.find(chat => chat.sessionId === wanted)
      if (!target) {
        this.options.missingChat()
        return
      }
      await this.open(target)
      return
    }

    let remembered: string | null = null

    try {
      remembered = sessionStorage.getItem('deckagent-session')
    } catch {
      /* The list stays available. */
    }

    const previous = this.chats.find(chat => chat.sessionId === remembered)
    if (previous) await this.open(previous)
    else this.enterUnsent(this.workspaces?.selectedId ?? 'default')
  }

  async reconnect(): Promise<void> {
    if (this.reconnecting) return
    this.reconnecting = true
    this.changed()
    const expected = this.generation
    try {
      await this.refresh()
      const current = this.current
      if (current && this.generation === expected) await this.open(current)
    } finally {
      this.reconnecting = false
      this.changed()
    }
  }

  async openSettings(section?: 'research' | 'add'): Promise<void> {
    const id = this.currentId
    if (id) {
      this.saveDraft()
      if (!(await this.flushDraft(id))) return
    }
    this.options.openSettings(id, section)
  }

  async chooseModel(selection: ModelSelection): Promise<void> {
    if (this.isUnsent()) {
      this.draftModelSelection = selection
      this.unsentModelChosen = true
      this.changed()
      return
    }
    const id = this.currentId
    if (!id || this.selecting.has(id)) return
    this.selecting.add(id)
    this.changed()
    try {
      await selectModel(id, selection)
      await this.refresh()
      if (this.currentId === id) this.status = undefined
    } finally {
      this.selecting.delete(id)
      this.changed()
    }
  }

  // The request stream of the open chat.

  /** The request that the stream follows now. */
  streamTarget(): RequestStreamTarget | undefined {
    if (!this.activeRequestId || !this.currentId || this.opening !== undefined) return undefined
    return { requestId: this.activeRequestId, sessionId: this.currentId, generation: this.generation }
  }

  isStreamCurrent(target: RequestStreamTarget): boolean {
    return !this.disposed && this.generation === target.generation
  }

  activity(value: StoredActivity): void {
    this.setRecords([], [value])
  }

  markSummarized(id: string): void {
    if (this.summarized.has(id)) return
    this.summarized.add(id)
    this.changed()
  }

  connectionLost(id: string): void {
    this.disconnected.add(id)
    this.changed()
  }

  /** The stream saw the end of the request. The saved records replace the live state. */
  async finish(target: RequestStreamTarget): Promise<void> {
    const { requestId, sessionId, generation } = target
    this.endedRequests.add(requestId)
    // Release the active slot before saved reads render the terminal state, so a fast follow-up is sent, not queued.
    if (this.generation === generation && this.currentId === sessionId && this.activeRequestId === requestId)
      this.activeRequestId = undefined
    try {
      await Promise.all([
        this.showHistory(sessionId, generation),
        this.showActivities(sessionId, generation),
        this.showOutlines(sessionId, generation),
      ])
      await this.refresh()
    } finally {
      // A saved terminal event ends this request even if a later read fails.
      if (this.generation === generation && this.currentId === sessionId && this.activeRequestId === requestId)
        this.activeRequestId = undefined
      this.thinkingActive.set(requestId, false)
      this.changed()
    }
  }

  /** Reads the activities and the Outline while a request runs. */
  poll(): void {
    const id = this.currentId
    if (!id || !this.activeRequestId || this.polling || this.disposed) return
    this.polling = true
    const expected = this.generation
    this.run(
      Promise.all([this.showActivities(id, expected), this.showOutlines(id, expected)])
        .then(() => {})
        .catch(() => {
          if (this.generation === expected && this.activeRequestId) this.connectionLost(this.activeRequestId)
        })
        .finally(() => {
          this.polling = false
        }),
    )
  }

  stop(): void {
    const id = this.activeRequestId
    if (!id || this.stopping.has(id)) return
    this.stopping.add(id)
    this.changed()
    // The Host saves the stop at once (NFR-011); the stream then reports it, and this snapshot covers a lost stream.
    this.run(
      stopRequest(id)
        .then(value => this.snapshot(value))
        .finally(() => {
          this.stopping.delete(id)
          this.changed()
        }),
    )
  }

  async approve(
    requestId: string,
    approvalId: string,
    decisionOrBody: ApprovalDecisionBody | 'allow-once' | 'refuse',
  ): Promise<void> {
    await decideApproval(requestId, approvalId, decisionOrBody)
    const saved = await readRequest(requestId)
    if (this.currentId === saved.sessionId) this.snapshot(saved)
  }

  // Sending.

  private adoptCreated(created: WebSession): void {
    const id = created.sessionId
    const localSelection = this.draftModelSelection
    const markedRegions = this.unsentMarked
    const contextRefs = this.unsentContextRefs
    const research = this.draftResearch
    const mode = this.unsentMode
    const mcpServerIds = this.unsentMcpServerIds
    const entry: WebSession = localSelection
      ? { ...created, selection: created.selection ?? localSelection, selectable: true }
      : created

    this.generation++
    this.currentId = id
    this.chatEntry = entry
    this.draftWorkspaceId = undefined
    this.unsentText = ''
    this.draftModelSelection = undefined
    this.unsentModelChosen = false
    this.draftResearch = false
    this.unsentMode = 'chat'
    this.unsentMcpServerIds = undefined
    this.unsentMarked = []
    this.unsentContextRefs = []
    this.freshSessionId = id
    this.activeRequestId = undefined
    this.resetRecords()
    this.historyPresent = false
    this.chatTitle = conversationText.newChat
    this.status = undefined
    this.opening = undefined
    this.localMarked.set(id, markedRegions)
    this.localContextRefs.set(id, contextRefs)
    this.localModes.set(id, mode)
    if (mcpServerIds !== undefined) this.localMcpServerIds.set(id, mcpServerIds)
    this.draftStates.set(id, {
      sessionId: id,
      text: '',
      revision: 0,
      attachmentIds: [],
      attachments: [],
      ...(contextRefs.length ? { contextRefs } : {}),
      ...(mode === 'chat' ? {} : { mode }),
      ...(mcpServerIds === undefined ? {} : { mcpServerIds }),
    })
    if (research) this.research.set(id, true)
    if (this.optimisticSubmit && this.optimisticSubmit.id === undefined) this.optimisticSubmit.id = id

    try {
      sessionStorage.setItem('deckagent-session', id)
    } catch {
      /* The chat can still be selected from the list. */
    }

    this.changed()
  }

  private async createFromUnsent(): Promise<WebSession | undefined> {
    if (!this.isUnsent() || this.creating) return undefined
    const generation = this.generation
    this.creating = true
    this.changed()
    const work = (async () => {
      try {
        const created = await createChat(this.draftModelSelection)
        if (this.disposed || this.generation !== generation || !this.isUnsent()) return undefined
        this.adoptCreated(created)
        return created
      } finally {
        this.creating = false
        this.creationWork = undefined
        this.changed()
      }
    })()
    this.creationWork = work
    return work
  }

  private deckCommandForUnsent(skip: boolean): DeckRequest | undefined {
    try {
      return this.deck.command(skip, undefined)
    } catch {
      return undefined
    }
  }

  private async submitFromUnsent(text: string, skip: boolean, continueDeck: boolean): Promise<void> {
    if (this.creating || sendBlocked(undefined, this.settings, this.draftModelSelection)) return
    const answers = !skip && !continueDeck && this.deck.hasAnswers()
    if (!text.trim() && !answers) return
    if ([...text].length > requestLimit) {
      this.setStatus({ text: conversationText.tooLong, kind: 'error' })
      return
    }

    const snapshot = this.captureSnapshot(text)
    this.pendingDeckCommand = continueDeck ? undefined : this.deckCommandForUnsent(skip)
    this.hasPendingDeckCommand = !continueDeck
    this.beginOptimistic(undefined, snapshot)

    let created: WebSession | undefined
    try {
      created = await this.createFromUnsent()
    } catch (error) {
      this.restoreOptimistic(snapshot, undefined)
      this.pendingDeckCommand = undefined
      this.hasPendingDeckCommand = false
      throw error
    }
    if (!created) {
      if (this.optimisticSubmit?.snapshot === snapshot) this.restoreOptimistic(snapshot, this.currentId)
      this.pendingDeckCommand = undefined
      this.hasPendingDeckCommand = false
      return
    }
    await this.submitSnapshot(created.sessionId, snapshot, skip, continueDeck, false, true)
  }

  async submit(text: string, skip = false, continueDeck = false): Promise<void> {
    if (this.isUnsent()) return this.submitFromUnsent(text, skip, continueDeck)
    const current = this.current
    const queueing = !!this.activeRequestId
    if (!current || (continueDeck ? this.continueDisabled() : this.submitDisabled())) return

    const id = current.sessionId
    if (continueDeck && this.draftStates.get(id)?.attachments?.length) {
      this.setStatus({ text: conversationText.sendOrRemoveFiles, kind: 'error' })
      return
    }

    // Selected interview answers are content of a deck request, also without typed text.
    const answers = !skip && !continueDeck && this.deck.hasAnswers()
    if (!text.trim() && !this.draftStates.get(id)?.attachments?.length && !answers) return

    if ([...text].length > requestLimit) {
      this.setStatus({ text: conversationText.tooLong, kind: 'error' })
      return
    }

    const snapshot = this.captureSnapshot(text)
    this.beginOptimistic(id, snapshot)
    await this.submitSnapshot(id, snapshot, skip, continueDeck, queueing, false)
  }

  private async submitSnapshot(
    id: string,
    snapshot: ComposerSnapshot,
    skip: boolean,
    continueDeck: boolean,
    queueing: boolean,
    createdFromUnsent: boolean,
  ): Promise<void> {
    const expected = this.generation
    const command = continueDeck
      ? undefined
      : this.hasPendingDeckCommand
        ? this.pendingDeckCommand
        : this.freshSessionId === id
          ? undefined
          : this.deck.command(skip, this.currentProposal())
    const publicResearch = command?.sourceChoice?.publicResearch ?? snapshot.publicResearch
    const markedRegions = snapshot.markedRegions
    const contextRefs = snapshot.contextRefs
    this.sending.add(id)
    this.status = { text: conversationText.sending, kind: 'sending' }
    this.changed()

    try {
      // A refused send leaves the draft unchanged; only an accepted request empties the composer.
      if (!(await this.flushDraft(id))) {
        if (this.currentId === id && this.optimisticSubmit?.snapshot === snapshot) this.restoreOptimistic(snapshot, id)
        return
      }
      const outcome = await this.enqueueDraft(id, async () => {
        const draft = this.draftStates.get(id)
        const draftRevision = draft?.revision
        const draftMatches = draft?.text === snapshot.text
        const draftHasContent =
          draftMatches ||
          (draft?.attachmentIds?.length ?? 0) > 0 ||
          (draft?.markedRegions?.length ?? 0) > 0 ||
          (draft?.contextRefs?.length ?? 0) > 0
        const consumesDraft =
          draftRevision !== undefined && this.serverDraftIds.has(id) && (continueDeck ? draftMatches : draftHasContent)
        const body = {
          sessionId: id,
          input: snapshot.text,
          ...(continueDeck ? { continueDeck: true as const } : {}),
          publicResearch,
          ...(snapshot.mode === 'chat' ? {} : { mode: snapshot.mode }),
          ...(command ? { deck: command } : {}),
          ...(snapshot.mcpServerIds === undefined ? {} : { mcpServerIds: snapshot.mcpServerIds }),
          ...(markedRegions.length ? { markedRegions } : {}),
          ...(contextRefs.length ? { contextRefs } : {}),
          ...(consumesDraft ? { draftRevision, attachmentIds: draft?.attachmentIds ?? [] } : {}),
        }
        const result = queueing
          ? { kind: 'queued' as const, queued: await enqueueRequest(id, body) }
          : { kind: 'sent' as const, accepted: await sendRequest(body) }
        if (consumesDraft)
          this.receiveDraft(
            { sessionId: id, text: '', revision: draftRevision + 1, attachmentIds: [], attachments: [] },
            true,
          )
        return result
      })
      if (this.optimisticSubmit?.snapshot === snapshot) this.optimisticSubmit = undefined
      if (this.generation === expected && this.currentId === id) {
        if (command?.answers) this.deck.clearAnswers()
        this.setText('')
        this.drafts.set(id, '')
        this.clearMarkedRegions(id, markedRegions)
        this.clearContextRefs(id, contextRefs)
        this.research.set(id, false)
        this.pendingDeckCommand = undefined
        this.hasPendingDeckCommand = false
        this.status = undefined
        if (outcome.kind === 'sent') {
          const createdOnDemand = createdFromUnsent || this.freshSessionId === id
          this.freshSessionId = undefined
          this.activeRequestId = outcome.accepted.requestId
          this.snapshot(outcome.accepted)
          this.changed()
          if (createdOnDemand) this.options.navigateToChat?.(id)
        } else {
          this.changed()
        }
      }
      if (outcome.kind === 'queued') {
        await Promise.all([this.cache.invalidateQueries({ queryKey: requestsKeys.queue(id) }), this.refresh()])
        return
      }
      await Promise.all([this.refresh(), this.showHistory(id, expected), this.showActivities(id, expected)])
    } catch (error) {
      if (this.currentId === id && this.optimisticSubmit?.snapshot === snapshot) this.restoreOptimistic(snapshot, id)
      throw error
    } finally {
      this.sending.delete(id)
      this.changed()
    }
  }

  /** Takes the request that the Host started after Send now on a queued turn. */
  adoptQueuedStart(value: RequestSnapshot): void {
    if (this.currentId !== value.sessionId) return
    const expected = this.generation
    this.activeRequestId = value.requestId
    this.endedRequests.delete(value.requestId)
    this.snapshot(value)
    this.status = undefined
    this.changed()
    this.run(
      Promise.all([
        this.refresh(),
        this.showHistory(value.sessionId, expected),
        this.showActivities(value.sessionId, expected),
      ]).then(() => {}),
    )
  }

  /** The continue control of an unfinished deck is unavailable while a request runs or a send is in progress. */
  continueDisabled(): boolean {
    return this.working()
  }

  skipQuestions(): void {
    // A skip sends no answer, so selected answers must be sent first, like typed text.
    if (this.text.trim() || this.draft()?.attachments?.length || this.deck.hasAnswers()) {
      this.setStatus({ text: conversationText.sendBeforeSkip })
      return
    }
    this.run(this.submit(conversationText.skipInput, true))
  }

  /** Selects a revision of the current Outline, and adds `text` to the draft when it is given. */
  revise(text?: string): void {
    this.deck.requestRevision()
    if (text) {
      const value = this.text
      this.setText(value.trim() ? `${value}\n\n${text}` : text)
      this.saveDraft()
      this.changed()
    }
    this.input?.focus()
  }

  /** Puts the text of a failed request into the composer. */
  retry(text: string): void {
    this.setText(text)
    this.input?.focus()
    this.input?.setSelectionRange(text.length, text.length)
    this.saveDraft()
    this.changed()
  }

  /** Resubmits the failed turn in one click, with its typed text and ready attachments. */
  async retryNow(requestId: string): Promise<void> {
    const current = this.current
    if (!current || this.working() || this.busy) return

    const stored = this.requests.find(request => request.requestId === requestId)
    const original = stored === undefined ? undefined : this.history[stored.historyStart]
    if (!stored || !original || original.role !== 'user') return
    const attachmentIds =
      original.attachments?.filter(item => item.state === 'ready').map(item => item.attachmentId) ?? []
    if (!original.content.trim() && attachmentIds.length === 0) return
    if ([...original.content].length > requestLimit) {
      this.setStatus({ text: conversationText.tooLong, kind: 'error' })
      return
    }

    const id = current.sessionId
    const expected = this.generation
    this.sending.add(id)
    this.status = { text: conversationText.sending, kind: 'sending' }
    this.changed()

    try {
      const mode = this.mode
      const mcpServerIds = this.mcpServerIds
      const accepted = await sendRequest({
        sessionId: id,
        input: original.content,
        ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
        retryOfRequestId: stored.requestId,
        ...(stored.publicResearch === true ? { publicResearch: true } : {}),
        ...(mode === 'chat' ? {} : { mode }),
        ...(mcpServerIds === undefined ? {} : { mcpServerIds }),
        ...(original.markedRegions?.length ? { markedRegions: original.markedRegions } : {}),
      })
      if (this.generation === expected && this.currentId === id) {
        this.activeRequestId = accepted.requestId
        this.snapshot(accepted)
        this.status = undefined
        this.changed()
      }
      await Promise.all([this.refresh(), this.showHistory(id, expected), this.showActivities(id, expected)])
    } finally {
      this.sending.delete(id)
      this.changed()
    }
  }

  /** Continues a paused request for the next bounded step window. */
  async continuePausedRequest(requestId: string): Promise<void> {
    const id = this.currentId
    if (!id || this.working() || this.busy) return
    const expected = this.generation
    this.sending.add(id)
    this.status = { text: conversationText.sending, kind: 'sending' }
    this.changed()

    try {
      const accepted = await continueRequest(requestId)
      if (this.generation === expected && this.currentId === id) {
        this.activeRequestId = accepted.requestId
        this.snapshot(accepted)
        this.status = undefined
        this.changed()
      }
      await Promise.all([this.refresh(), this.showHistory(id, expected), this.showActivities(id, expected)])
    } finally {
      this.sending.delete(id)
      this.changed()
    }
  }

  /** Starts the bounded conversation summary request of the open chat. */
  async compactConversation(): Promise<void> {
    const id = this.currentId
    if (!id || this.working() || this.busy || this.compacting.has(id)) return
    const expected = this.generation
    this.compacting.add(id)
    this.changed()

    try {
      const result = await compactChat(id)
      if (this.generation === expected && this.currentId === id) {
        if (!this.activeRequestId && !this.endedRequests.has(result.requestId)) {
          this.activeRequestId = result.requestId
          this.snapshot({
            requestId: result.requestId,
            sessionId: id,
            status: 'active',
            text: '',
            sequence: 0,
          })
        }
        await Promise.all([this.refresh(), this.showHistory(id, expected), this.showActivities(id, expected)])
      }
    } finally {
      this.compacting.delete(id)
      this.changed()
    }
  }

  continueDeck(): void {
    const saved = this.deck.deck?.generation
    const id = this.currentId
    if (!saved || id !== saved.receipt.sessionId) return
    if (saved.state === 'pending') this.run(this.confirmTarget(saved.receipt))
    else if (saved.state === 'incomplete')
      this.run(this.submit(this.text.trim() ? this.text : conversationText.continueInput, false, true))
  }

  async confirmOutline(proposal: OutlineProposal): Promise<void> {
    const current = this.current
    if (!current || this.activeRequestId || this.sending.has(current.sessionId)) return

    if (this.text.trim() || this.draftStates.get(current.sessionId)?.attachments?.length) {
      this.setStatus({ text: conversationText.unsentBeforeConfirm })
      return
    }

    if (!proposal.brief || this.outlines?.currentId !== proposal.outlineId) throw new Error('OUTLINE_STALE')

    const id = current.sessionId
    const key = `${id}/${proposal.outlineId}/${proposal.version}/${proposal.brief.version}`

    let target = this.confirmationTargets.get(key)
    if (!target) {
      let confirmationId: string | null = null
      try {
        confirmationId = sessionStorage.getItem(`confirmation:${key}`)
      } catch {
        /* Optional reload retry identity. */
      }
      target = {
        confirmationId: confirmationId ?? crypto.randomUUID(),
        outlineId: proposal.outlineId,
        outlineVersion: proposal.version,
        briefId: proposal.brief.briefId,
        briefVersion: proposal.brief.version,
      }
      this.confirmationTargets.set(key, target)
      try {
        sessionStorage.setItem(`confirmation:${key}`, target.confirmationId)
      } catch {
        /* In-memory retries remain idempotent. */
      }
    }

    await this.confirmTarget(target)
  }

  async confirmTarget(target: ConfirmationTarget): Promise<void> {
    const current = this.current
    if (!current || this.activeRequestId || this.sending.has(current.sessionId)) return

    const id = current.sessionId
    const expected = this.generation
    this.sending.add(id)
    this.changed()

    try {
      if (!(await this.flushDraft(id))) return
      const draft = await drafts.readDraft(id)
      if (draft.text.trim() || draft.attachmentIds?.length) throw new Error('DRAFT_CONFLICT')
      const accepted = await confirmOutline(id, target)
      if (this.generation !== expected || this.currentId !== id) return
      this.snapshot(accepted.request)
      if (isActive(accepted.request.status)) this.activeRequestId = accepted.request.requestId
      await this.showOutlines(id, expected)
      await this.refresh()
    } catch (error) {
      await this.showOutlines(id, expected)
      await this.refresh()
      this.status = { text: conversationText.confirmFailed }
      throw error
    } finally {
      this.sending.delete(id)
      this.changed()
    }
  }

  // The draft that the Host keeps for each chat (FR-038).

  hasDraftText(id: string): boolean {
    return !!this.drafts.get(id)?.trim()
  }

  private enqueueDraft<T>(id: string, action: () => Promise<T>): Promise<T> {
    const work = (this.draftWork.get(id) ?? Promise.resolve()).then(action)
    this.draftWork.set(
      id,
      work.then(
        () => {},
        () => {},
      ),
    )
    return work
  }

  private receiveDraft(draft: ChatDraft, acknowledgedText = false): void {
    const before = this.draftStates.get(draft.sessionId)
    if (before?.revision !== undefined && draft.revision !== undefined && draft.revision < before.revision) return

    if (!acknowledgedText && before && draft.text !== before.text && draft.text !== this.drafts.get(draft.sessionId)) {
      // A read must not take a newer revision while the editor keeps older text.
      this.setStatus({ text: conversationText.draftChanged, kind: 'error' })
      return
    }

    const attachments = draft.attachments?.map(item => {
      const known = before?.attachments?.find(previous => previous.attachmentId === item.attachmentId)
      return known && known.state !== 'preparing' && item.state === 'preparing' ? known : item
    })
    this.serverDraftIds.add(draft.sessionId)
    this.draftStates.set(draft.sessionId, { ...draft, ...(attachments ? { attachments } : {}) })
    if (!this.pendingDrafts.has(draft.sessionId)) {
      this.localMarked.set(draft.sessionId, draft.markedRegions ?? [])
      if (draft.contextRefs !== undefined) this.localContextRefs.set(draft.sessionId, draft.contextRefs)
      if (draft.publicResearch !== undefined) this.research.set(draft.sessionId, draft.publicResearch)
      if (draft.mode !== undefined) this.localModes.set(draft.sessionId, draft.mode)
      if (draft.mcpServerIds !== undefined) this.localMcpServerIds.set(draft.sessionId, draft.mcpServerIds)
    }
    if (this.currentId === draft.sessionId) this.changed()
  }

  /** A newer `draft` notice of the open chat. The editor takes the new text only when it holds no unsaved edit. */
  async onDraftNotice(id: string, version: number): Promise<void> {
    if (this.disposed || this.currentId !== id || version <= (this.noticeVersions.get(id) ?? -1)) return
    if (
      this.attachmentBusy.has(id) ||
      this.uploads.hasBusy(id) ||
      this.pendingDrafts.has(id) ||
      this.syncingNotices.has(id)
    ) {
      this.pendingNotices.set(id, Math.max(version, this.pendingNotices.get(id) ?? -1))
      return
    }
    this.syncingNotices.add(id)
    try {
      const draft = await drafts.readDraft(id)
      this.noticeVersions.set(id, Math.max(version, this.noticeVersions.get(id) ?? -1))
      if (
        this.currentId === id &&
        !this.pendingDrafts.has(id) &&
        this.text === (this.draftStates.get(id)?.text ?? '')
      ) {
        this.drafts.set(id, draft.text)
        this.setText(draft.text)
        this.receiveDraft(draft, true)
      } else this.receiveDraft(draft, false)
    } finally {
      this.syncingNotices.delete(id)
      this.drainPendingNotice(id)
    }
  }

  /** Keeps the typed text and saves it after a short pause. */
  saveDraft(value: string = this.text): void {
    if (!this.currentId) {
      if (this.isUnsent()) this.unsentText = value
      return
    }
    const id = this.currentId
    this.drafts.set(id, value)
    clearTimeout(this.pendingDrafts.get(id))
    this.pendingDrafts.set(
      id,
      setTimeout(() => {
        void this.flushDraft(id)
      }, 250),
    )
  }

  async flushDraft(id: string): Promise<boolean> {
    try {
      const timer = this.pendingDrafts.get(id)
      if (timer === undefined) {
        await this.draftWork.get(id)
        return true
      }
      clearTimeout(timer)
      this.pendingDrafts.delete(id)
      try {
        const text = this.drafts.get(id) ?? ''
        const markedRegions = this.localMarked.get(id) ?? this.draftStates.get(id)?.markedRegions ?? []
        const contextRefs = this.localContextRefs.get(id) ?? this.draftStates.get(id)?.contextRefs ?? []
        const publicResearch = this.research.get(id) === true
        const mode = this.localModes.get(id) ?? this.draftStates.get(id)?.mode ?? 'chat'
        const mcpServerIds = this.localMcpServerIds.get(id) ?? this.draftStates.get(id)?.mcpServerIds
        await this.enqueueDraft(id, async () => {
          const revision = this.draftStates.get(id)?.revision
          if (revision === undefined) throw new Error('DRAFT_CONFLICT')
          this.receiveDraft(
            await drafts.saveDraft(id, text, revision, markedRegions, contextRefs, publicResearch, mode, mcpServerIds),
            true,
          )
        })
        return true
      } catch (error) {
        this.setStatus({
          text: errorCode(error) === 'DRAFT_CONFLICT' ? conversationText.draftChanged : conversationText.draftNotSaved,
          kind: 'error',
        })
        return false
      }
    } finally {
      this.drainPendingNotice(id)
    }
  }

  private async readDraft(id: string): Promise<string> {
    if (!(await this.flushDraft(id))) throw new Error('DRAFT_NOT_SAVED')
    const draft = await drafts.readDraft(id)
    this.receiveDraft(draft, true)
    this.drafts.set(id, draft.text)
    this.localMarked.set(id, draft.markedRegions ?? [])
    this.localContextRefs.set(id, draft.contextRefs ?? [])
    this.research.set(id, draft.publicResearch === true)
    this.localModes.set(id, draft.mode ?? 'chat')
    if (draft.mcpServerIds === undefined) this.localMcpServerIds.delete(id)
    else this.localMcpServerIds.set(id, draft.mcpServerIds)
    return draft.text
  }

  private async uploadOneAttachment(
    sessionId: string,
    file: File,
    context: { readonly id: string; readonly retry: boolean },
  ): Promise<{ readonly attachmentId: string }> {
    const revision = this.draftStates.get(sessionId)?.revision
    const useRevision = !context.retry && revision !== undefined && !this.uploads.hasOtherPending(sessionId, context.id)
    try {
      const result = await drafts.uploadAttachment(sessionId, file, useRevision ? revision : undefined)
      this.receiveDraft(result.draft)
      return { attachmentId: result.attachment.attachmentId }
    } catch (error) {
      if (useRevision && errorCode(error) === 'DRAFT_CONFLICT') {
        const result = await drafts.uploadAttachment(sessionId, file)
        this.receiveDraft(result.draft)
        return { attachmentId: result.attachment.attachmentId }
      }
      throw error
    }
  }

  async uploadAttachments(files: readonly File[]): Promise<void> {
    if (files.length === 0) return
    let id = this.currentId
    let createdFromUnsent = false
    if (!id) {
      if (!this.isUnsent()) return
      const localText = this.text
      const waited = this.creating
      const created = waited ? await this.creationWork : await this.createFromUnsent()
      if (!created) return
      id = created.sessionId
      createdFromUnsent = !waited
      if (
        localText.trim() ||
        this.markedRegions().length > 0 ||
        this.contextRefs().length > 0 ||
        this.researchEnabled()
      )
        this.saveDraft(localText)
    }
    if (!(await this.flushDraft(id))) return
    let uploadedAny = false
    try {
      await this.uploads.enqueue(id, files, async (file, context) => {
        const outcome = await this.uploadOneAttachment(id, file, context)
        uploadedAny = true
        return outcome
      })
      await this.refresh()
    } finally {
      this.changed()
      this.drainPendingNotice(id)
    }
    if (createdFromUnsent && uploadedAny && this.currentId === id) this.options.navigateToChat?.(id)
  }

  async removeAttachment(attachmentId: string): Promise<void> {
    const id = this.currentId
    if (!id || this.attachmentBusy.has(id) || this.uploads.hasBusy(id)) return
    this.attachmentBusy.add(id)
    this.changed()
    try {
      if (!(await this.flushDraft(id))) return
      await this.enqueueDraft(id, async () => {
        const revision = this.draftStates.get(id)?.revision
        if (revision === undefined) throw new Error('DRAFT_CONFLICT')
        this.receiveDraft(await drafts.removeAttachment(id, attachmentId, revision))
      })
      this.uploads.release(attachmentId)
      await this.refresh()
    } catch (error) {
      const draft = await drafts.readDraft(id).catch(() => undefined)
      if (draft) this.receiveDraft(draft)
      throw error
    } finally {
      this.attachmentBusy.delete(id)
      this.changed()
      this.drainPendingNotice(id)
    }
  }

  async retryAttachment(attachmentId: string): Promise<void> {
    const id = this.currentId
    const file = this.uploads.fileForAttachment(attachmentId)
    if (!id || !file) return
    await this.removeAttachment(attachmentId)
    await this.uploadAttachments([file])
  }

  async previewAttachment(item: AttachmentView): Promise<void> {
    const id = this.currentId
    if (!id) return

    const preview = await drafts.previewAttachment(id, item.attachmentId)
    if (this.currentId !== id) return

    this.closePreview()
    const omitted = item.preparation?.omitted ?? []

    this.preview =
      typeof preview === 'string'
        ? { name: item.name, text: preview, ...(omitted.length ? { omitted } : {}) }
        : { name: item.name, imageUrl: URL.createObjectURL(preview), ...(omitted.length ? { omitted } : {}) }

    this.changed()
  }

  closePreview(): void {
    if (!this.preview) return
    if (this.preview.imageUrl) URL.revokeObjectURL(this.preview.imageUrl)
    this.preview = undefined
    this.changed()
  }

  private drainPendingNotice(id: string): void {
    const pending = this.pendingNotices.get(id)
    if (pending === undefined) return
    this.pendingNotices.delete(id)
    void this.onDraftNotice(id, pending)
  }

  /** A change notice of the open chat. */
  async onNotice(notice: ChangeNotice): Promise<void> {
    const id = this.currentId
    if (!id || notice.key !== id) return
    if (notice.topic === 'draft') return this.onDraftNotice(id, notice.version)

    if (notice.topic === 'brief') {
      if (this.deck.briefVersion === undefined || notice.version <= this.deck.briefVersion) return
      await this.deck.refreshWorkflow(id)
      this.changed()
      return
    }

    if (notice.topic !== 'outline') return
    if (this.outlines?.sessionId !== id || notice.version <= this.outlines.version) return

    return this.showOutlines(id, this.generation)
  }

  /** Saves the typed draft when the page goes away. */
  leave(): void {
    const id = this.currentId
    if (!id) return
    const draft = this.draftStates.get(id)
    if (!this.pendingDrafts.has(id) && this.text === (draft?.text ?? '')) return
    this.saveDraft()
    void this.flushDraft(id)
  }

  /** Starts or restarts the object after a mount. */
  activate(): void {
    this.disposed = false
  }

  dispose(): void {
    this.disposed = true
    for (const timer of this.pendingDrafts.values()) clearTimeout(timer)
    if (this.preview?.imageUrl) {
      if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(this.preview.imageUrl)
    }
    this.uploads.dispose()
  }
}

/**
 * Owns the open chat for the conversation screen: it starts the chat of the URL, follows the active request through
 * the request stream hook, reads the change notices of the chat and polls the activities while a request runs.
 */
export function useConversation<D extends ConversationDeck>(
  createDeck: (owner: Conversation<D>) => D,
  options: ConversationOptions,
): Conversation<D> {
  const cache = useQueryClient()
  const uploads = useParallelUploads()
  const [conversation] = useState(() => new Conversation(cache, createDeck, options, uploads))
  useSyncExternalStore(conversation.subscribe, conversation.getVersion)

  useEffect(() => {
    conversation.activate()
    conversation.run(conversation.start())
    const onPageHide = () => conversation.leave()
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload()
    }
    const timer = setInterval(() => conversation.poll(), 750)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('pageshow', onPageShow)

    return () => {
      clearInterval(timer)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pageshow', onPageShow)
      conversation.leave()
      conversation.dispose()
    }
  }, [conversation])

  // The screen shows the settings and the chat list, and a newer chat list can show a request that another
  // interface started for the open chat.
  const preferences = usePreferences()
  const settings = useSettings()
  const chats = useChats().data
  useEffect(() => {
    if (chats) conversation.adoptListedRequest()
  }, [conversation, chats])
  useEffect(() => {
    if (!preferences.data || !settings.data) return
    conversation.hydrateDefaultModel()
  }, [conversation, preferences.data, settings.data])

  useChatNotices(conversation.currentId, notice => conversation.onNotice(notice))
  const streamTarget = conversation.streamTarget()
  const stream = useRequestStream(streamTarget, {
    snapshot: (target, value, progress) => {
      if (conversation.isStreamCurrent(target)) conversation.snapshot(value, progress)
    },
    activity: (target, value) => {
      if (conversation.isStreamCurrent(target)) conversation.activity(value)
    },
    summarized: target => {
      if (conversation.isStreamCurrent(target)) conversation.markSummarized(target.requestId)
    },
    connectionLost: target => {
      if (conversation.isStreamCurrent(target)) conversation.connectionLost(target.requestId)
    },
    ended: target => {
      if (conversation.isStreamCurrent(target)) conversation.run(conversation.finish(target))
    },
    connection: (target, state) => {
      if (conversation.isStreamCurrent(target)) conversation.setStreamConnection(state)
    },
    providerRetry: (target, state) => {
      if (conversation.isStreamCurrent(target)) conversation.setProviderRetry(state)
    },
    usage: (target, usage) => {
      if (conversation.isStreamCurrent(target)) conversation.recordUsage(target.requestId, usage)
    },
  })
  const streamRequestId = streamTarget?.requestId
  const streamGeneration = streamTarget?.generation
  useEffect(() => {
    if (streamRequestId === undefined || streamGeneration === undefined) return
    conversation.setStreamReconnect(streamRequestId, streamGeneration, stream.reconnect)
    return () => conversation.setStreamReconnect(streamRequestId, streamGeneration, undefined)
  }, [conversation, stream.reconnect, streamRequestId, streamGeneration])
  return conversation
}
