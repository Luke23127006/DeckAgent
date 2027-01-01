import type { ContractSyncVerified } from './contract-sync.ts'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { SlideDocument } from '@deckagent/host-contracts'
import { DeckStore, deckFailureMessage, type ConfirmedDeckPlan } from '@deckagent/deck'
import { ChatDatabase, DatabaseError, SettingsDatabase, SqliteRunStore, type ModelSelection } from './db/index.ts'
import { createChangeFeed, type ChangeFeed } from './http/change-feed.ts'
import type { HostOptions, HostRouteContext } from './http/http.types.ts'
import { startHost, type StartHostOptions } from './http/start-host.ts'
import { loadWebDistAssets } from './http/web-assets.ts'
import {
  AttachmentError,
  AttachmentFileStore,
  AttachmentService,
  SqliteAttachmentStore,
  SqliteDraftStore,
  createAttachmentRoutes,
  mapAttachmentError,
} from './modules/attachments/index.ts'
import {
  ChatError,
  ChatRequestService,
  ChatService,
  SqliteChatStore,
  createChatRequestRoutes,
  createChatRoutes,
  createConversationContribution,
  mapChatError,
  type ChatMarks,
  type ChatStoreOptions,
} from './modules/chats/index.ts'
import {
  CommonsImages,
  DeckService,
  DeckWorkflowError,
  PublicImageReader,
  WebImageResearch,
  artifactRenderer,
  createDeckRoutes,
  createDeckStore,
  mapDeckError,
  type ArtifactRenderer,
  type GenerationRuntimeOverride,
  type ImageLookup,
} from './modules/deck/index.ts'
import {
  ProviderService,
  SqliteProviderStore,
  createProviderRoutes,
  listModelDescriptors,
  listModels,
  mapProviderError,
  testProviderConnection,
  type ProviderConnection,
  type ProviderServiceOptions,
} from './modules/providers/index.ts'
import {
  McpService,
  SqliteMcpStore,
  createMcpContribution,
  createMcpRoutes,
  mapMcpError,
  type McpClientTransportFactory,
} from './modules/mcp/index.ts'
import {
  ResearchService,
  SqliteResearchStore,
  TavilyClient,
  createResearchRoutes,
  mapResearchError,
} from './modules/research/index.ts'
import {
  DiagnosticsLogBuffer,
  DiagnosticsService,
  SettingsService,
  SqliteSettingsStore,
  createDiagnosticsRoutes,
  createSettingsRoutes,
  mapSettingsError,
} from './modules/settings/index.ts'
import {
  SqliteWorkspaceStore,
  WorkspaceError,
  WorkspaceFileService,
  WorkspaceService,
  createWindowsFolderPicker,
  createWorkspaceRoutes,
  mapWorkspaceError,
  type WorkspaceChats,
  type WorkspaceFileReads,
} from './modules/workspaces/index.ts'
import {
  RunController,
  createRuntimeRegistry,
  type AgentRuntime,
  type PreparationContext,
  type RunBudgetLimits,
  type RunGrantHooks,
  type RuntimeRegistry,
} from './runs/index.ts'
import { ClaudeCodeAgentRuntime, type ClaudeCodeAgentRuntimeOptions } from './runtimes/claude-code/index.ts'
import { CodexAgentRuntime, type CodexAgentRuntimeOptions } from './runtimes/codex/index.ts'
import { OpenCodeAgentRuntime, findExecutable, type OpenCodeOptions } from './runtimes/opencode/index.ts'
import {
  StorageError,
  defaultCredentialStore,
  prepareStorage,
  resolveStorageRoot,
  type CredentialStore,
  type StorageLayout,
} from './storage/index.ts'
import {
  AttachmentParser,
  attachmentLimits,
  createSourceToolsContribution,
  createWebFetcher,
  createWorkspaceFileAccess,
  mapSourceToolFailure,
  prepareSourceTools,
  type DnsLookup,
} from './tools/index.ts'

export { StorageError, resolveStorageRoot } from './storage/index.ts'
export type { ProviderConnection } from './modules/providers/index.ts'

const contractSync: ContractSyncVerified = true

export interface LocalWebOptions {
  /** Controlled image transport/DNS seams for tests; production pins public DNS addresses. */
  readonly imageAccess?: { readonly fetch: typeof fetch; readonly resolve?: ImageLookup }
  /** Tests may replace generation; production uses the same isolated CLI with confirmed phase tools. */
  readonly generationRuntime?: GenerationRuntimeOverride
  /** Trusted test/manual plans only; no model-facing confirmation bypass. */
  readonly confirmedDecks?: readonly (ConfirmedDeckPlan & { readonly sessionId: string })[]
  readonly selection?: ModelSelection
  /** Startup connections (CLI flags). Their keys stay in environment variables and are never saved. */
  readonly connections?: readonly ProviderConnection[]
  /** Application Storage root. Defaults to `resolveStorageRoot()`. */
  readonly dataDir?: string
  readonly port?: number
  /** The user's own folder for the project-folder rules (BR-019). Defaults to the OS home folder. */
  readonly home?: string
  /** Developer override. Otherwise use DECKAGENT_OPENCODE, app resources, installed runtime, then PATH. */
  readonly openCode?: OpenCodeOptions
  /** Developer or test override for the Claude Code CLI subscription runtime. */
  readonly claudeCode?: ClaudeCodeAgentRuntimeOptions
  /** Developer or test override for the Codex CLI subscription runtime. */
  readonly codex?: CodexAgentRuntimeOptions
  /** Controlled MCP transport and OAuth HTTP seams for tests. */
  readonly mcpAccess?: {
    readonly fetch?: typeof fetch
    readonly clientFactory?: McpClientTransportFactory
  }
  /** Controlled HTTP and DNS seams for public URL fetch tests. Production pins public DNS addresses. */
  readonly urlFetch?: { readonly fetch?: typeof fetch; readonly resolve?: DnsLookup }
  /** Defaults to the protected store of this OS. Tests may give their own. */
  readonly credentials?: CredentialStore
  /** Tests replace the provider check and catalog lookup; production calls the provider. */
  readonly providerAccess?: Pick<ProviderServiceOptions, 'check' | 'catalog' | 'catalogDescriptors' | 'test'>
  /** Controlled HTTP seam for research tests. Production always uses fixed Tavily endpoints. */
  readonly researchAccess?: { readonly fetch: typeof fetch; readonly key?: string }
  /** Resource limits for one run. Defaults to 60 model calls and 200,000 output tokens. */
  readonly budget?: RunBudgetLimits
}

/** Wires the shared ChatDatabase with chat, attachment and run stores for atomic admission and settlement. */
function openChatStorage(path: string, options?: ChatStoreOptions) {
  const db = new ChatDatabase(path)
  const chats = new SqliteChatStore(db, options)
  const attachments = new SqliteAttachmentStore(db)
  const runs = new SqliteRunStore(db, {
    ...(options?.onChatsChanged ? { onChatsChanged: options.onChatsChanged } : {}),
    beforeAdmit: input => {
      chats.requireSessionInTx(input.owner.id)
      const ready =
        input.retryOfRequestId !== undefined
          ? attachments.validateRetryInTx(input.owner.id, input.retryOfRequestId, input.attachmentIds ?? [])
          : attachments.validateReadyInTx(input.owner.id, input.attachmentIds ?? [])
      return chats.admitUserMessageInTx(input.owner.id, input.input, ready, input.markedRegions ?? [])
    },
    afterAdmit: (input, messageSequence) => {
      if (input.attachmentIds?.length)
        attachments.linkToRequestInTx(input.requestId, messageSequence, input.attachmentIds)
    },
    beforeQueuedAdmit: input => {
      chats.requireSessionInTx(input.owner.id)
      const ready = (input.attachmentIds ?? []).map(id => {
        const item = attachments.get(input.owner.id, id)
        if (item.state === 'rejected')
          throw new DatabaseError('ATTACHMENT_REJECTED', 'Remove the rejected attachment before sending')
        if (item.state !== 'ready') throw new DatabaseError('ATTACHMENT_NOT_READY', 'Wait for attachment preparation')
        return item
      })
      return chats.admitUserMessageInTx(input.owner.id, input.input, ready, input.markedRegions ?? [])
    },
    afterQueuedAdmit: (input, messageSequence) => {
      if (input.attachmentIds?.length)
        attachments.linkToRequestInTx(input.requestId, messageSequence, input.attachmentIds)
    },
    afterEnqueue: input => {
      chats.requireSessionInTx(input.owner.id)
      for (const id of input.attachmentIds ?? []) {
        const item = attachments.get(input.owner.id, id)
        if (item.state === 'rejected')
          throw new DatabaseError('ATTACHMENT_REJECTED', 'Remove the rejected attachment before sending')
        if (item.state !== 'ready') throw new DatabaseError('ATTACHMENT_NOT_READY', 'Wait for attachment preparation')
      }
      if (input.attachmentIds?.length) attachments.linkToRequestInTx(input.requestId, undefined, input.attachmentIds)
    },
    onSettle: (owner, status, text) => {
      chats.appendAssistantMessageInTx(owner.id, text, status !== 'completed')
    },
  })
  return { db, chats, attachments, runs, close: () => db.close() }
}

type ChatStorage = ReturnType<typeof openChatStorage>

interface StorageLayer {
  readonly registry: SqliteWorkspaceStore
  readonly sessions: ChatStorage
  readonly decks: DeckStore
  readonly settingsDb: SettingsDatabase
  readonly settingsStore: SqliteSettingsStore
}

interface RuntimeLayer {
  readonly chats: ChatService
  readonly providers: ProviderService
  readonly runtimes: RuntimeRegistry
  readonly research: ResearchService
  readonly images: WebImageResearch
  readonly inputs: AttachmentService
  readonly settings: SettingsService
  readonly diagnostics: DiagnosticsService
  readonly mcp: McpService
  readonly selectableModel: (selection: ModelSelection | undefined) => boolean
  readonly prepareRuntime: (runtimeId?: string) => Promise<void>
  readonly closeRuntimes: () => void
  readonly generationRuntime?: GenerationRuntimeOverride
}

interface StartupState {
  hostOrigin: string
  readonly allowedLocalHosts: string[]
}

/** Observes runtime probes so CLI subscription model selectability uses the latest availability and catalog. */
function observeRuntime(
  delegate: AgentRuntime,
  onAvailability: (name: string, available: boolean) => void,
  onModels: (name: string, ids: readonly string[]) => void,
): AgentRuntime {
  const rescan = delegate.rescan
  const listModels = delegate.listModels
  const authProbe = delegate.authProbe
  const steer = delegate.steer
  const deleteOwnerData = delegate.deleteOwnerData
  const sweepOrphanOwnerDirs = delegate.sweepOrphanOwnerDirs
  const observed: AgentRuntime = {
    name: delegate.name,
    ...(delegate.kind === undefined ? {} : { kind: delegate.kind }),
    ...(delegate.label === undefined ? {} : { label: delegate.label }),
    async availability() {
      const result = await delegate.availability()
      onAvailability(delegate.name, result.available)
      return result
    },
    run: (input, sink) => delegate.run(input, sink),
  }
  if (rescan !== undefined)
    observed.rescan = async () => {
      const result = await rescan.call(delegate)
      onAvailability(delegate.name, result.available)
      if (listModels !== undefined) {
        try {
          onModels(
            delegate.name,
            (await listModels.call(delegate)).map(model => model.id),
          )
        } catch {
          // The catalog stays as last read when the model probe fails.
        }
      }
      return result
    }
  if (authProbe !== undefined) observed.authProbe = () => authProbe.call(delegate)
  if (listModels !== undefined)
    observed.listModels = async () => {
      const models = await listModels.call(delegate)
      onModels(
        delegate.name,
        models.map(model => model.id),
      )
      return models
    }
  if (steer !== undefined) observed.steer = (requestId, text) => steer.call(delegate, requestId, text)
  if (deleteOwnerData !== undefined) observed.deleteOwnerData = ownerKey => deleteOwnerData.call(delegate, ownerKey)
  if (sweepOrphanOwnerDirs !== undefined)
    observed.sweepOrphanOwnerDirs = activeOwnerKeys => sweepOrphanOwnerDirs.call(delegate, activeOwnerKeys)
  return observed
}

interface LateRuntimePorts {
  runs?: RunController
  deck?: DeckService
  inputs?: AttachmentService
}

/** Closes every resource even after a failure, then reports the first failure. */
async function closeResources(closers: readonly (() => Promise<void> | void)[]): Promise<void> {
  const failures: unknown[] = []
  for (const close of closers) {
    try {
      await close()
    } catch (error) {
      failures.push(error)
    }
  }
  if (failures.length > 0) throw failures[0]
}

async function openStorageLayer(
  layout: StorageLayout,
  options: LocalWebOptions,
  renderer: ArtifactRenderer,
  commonsImages: CommonsImages,
  getAttachments: () => AttachmentService | undefined,
  changeFeed: ChangeFeed,
  onPreferencesChanged?: () => void,
): Promise<StorageLayer> {
  const initial = options.selection ? { ...options.selection } : undefined
  let registry: SqliteWorkspaceStore | undefined
  let sessions: ChatStorage | undefined
  let decks: DeckStore | undefined
  let settingsDb: SettingsDatabase | undefined

  try {
    try {
      registry = new SqliteWorkspaceStore({
        path: join(layout.databases, 'workspaces.sqlite'),
        home: options.home ?? homedir(),
        dataRoot: layout.root,
        publish: changeFeed.publish,
      })
    } catch {
      throw new StorageError('STORAGE_CORRUPT')
    }
    // Checked before any other database is created: app data never goes into a registered project folder.
    if (registry.overlapsFolder(layout.root)) throw new StorageError('STORAGE_INSIDE_WORKSPACE')
    let settingsStore: SqliteSettingsStore
    try {
      sessions = openChatStorage(join(layout.databases, 'sessions.sqlite'), {
        onChatsChanged: version => changeFeed.publish({ topic: 'chats', key: 'host', version }),
      })
      const openedSessions = sessions
      decks = createDeckStore({
        databasePath: join(layout.databases, 'decks.sqlite'),
        artifactRoot: join(layout.files, 'decks'),
        renderer,
        commonsImages,
        publishChange: changeFeed.publish,
        preparedImage: (id, attachmentId, signal) => {
          const service = getAttachments()
          if (!service) throw new AttachmentError('ATTACHMENT_UNREADABLE', 'The selected image is unavailable')
          return service.preparedImage(id, attachmentId, signal)
        },
        activeRequest: (id, requestId) => {
          const request = openedSessions.runs.get(requestId)
          return (
            request?.owner.kind === 'chat' &&
            request.owner.id === id &&
            ['active', 'waiting_approval'].includes(request.status)
          )
        },
      })
      settingsDb = new SettingsDatabase(join(layout.databases, 'web.sqlite'))
      settingsStore = new SqliteSettingsStore(settingsDb.db, version => {
        changeFeed.publish({ topic: 'preferences', key: 'host', version })
        onPreferencesChanged?.()
      })
    } catch {
      // A damaged or foreign file is kept unchanged; nothing is reset or recreated in its place.
      throw new StorageError('STORAGE_CORRUPT')
    }
    const store = sessions
    const presentation = decks
    // A request that was active when DeckAgent stopped did not finish; it is shown so and never started again (FR-019).
    store.runs.interruptActive()
    presentation.reconcileGenerations((id, requestId) => {
      const request = store.runs.get(requestId)
      return request?.owner.kind === 'chat' && request.owner.id === id
    })
    // A remove interrupted between the registry and the chats is completed here: no chat is lost or hidden.
    await store.chats.moveToDefaultExcept(registry.activeIds())
    for (const plan of options.confirmedDecks ?? []) {
      if (!(await store.chats.getInfo(plan.sessionId))) {
        if (initial) await store.chats.bind(plan.sessionId, initial)
        else await store.chats.open(plan.sessionId)
      }
      presentation.confirm(plan.sessionId, plan)
    }
    const liveChatIds = new Set((await store.chats.list()).map(chat => chat.sessionId))
    presentation.sweepOrphans(liveChatIds)
    return {
      registry,
      sessions: store,
      decks: presentation,
      settingsDb,
      settingsStore,
    }
  } catch (error) {
    try {
      await closeResources([
        () => settingsDb?.close(),
        () => decks?.close(),
        () => sessions?.close(),
        () => registry?.close(),
      ])
    } catch {
      // The startup failure stays the caller's error; a cleanup failure must not replace it.
    }
    throw error
  }
}

function credentialReference(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const reference = (value as { credentialRef?: unknown }).credentialRef
  return typeof reference === 'string' ? reference : undefined
}

async function createRuntimeLayer(
  layout: StorageLayout,
  options: LocalWebOptions,
  storage: StorageLayer,
  commonsImages: CommonsImages,
  attachments: AttachmentFileStore,
  drafts: SqliteDraftStore,
  credentials: CredentialStore,
  changeFeed: ChangeFeed,
  late: LateRuntimePorts,
  diagnosticsLog: DiagnosticsLogBuffer,
  state: StartupState,
): Promise<RuntimeLayer> {
  const { sessions, settingsDb, settingsStore, decks, registry } = storage
  const initial = options.selection ? { ...options.selection } : undefined
  state.allowedLocalHosts.splice(
    0,
    state.allowedLocalHosts.length,
    ...(settingsStore.preferences().allowedLocalHosts ?? []),
  )
  const providerStore = new SqliteProviderStore(settingsDb.db)
  const researchStore = new SqliteResearchStore(settingsDb.db)
  let refreshStoredSecrets: () => void = () => {}
  const settingsHolder: { current?: SettingsService } = {}
  const providers = new ProviderService(providerStore, credentials, {
    check:
      options.providerAccess?.check ??
      (async (endpoint, key) => {
        await listModels(endpoint, key, { pages: 1 })
      }),
    catalog:
      options.providerAccess?.catalog ??
      ((endpoint, key, signal) => listModels(endpoint, key, { signal, timeoutMs: 30_000 })),
    catalogDescriptors:
      options.providerAccess?.catalogDescriptors ??
      ((endpoint, key, signal) => listModelDescriptors(endpoint, key, { signal, timeoutMs: 30_000 })),
    test:
      options.providerAccess?.test ??
      ((endpoint, key, model, signal) => testProviderConnection(endpoint, key, model, signal)),
    modelsRemoved: async (provider, models) => {
      await sessions.chats.clearSelections(provider, models)
    },
    onProvidersChanged: version => {
      changeFeed.publish({ topic: 'providers', key: 'host', version })
      refreshStoredSecrets()
    },
    readAllowedLocalHosts: () => settingsStore.preferences().allowedLocalHosts ?? [],
    onFirstModelAdded: selection => {
      const current = settingsHolder.current
      if (!current) return
      try {
        const preferences = current.preferences()
        if (!preferences.defaultModel) current.savePreferences({ defaultModel: selection }, preferences.version)
      } catch {
        // A preference write failure must not reject a committed provider change.
      }
      current.rememberSelection(selection)
    },
    readUtilityModel: () => settingsStore.preferences().utilityModel,
  })
  await providers.load(options.connections, initial)
  const mcp = new McpService(new SqliteMcpStore(settingsDb.db), credentials, {
    allowedLocalHosts: state.allowedLocalHosts,
    onMcpChanged: version => {
      changeFeed.publish({ topic: 'mcp', key: 'host', version })
      refreshStoredSecrets()
    },
    ...(options.mcpAccess?.fetch === undefined ? {} : { fetch: options.mcpAccess.fetch }),
    ...(options.mcpAccess?.clientFactory === undefined ? {} : { createTransport: options.mcpAccess.clientFactory }),
    oauth: {
      origin: () => state.hostOrigin,
      ...(options.mcpAccess?.fetch === undefined ? {} : { fetch: options.mcpAccess.fetch }),
    },
  })
  const locateExecutable = () =>
    findExecutable(
      options.openCode?.executable ?? (process.env.DECKAGENT_OPENCODE?.trim() || undefined),
      process.env,
      options.openCode?.resourceDir ?? fileURLToPath(new URL('../resources/opencode/', import.meta.url)),
    )
  const searchedLocations = () => {
    const configured = options.openCode?.executable ?? (process.env.DECKAGENT_OPENCODE?.trim() || undefined)
    if (configured) return [configured]
    const resourceDir =
      options.openCode?.resourceDir ?? fileURLToPath(new URL('../resources/opencode/', import.meta.url))
    const binary = process.platform === 'win32' ? 'opencode.exe' : 'opencode'
    const locations = [join(resourceDir, 'bin', binary)]
    for (const folder of (process.env.PATH ?? process.env.Path ?? '').split(delimiter).filter(Boolean))
      locations.push(join(folder, binary))
    return locations
  }
  const openCode = new OpenCodeAgentRuntime(
    await locateExecutable(),
    join(layout.files, 'runtime', 'opencode'),
    sessions.runs,
    { ...options.openCode, locateExecutable, searchedLocations },
  )
  const claudeCode = new ClaudeCodeAgentRuntime(
    join(layout.files, 'runtime', 'claude-code'),
    sessions.runs,
    options.claudeCode ?? {},
  )
  const codex = new CodexAgentRuntime(join(layout.files, 'runtime', 'codex'), sessions.runs, options.codex ?? {})
  const cliStates = new Map<string, { available: boolean; models: Set<string> }>()
  for (const runtime of [claudeCode, codex]) cliStates.set(runtime.name, { available: false, models: new Set() })
  const onAvailability = (name: string, available: boolean) => {
    const entry = cliStates.get(name)
    if (entry) entry.available = available
  }
  const onModels = (name: string, ids: readonly string[]) => {
    const entry = cliStates.get(name)
    if (entry) entry.models = new Set(ids)
  }
  const trackedClaudeCode = observeRuntime(claudeCode, onAvailability, onModels)
  const trackedCodex = observeRuntime(codex, onAvailability, onModels)
  const initialAvailability = await openCode.availability()
  const existingChats = await sessions.chats.list()
  const activeOwnerKeys = existingChats.map(chat => `chat:${chat.sessionId}`)
  const runtimes = createRuntimeRegistry(openCode.name, [openCode, trackedClaudeCode, trackedCodex])
  for (const runtime of runtimes.list()) {
    if (runtime.sweepOrphanOwnerDirs) await runtime.sweepOrphanOwnerDirs(activeOwnerKeys)
  }
  // CLI probes run in the background so Host startup never waits on slow subscription CLIs.
  const cliWarmup = Promise.allSettled([
    trackedClaudeCode.availability(),
    trackedClaudeCode.listModels?.(),
    trackedCodex.availability(),
    trackedCodex.listModels?.(),
  ])
  const prepareRuntime = async (runtimeId?: string): Promise<void> => {
    if (runtimeId !== 'claude-code' && runtimeId !== 'codex') return
    await cliWarmup
  }
  const closeRuntimes = (): void => {
    claudeCode.close()
    codex.close()
  }
  const selectableModel = (selection: ModelSelection | undefined): boolean => {
    if (!selection) return false
    if (selection.runtimeId === 'claude-code' || selection.runtimeId === 'codex') {
      const entry = cliStates.get(selection.runtimeId)
      return !!entry && entry.available && entry.models.has(selection.model)
    }
    return providers.selectable(selection)
  }
  const defaultRuntime = () => {
    const runtime = runtimes.get()
    if (!runtime) throw new Error('Runtime registry has no default runtime')
    return runtime
  }
  let research: ResearchService | undefined
  const settings = new SettingsService(settingsStore, {
    providers,
    readResearch: () => {
      if (!research) throw new Error('Research service not initialized')
      return research.settings()
    },
    runtimeAvailability: () => defaultRuntime().availability(),
    rescanRuntime: () => defaultRuntime().rescan?.() ?? defaultRuntime().availability(),
    runtimes,
    readMcpSummary: () => {
      const summary = mcp.summary()
      return {
        configuredCount: summary.servers,
        enabledCount: summary.enabled,
        version: summary.version,
      }
    },
  })
  settingsHolder.current = settings
  const chatModels = {
    lastSelection: () => settings.resolveInitialSelection(selectableModel),
    resolveInitialSelection: () => settings.resolveInitialSelection(selectableModel),
    selectable: selectableModel,
    rememberSelection: (selection: ModelSelection) => settings.rememberSelection(selection),
  }
  const chatRuns = {
    activeFor: (owner: { readonly kind: 'chat'; readonly id: string }) => sessions.runs.activeFor(owner),
    activities: (owner: { readonly kind: 'chat'; readonly id: string }) => sessions.runs.activities(owner),
    list: (owner: { readonly kind: 'chat'; readonly id: string }) => sessions.runs.list(owner),
    activeStatus: (owner: { readonly kind: 'chat'; readonly id: string }) => sessions.runs.activeStatus(owner),
    queuedCount: (owner: { readonly kind: 'chat'; readonly id: string }) => sessions.runs.queuedCount(owner),
    unbind: (ownerKey: string) => sessions.runs.unbind(ownerKey),
    listSessionGrants: (sessionId: string) => sessions.runs.listSessionGrants(sessionId),
    revokeSessionGrant: (sessionId: string, grantId: string) => sessions.runs.revokeSessionGrant(sessionId, grantId),
    stopAndWaitIdle: (owner: { readonly kind: 'chat'; readonly id: string }) =>
      late.runs?.stopAndWaitIdle(owner) ?? Promise.resolve(),
  }
  const chats = new ChatService(
    sessions.chats,
    chatRuns,
    registry,
    chatModels,
    chatMarks(decks, drafts),
    {
      deck: {
        deleteChat: sessionId => {
          if (!late.deck) throw new Error('Deck cleanup is unavailable')
          late.deck.deleteChat(sessionId)
        },
      },
      attachments: {
        prepareDeleteChat: async sessionId => (late.inputs ? late.inputs.prepareDeleteChat(sessionId) : []),
        finishDeleteChat: async (sessionId, attachmentIds) => {
          if (late.inputs) {
            await late.inputs.finishDeleteChat(sessionId, attachmentIds)
            return
          }
          drafts.delete(sessionId)
        },
        restoreDeleteChat: sessionId => {
          late.inputs?.restoreDeleteChat(sessionId)
        },
      },
      runtimes: runtimes.list().map(runtime => ({
        name: runtime.name,
        deleteOwnerData: async (ownerKey: string) => {
          if (runtime.deleteOwnerData) await runtime.deleteOwnerData(ownerKey)
        },
      })),
      reportFailure: (sessionId, target, error, runtimeName) => {
        const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
        const label = runtimeName === undefined ? target : `${target} (${runtimeName})`
        diagnosticsLog.error('cleanup', `Chat ${label} cleanup failed for ${sessionId}`, detail)
      },
    },
    prepareRuntime,
  )

  research = new ResearchService(
    researchStore,
    credentials,
    chats,
    sessions.runs,
    options.researchAccess ? options.researchAccess.key : process.env.TAVILY_API_KEY,
    new TavilyClient(options.researchAccess?.fetch),
    version => {
      changeFeed.publish({ topic: 'preferences', key: 'host', version })
      refreshStoredSecrets()
    },
    {
      readAllowedLocalHosts: () => settings.allowedLocalHosts(),
      ...(options.researchAccess?.fetch ? { fetch: options.researchAccess.fetch } : {}),
    },
  )

  const liveSecrets = async (): Promise<readonly (string | undefined)[]> => {
    const values: (string | undefined)[] = [
      options.researchAccess ? options.researchAccess.key : process.env.TAVILY_API_KEY,
    ]
    for (const connection of options.connections ?? []) {
      if (connection.apiKeyEnv) values.push(process.env[connection.apiKeyEnv])
    }
    const references = new Set<string>()
    for (const row of providerStore.rows()) {
      try {
        const reference = credentialReference(JSON.parse(row.payload))
        if (reference) references.add(reference)
      } catch {
        // A damaged row cannot contribute a credential reference.
      }
    }
    const researchPayload = researchStore.read()
    if (researchPayload !== undefined) {
      try {
        const reference = credentialReference(JSON.parse(researchPayload))
        if (reference) references.add(reference)
      } catch {
        // A damaged research row cannot contribute a credential reference.
      }
    }
    for (const reference of mcp.liveSecretRefs()) references.add(reference)
    const referenceList = [...references]
    if (referenceList.length > 0) {
      if (credentials.readMany) {
        try {
          const secrets = await credentials.readMany(referenceList)
          for (const reference of referenceList) {
            const secret = secrets.get(reference)
            if (secret !== undefined) values.push(secret)
          }
        } catch {
          for (const reference of referenceList) {
            try {
              values.push(await credentials.read(reference))
            } catch {
              // An unreadable credential cannot be registered as a live secret.
            }
          }
        }
      } else {
        for (const reference of referenceList) {
          try {
            values.push(await credentials.read(reference))
          } catch {
            // An unreadable credential cannot be registered as a live secret.
          }
        }
      }
    }
    return values
  }
  refreshStoredSecrets = () => {
    void liveSecrets()
      .then(secrets => diagnosticsLog.registerSecrets(secrets))
      .catch(() => {})
  }
  diagnosticsLog.registerSecrets(await liveSecrets())
  diagnosticsLog.push(
    initialAvailability.available ? 'info' : 'warn',
    'runtime',
    initialAvailability.available ? 'Runtime is available' : 'Runtime is unavailable',
    initialAvailability.available ? undefined : initialAvailability.code,
  )

  const diagnostics = new DiagnosticsService(diagnosticsLog, {
    dataRoot: layout.root,
    readSettingsSummary: () => {
      const preferences = settings.preferences()
      return {
        providers: providers.providerSettings().map(provider => ({
          id: provider.id,
          protocol: provider.protocol,
          modelCount: provider.models.length,
          hasKey: provider.hasKey,
          keyAvailable: provider.keyAvailable,
          builtIn: provider.builtIn,
        })),
        ...(research ? { research: research.settings() } : {}),
        preferences: {
          theme: preferences.theme,
          background: preferences.background,
          sendKey: preferences.sendKey ?? 'enter',
          notifications: preferences.notifications ?? { desktop: false, sound: false },
          onboardingDismissed: preferences.onboardingDismissed === true,
          defaultModel: preferences.defaultModel
            ? { provider: preferences.defaultModel.provider, model: preferences.defaultModel.model }
            : null,
        },
        persistentKeys: providers.persistentKeys,
        providersVersion: providers.version(),
        preferencesVersion: settings.preferencesVersion(),
        builtInsCount: providers.builtIns.length,
      }
    },
    readWorkspacesSummary: async () => {
      const workspaces = await registry.list()
      return {
        workspaces: workspaces.map(workspace => ({
          id: workspace.id,
          name: workspace.name,
          folderStatus: workspace.folderStatus,
        })),
      }
    },
    readRuntimeAvailability: () => defaultRuntime().availability(),
    liveSecrets,
  })

  const images = new WebImageResearch(
    research,
    commonsImages,
    new AttachmentParser(),
    new PublicImageReader(options.imageAccess?.fetch, options.imageAccess?.resolve),
  )
  const inputs = new AttachmentService(
    chats,
    sessions.attachments,
    drafts,
    attachments,
    new AttachmentParser(),
    attachmentLimits,
  )
  late.inputs = inputs
  return {
    chats,
    providers,
    runtimes,
    research,
    images,
    inputs,
    settings,
    diagnostics,
    mcp,
    selectableModel,
    prepareRuntime,
    closeRuntimes,
    ...(options.generationRuntime ? { generationRuntime: options.generationRuntime } : {}),
  }
}

function chatMarks(decks: DeckStore, drafts: SqliteDraftStore): ChatMarks {
  return {
    hasSlides: id => decks.snapshot(id).slides.some(slide => slide.revision > 0),
    hasDraft: id => drafts.hasDraft(id),
  }
}

function readSlideNodeText(document: SlideDocument, nodeId: string, subPath: string | undefined): string | undefined {
  if (nodeId === '__title') return subPath === undefined ? document.title : undefined
  const node = document.nodes.find(item => item.id === nodeId)
  if (!node) return undefined
  if (node.kind === 'subtitle' || node.kind === 'lead' || node.kind === 'text' || node.kind === 'source-note')
    return subPath === undefined ? node.text : undefined
  if (node.kind === 'bullets') {
    if (subPath === undefined) return node.items.join('\n')
    if (!subPath.startsWith('items.')) return undefined
    const index = Number(subPath.slice('items.'.length))
    return Number.isSafeInteger(index) ? node.items[index] : undefined
  }
  if (node.kind === 'columns') {
    if (subPath === undefined) return node.columns.map(column => column.bullets.join('\n')).join('\n')
    if (!subPath.startsWith('columns.')) return undefined
    const index = Number(subPath.slice('columns.'.length))
    return Number.isSafeInteger(index) ? node.columns[index]?.bullets.join('\n') : undefined
  }
  if (node.kind === 'metrics') {
    if (subPath === undefined) return node.items.map(item => `${item.value} ${item.label}`).join('\n')
    const match = /^items\.(\d+)\.(value|label)$/.exec(subPath)
    if (!match) return undefined
    const item = node.items[Number(match[1])]
    if (!item) return undefined
    return match[2] === 'value' ? item.value : item.label
  }
  if (node.kind === 'image') return subPath === undefined || subPath === 'caption' ? (node.caption ?? '') : undefined
  return undefined
}

const waveThreeFailureMessages: Readonly<Record<string, string>> = {
  PLAN_MODE_READ_ONLY:
    'Plan mode is read-only. Analyze the request without modifying slides or calling mutating tools.',
  SESSION_GRANT_NOT_FOUND: 'The chat permission was not found.',
  WORKSPACE_LINKED_FOLDER_LIMIT: 'A workspace can link at most 10 folders.',
  WORKSPACE_LINKED_FOLDER_DUPLICATE: 'The workspace already uses this folder.',
  WORKSPACE_LINKED_FOLDER_NOT_FOUND: 'The linked folder was not found.',
  WORKSPACE_GRANT_NOT_FOUND: 'The workspace permission was not found.',
  MCP_INVALID_CONFIG: 'The MCP server settings are not valid.',
  MCP_SERVER_NOT_FOUND: 'The MCP server was not found.',
  MCP_SERVER_LIMIT_EXCEEDED: 'DeckAgent can keep at most 20 MCP servers.',
  MCP_STALE: 'The MCP server settings changed. Reload them and try again.',
  MCP_STORAGE: 'The MCP server settings could not be saved.',
  MCP_CREDENTIAL_UNAVAILABLE: 'The MCP server secret cannot be read on this computer account.',
  MCP_CREDENTIAL_STORE_UNAVAILABLE: 'This computer has no supported protected credential store.',
  MCP_CONNECTION_FAILED: 'DeckAgent could not connect to the MCP server.',
  MCP_AUTH_REQUIRED: 'The MCP server needs authorization.',
  MCP_TIMEOUT: 'The MCP server did not answer in time.',
  MCP_TOOL_FAILED: 'The external MCP tool call failed.',
  MCP_OAUTH_UNAVAILABLE: 'OAuth is not available for this MCP server.',
  MCP_OAUTH_INVALID_STATE: 'The MCP authorization expired or is invalid. Start authorization again.',
  MCP_OAUTH_FAILED: 'The MCP authorization did not complete.',
  URL_INVALID: 'The web address is not a valid public HTTPS URL.',
  URL_BLOCKED: 'The web address points to a blocked network location.',
  URL_REDIRECT_LIMIT: 'The web page redirects too many times.',
  URL_TIMEOUT: 'The web page did not answer in time.',
  URL_TOO_LARGE: 'The web page is larger than the supported limit.',
  URL_UNSUPPORTED_TYPE: 'The web page type is not supported.',
  URL_FETCH_FAILED: 'The web page could not be read.',
  URL_HTTP_ERROR: 'The web page returned an error response.',
}

function applicationFailureMessage(code: string): string | undefined {
  return waveThreeFailureMessages[code] ?? deckFailureMessage(code)
}

function createHostOptions(
  layout: StorageLayout,
  options: LocalWebOptions,
  storage: StorageLayer,
  runtime: RuntimeLayer,
  attachments: AttachmentFileStore,
  assets: NonNullable<HostOptions['assets']>,
  changeFeed: ChangeFeed,
  renderer: ArtifactRenderer,
  late: LateRuntimePorts,
): StartHostOptions {
  if (!contractSync) throw new Error('Contract sync failed')
  const { sessions, decks, registry } = storage
  const chats = runtime.chats
  const mcp = runtime.mcp
  const agentRuntime = runtime.runtimes.get()
  if (!agentRuntime) throw new Error('Runtime registry has no default runtime')
  const sourceParser = new AttachmentParser()
  const webFetcher = createWebFetcher({
    ...(options.urlFetch?.fetch === undefined ? {} : { fetch: options.urlFetch.fetch }),
    ...(options.urlFetch?.resolve === undefined ? {} : { resolve: options.urlFetch.resolve }),
    parser: sourceParser,
  })
  const sourceOptions = {
    chats,
    attachmentRecords: sessions.attachments,
    runs: sessions.runs,
    registry,
    dataRoot: layout.root,
    home: options.home ?? homedir(),
    attachments,
    parser: sourceParser,
    webFetcher,
  }
  const workspaceChatIds = async (workspaceId: string) =>
    (await sessions.chats.list()).filter(chat => chat.workspaceId === workspaceId).map(chat => chat.sessionId)
  const unbindWorkspaceChats = (sessionIds: readonly string[]) => {
    for (const sessionId of sessionIds) sessions.runs.unbind(`chat:${sessionId}`)
  }
  const moveWorkspaceChatsToDefault = async (workspaceId: string) => {
    const sessionIds = await workspaceChatIds(workspaceId)
    await chats.moveToDefault(workspaceId)
    unbindWorkspaceChats(sessionIds)
  }
  const workspaceChats: WorkspaceChats = {
    activeRequestSessionId: workspaceId => chats.activeRequestSessionId(workspaceId),
    moveToDefault: moveWorkspaceChatsToDefault,
    moveToWorkspace: async (fromWorkspaceId, toWorkspaceId) => {
      const sessionIds = await workspaceChatIds(fromWorkspaceId)
      await chats.moveToWorkspace(fromWorkspaceId, toWorkspaceId)
      unbindWorkspaceChats(sessionIds)
    },
    deleteWorkspaceChats: async workspaceId => {
      const sessionIds = await workspaceChatIds(workspaceId)
      await chats.deleteWorkspaceChats(workspaceId)
      unbindWorkspaceChats(sessionIds)
    },
  }
  const workspaceFileReads: WorkspaceFileReads = {
    readByAgent: async workspaceId => {
      const labels = new Set<string>()
      for (const chat of await sessions.chats.list()) {
        if (chat.workspaceId !== workspaceId) continue
        for (const item of sessions.runs.sourceCatalogue(chat.sessionId)) {
          if (item.kind === 'project-file') labels.add(item.label.replaceAll('\\', '/'))
        }
      }
      return [...labels]
    },
  }
  const workspaceService = new WorkspaceService(registry, workspaceChats, {
    picker: createWindowsFolderPicker(),
  })
  const workspaceFiles = new WorkspaceFileService(registry, createWorkspaceFileAccess(sourceParser), workspaceFileReads)
  const sourceToolsContribution = {
    name: 'source-tools',
    async contribute(context: PreparationContext) {
      const research = await runtime.research.prepare(context.grants.publicResearch)
      return createSourceToolsContribution({ ...sourceOptions, research }).contribute(context)
    },
  }
  const chatWorkspaceId = async (sessionId: string): Promise<string | undefined> =>
    (await sessions.chats.getInfo(sessionId))?.workspaceId
  const grantHooks: RunGrantHooks = {
    isGranted: async (owner, step) => {
      if (!step.scopeKey) return false
      if (sessions.runs.hasSessionGrant(owner.id, step.operation, step.scopeKey)) return true
      const workspaceId = await chatWorkspaceId(owner.id)
      return workspaceId !== undefined && workspaceService.hasGrant(workspaceId, step.operation, step.scopeKey)
    },
    recordGrant: async (owner, step, decision) => {
      if (decision === 'allow-chat') {
        if (!step.scopeKey) throw new ChatError('INVALID_REQUEST')
        sessions.runs.addSessionGrant(owner.id, step.operation, step.scopeKey)
        return
      }
      const workspaceId = await chatWorkspaceId(owner.id)
      if (decision === 'allow-workspace') {
        if (!step.scopeKey || workspaceId === undefined) throw new ChatError('INVALID_REQUEST')
        workspaceService.addGrant(workspaceId, step.operation, step.scopeKey)
        return
      }
      const folderPath = step.operation === 'read-file' ? step.metadata?.folderPath : undefined
      if (folderPath === undefined || workspaceId === undefined) throw new ChatError('INVALID_REQUEST')
      try {
        await workspaceService.addLinkedFolder(workspaceId, folderPath)
      } catch (error) {
        if (error instanceof WorkspaceError && error.code === 'WORKSPACE_FOLDER_REFUSED')
          throw new WorkspaceError(error.code, error.message, error.detail, 403)
        throw error
      }
    },
  }
  const overrideSelections = new Set<string>()
  let requests: ChatRequestService | undefined
  const runs = new RunController({
    store: sessions.runs,
    admit: (input, persist) => runtime.inputs.admitDraft({ ...input, sessionId: input.owner.id }, persist),
    enqueue: (input, persist) => {
      const draftInput = { ...input, sessionId: input.owner.id }
      return runtime.inputs.admitDraft(draftInput, () => persist(input))
    },
    onOwnerIdle: owner => requests?.drainNextQueued(owner.id) ?? Promise.resolve(),
    secrets: () => [options.researchAccess ? options.researchAccess.key : process.env.TAVILY_API_KEY],
    runtimes: runtime.runtimes,
    budget: options.budget ?? { modelCalls: 60, outputTokens: 200_000 },
    providers: {
      resolve: async selected => {
        if (selected.runtimeId === 'claude-code' || selected.runtimeId === 'codex') {
          return {
            provider: selected.runtimeId,
            protocol: 'chat-completions',
            baseUrl: 'http://127.0.0.1',
            model: selected.model,
            auth: { kind: 'cli-native' },
            ...(selected.reasoningEffort === undefined ? {} : { reasoningEffort: selected.reasoningEffort }),
          }
        }
        if (
          runtime.generationRuntime &&
          overrideSelections.has(JSON.stringify(selected)) &&
          !runtime.providers.selectable(selected)
        )
          return { ...selected, protocol: 'chat-completions', baseUrl: 'http://127.0.0.1' }
        return runtime.providers.runSettings(selected)
      },
    },
    contributions: [
      createConversationContribution(id => sessions.chats.read(id)),
      sourceToolsContribution,
      createMcpContribution(mcp),
    ],
    hasTools: true,
    grants: grantHooks,
  })
  late.runs = runs
  const deck = new DeckService({
    decks,
    chats,
    attachments: runtime.inputs,
    runs: sessions.runs,
    runStarter: runs,
    imageResearch: runtime.images,
    renderer,
    sourceTools: {
      prepare: async (sessionId, sourceKinds, publicResearch) =>
        prepareSourceTools({
          ...sourceOptions,
          sessionId,
          sourceKinds,
          research: await runtime.research.prepare(publicResearch),
        }),
    },
    readSelection: sessionId => {
      if (!requests) throw new DeckWorkflowError('CONFIRMATION_UNAVAILABLE')
      return requests.readSelection(sessionId)
    },
    runtimeAvailability: selection => (runtime.runtimes.get(selection?.runtimeId) ?? agentRuntime).availability(),
    preflightResearch: async publicResearch => {
      await runtime.research.prepare(publicResearch)
    },
    onOverrideSelection: selection => {
      overrideSelections.add(JSON.stringify(selection))
    },
    ...(runtime.generationRuntime ? { generationRuntime: runtime.generationRuntime } : {}),
  })
  late.deck = deck
  requests = new ChatRequestService({
    chats: sessions.chats,
    providers: {
      providerSettings: () => runtime.providers.providerSettings(),
      selectable: runtime.selectableModel,
    },
    runs,
    preflightResearch: async selected => {
      await runtime.research.prepare(selected)
    },
    prepareRuntime: runtimeId => runtime.prepareRuntime(runtimeId),
    resolveEnabledMcpServerIds: requested => mcp.resolveEnabledServers(requested).map(server => server.id),
    fetchWebPage: (url, signal) => webFetcher.fetchPage(url, signal),
    deckPlanner: { prepare: (request, selected) => deck.prepareRun(request, selected) },
    continueGeneration: (sessionId, requestId, selected) =>
      deck.prepareGenerationContinuation(sessionId, requestId, selected),
    readSlideNodeText: query => {
      try {
        const slide = decks.snapshot(query.sessionId).slides.find(item => item.slideId === query.slideId)
        if (!slide || slide.revision < 1) return undefined
        const document = decks.content(query.sessionId, query.slideId, slide.revision).document
        if (!document) return undefined
        return readSlideNodeText(document, query.nodeId, query.subPath)
      } catch {
        return undefined
      }
    },
    readAttachment: (sessionId, attachmentId, signal) =>
      runtime.inputs.readPreparedForInline(sessionId, attachmentId, signal),
    previewWorkspaceFile: (workspaceId, path, signal) => workspaceFiles.preview(workspaceId, path, signal),
    listWorkspaceFolder: (workspaceId, path, signal) => workspaceFiles.list(workspaceId, path, signal),
    readSlideSummary: (sessionId, slideId) => deck.readSlideSummaryForContext(sessionId, slideId),
    discardAttachments: (sessionId, attachmentIds) => runtime.inputs.discardUnsentAttachments(sessionId, attachmentIds),
  })

  const diagnostics = runtime.diagnostics
  return {
    mapApplicationFailure: error => {
      const mapped =
        mapWorkspaceError(error) ??
        mapChatError(error) ??
        mapProviderError(error) ??
        mapAttachmentError(error) ??
        mapResearchError(error) ??
        mapDeckError(error) ??
        mapMcpError(error) ??
        mapSourceToolFailure(error) ??
        mapSettingsError(error)
      const code = mapped?.code ?? (error instanceof Error && error.name ? error.name : 'UNKNOWN_ERROR')
      const detail = error instanceof Error ? `${error.name}: ${error.message}` : undefined
      diagnostics.record('error', 'http', `Request failed: ${code}`, detail)
      return mapped
    },
    failureMessage: applicationFailureMessage,
    assets,
    spaFallback: true,
    publicCallbackPaths: ['/api/mcp/oauth/callback'],
    onClose: () => {
      diagnostics.record('info', 'host', 'Host closing')
      return closeResources([
        () => runtime.closeRuntimes(),
        () => mcp.close(),
        () => workspaceService.close(),
        () => runs.close(),
        () => sourceParser.close(),
      ])
    },
    ...(options.port === undefined ? {} : { port: options.port }),
    routes: [
      createWorkspaceRoutes(workspaceService, workspaceFiles),
      createChatRoutes(chats),
      createProviderRoutes(runtime.providers),
      createAttachmentRoutes(runtime.inputs),
      createResearchRoutes(runtime.research),
      createSettingsRoutes(runtime.settings),
      createDiagnosticsRoutes(runtime.diagnostics),
      (context: HostRouteContext) => createDeckRoutes(deck, context),
      (context: HostRouteContext) => createChatRequestRoutes(requests, runtime.inputs.maxFiles, context.streams),
      createMcpRoutes(mcp),
    ],
    changes: {
      feed: changeFeed,
      hostTopics: [
        { topic: 'workspaces', version: () => registry.version() },
        { topic: 'chats', version: () => sessions.chats.chatsVersion() },
        { topic: 'providers', version: () => runtime.providers.version() },
        { topic: 'preferences', version: () => runtime.settings.preferencesVersion() },
        { topic: 'mcp', version: () => mcp.version() },
      ],
      sessionExists: async id => !!(await sessions.chats.getInfo(id)),
      sessionTopics: [
        { topic: 'draft', version: id => runtime.inputs.draftVersion(id) },
        { topic: 'brief', version: id => storage.decks.briefHeadVersion(id) },
        { topic: 'outline', version: id => storage.decks.outlineHeadVersion(id) },
        { topic: 'deck', version: id => storage.decks.deckHeadVersion(id) },
      ],
    },
  }
}

/**
 * Composition owns startup and cleanup: Application Storage, Workspace registry, chats, decks,
 * settings, the OpenCode runtime adapter, then the Host. No model runs at startup; a request starts one OpenCode run.
 */
export async function startLocalWeb(options: LocalWebOptions = {}) {
  const layout = await prepareStorage(options.dataDir ?? resolveStorageRoot())
  const commonsImages = new CommonsImages(new AttachmentParser(), options.imageAccess?.fetch)
  const renderer = artifactRenderer(join(layout.files, 'runtime', 'artifact-check'))
  const changeFeed = createChangeFeed()
  const diagnosticsLog = new DiagnosticsLogBuffer(1_000)
  diagnosticsLog.registerSecrets([
    process.env.TAVILY_API_KEY,
    options.researchAccess ? options.researchAccess.key : undefined,
    ...(options.connections ?? []).map(connection =>
      connection.apiKeyEnv ? process.env[connection.apiKeyEnv] : undefined,
    ),
  ])
  let opened: StorageLayer | undefined
  let runtime: RuntimeLayer | undefined
  let attachments: AttachmentFileStore | undefined
  let host: Awaited<ReturnType<typeof startHost>> | undefined
  let closing: Promise<void> | undefined
  const startup: StartupState = { hostOrigin: '', allowedLocalHosts: [] }
  const closers: (() => Promise<void> | void)[] = [
    () => opened?.registry.close(),
    () => opened?.sessions.close(),
    () => opened?.settingsDb.close(),
    () => opened?.decks.close(),
    () => runtime?.closeRuntimes(),
    () => runtime?.providers.close(),
    () => runtime?.mcp.close(),
    () => runtime?.inputs.close(),
    () => runtime?.images.close(),
    () => commonsImages.close(),
    () => renderer.close(),
    () => host?.close(),
  ]

  try {
    opened = await openStorageLayer(
      layout,
      options,
      renderer,
      commonsImages,
      () => runtime?.inputs,
      changeFeed,
      () => {
        const current = opened?.settingsStore.preferences().allowedLocalHosts ?? []
        startup.allowedLocalHosts.splice(0, startup.allowedLocalHosts.length, ...current)
      },
    )
    diagnosticsLog.info('storage', 'Application storage opened')
    const storage = opened
    const drafts = new SqliteDraftStore(storage.sessions.db, (key, version) =>
      changeFeed.publish({ topic: 'draft', key, version }),
    )
    const credentials = options.credentials ?? defaultCredentialStore(layout.root)
    attachments = await AttachmentFileStore.open(layout.files, storage.sessions.attachments, drafts)
    const late: LateRuntimePorts = {}
    runtime = await createRuntimeLayer(
      layout,
      options,
      storage,
      commonsImages,
      attachments,
      drafts,
      credentials,
      changeFeed,
      late,
      diagnosticsLog,
      startup,
    )
    const assets = await loadWebDistAssets(fileURLToPath(new URL('../../web/dist', import.meta.url)), () =>
      storage.settingsStore.preferences(),
    )
    host = await startHost(
      createHostOptions(layout, options, storage, runtime, attachments, assets, changeFeed, renderer, late),
    )
    startup.hostOrigin = host.origin
    runtime.diagnostics.record('info', 'host', 'Host started')
    return {
      origin: host.origin,
      token: host.token,
      /** Application Storage root actually in use (canonical). */
      dataDir: layout.root,
      close(): Promise<void> {
        closing ??= closeResources(closers.toReversed())
        return closing
      },
    }
  } catch (error) {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : 'Unknown startup error'
    diagnosticsLog.error('host', 'Host startup failed', detail)
    await closeResources(closers.toReversed())
    throw error
  }
}
