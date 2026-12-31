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
  type PreparationContext,
  type RunBudgetLimits,
  type RuntimeRegistry,
} from './runs/index.ts'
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
  createWorkspaceFileAccess,
  mapSourceToolFailure,
  prepareSourceTools,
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
  readonly generationRuntime?: GenerationRuntimeOverride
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
      settingsStore = new SqliteSettingsStore(settingsDb.db, version =>
        changeFeed.publish({ topic: 'preferences', key: 'host', version }),
      )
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
): Promise<RuntimeLayer> {
  const { sessions, settingsDb, settingsStore, decks, registry } = storage
  const initial = options.selection ? { ...options.selection } : undefined
  const providerStore = new SqliteProviderStore(settingsDb.db)
  const researchStore = new SqliteResearchStore(settingsDb.db)
  let refreshStoredSecrets: () => void = () => {}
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
  })
  await providers.load(options.connections, initial)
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
  const initialAvailability = await openCode.availability()
  const existingChats = await sessions.chats.list()
  await openCode.sweepOrphanOwnerDirs(existingChats.map(chat => `chat:${chat.sessionId}`))
  const runtimes = createRuntimeRegistry(openCode.name, [openCode])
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
    rescanRuntime: () => openCode.rescan(),
  })
  const chatRuns = {
    activeFor: (owner: { readonly kind: 'chat'; readonly id: string }) => sessions.runs.activeFor(owner),
    activities: (owner: { readonly kind: 'chat'; readonly id: string }) => sessions.runs.activities(owner),
    list: (owner: { readonly kind: 'chat'; readonly id: string }) => sessions.runs.list(owner),
    activeStatus: (owner: { readonly kind: 'chat'; readonly id: string }) => sessions.runs.activeStatus(owner),
    queuedCount: (owner: { readonly kind: 'chat'; readonly id: string }) => sessions.runs.queuedCount(owner),
    unbind: (ownerKey: string) => sessions.runs.unbind(ownerKey),
    stopAndWaitIdle: (owner: { readonly kind: 'chat'; readonly id: string }) =>
      late.runs?.stopAndWaitIdle(owner) ?? Promise.resolve(),
  }
  const chats = new ChatService(sessions.chats, chatRuns, registry, settings, chatMarks(decks, drafts), {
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
    runtime: { deleteOwnerData: ownerKey => openCode.deleteOwnerData(ownerKey) },
    reportFailure: (sessionId, target, error) => {
      const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
      diagnosticsLog.error('cleanup', `Chat ${target} cleanup failed for ${sessionId}`, detail)
    },
  })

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
    for (const reference of references) {
      try {
        values.push(await credentials.read(reference))
      } catch {
        // An unreadable credential cannot be registered as a live secret.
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
    readRuntimeAvailability: () => openCode.availability(),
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
  const agentRuntime = runtime.runtimes.get()
  if (!agentRuntime) throw new Error('Runtime registry has no default runtime')
  const sourceParser = new AttachmentParser()
  const sourceOptions = {
    chats,
    attachmentRecords: sessions.attachments,
    runs: sessions.runs,
    registry,
    dataRoot: layout.root,
    home: options.home ?? homedir(),
    attachments,
    parser: sourceParser,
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
        if (
          runtime.generationRuntime &&
          overrideSelections.has(JSON.stringify(selected)) &&
          !runtime.providers.selectable(selected)
        )
          return { ...selected, protocol: 'chat-completions', baseUrl: 'http://127.0.0.1' }
        return runtime.providers.runSettings(selected)
      },
    },
    contributions: [createConversationContribution(id => sessions.chats.read(id)), sourceToolsContribution],
    hasTools: true,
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
    runtimeAvailability: () => agentRuntime.availability(),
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
    providers: runtime.providers,
    runs,
    preflightResearch: async selected => {
      await runtime.research.prepare(selected)
    },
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
        mapSourceToolFailure(error) ??
        mapSettingsError(error)
      const code = mapped?.code ?? (error instanceof Error && error.name ? error.name : 'UNKNOWN_ERROR')
      const detail = error instanceof Error ? `${error.name}: ${error.message}` : undefined
      diagnostics.record('error', 'http', `Request failed: ${code}`, detail)
      return mapped
    },
    failureMessage: deckFailureMessage,
    assets,
    spaFallback: true,
    onClose: () => {
      diagnostics.record('info', 'host', 'Host closing')
      return closeResources([() => workspaceService.close(), () => runs.close(), () => sourceParser.close()])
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
    ],
    changes: {
      feed: changeFeed,
      hostTopics: [
        { topic: 'workspaces', version: () => registry.version() },
        { topic: 'chats', version: () => sessions.chats.chatsVersion() },
        { topic: 'providers', version: () => runtime.providers.version() },
        { topic: 'preferences', version: () => runtime.settings.preferencesVersion() },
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
  const closers: (() => Promise<void> | void)[] = [
    () => opened?.registry.close(),
    () => opened?.sessions.close(),
    () => opened?.settingsDb.close(),
    () => opened?.decks.close(),
    () => runtime?.providers.close(),
    () => runtime?.inputs.close(),
    () => runtime?.images.close(),
    () => commonsImages.close(),
    () => renderer.close(),
    () => host?.close(),
  ]

  try {
    opened = await openStorageLayer(layout, options, renderer, commonsImages, () => runtime?.inputs, changeFeed)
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
    )
    const assets = await loadWebDistAssets(fileURLToPath(new URL('../../web/dist', import.meta.url)), () =>
      storage.settingsStore.preferences(),
    )
    host = await startHost(
      createHostOptions(layout, options, storage, runtime, attachments, assets, changeFeed, renderer, late),
    )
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
