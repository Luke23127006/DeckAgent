import type { MarkedSlideRegion } from '@deckagent/presentation-document'
import type {
  ApprovalOperation,
  AttachmentView,
  ComposerMode,
  ContextRef,
  ModelSelection,
  PermissionMode,
  ReasoningEffort,
} from './requests.ts'

/** API protocols of BR-005 V-4, extended with Azure in Wave 3. */
export const providerProtocols = ['chat-completions', 'responses', 'anthropic-messages', 'gemini', 'azure'] as const

export type ProviderProtocol = (typeof providerProtocols)[number]

export const searchProviderKinds = ['tavily', 'brave', 'exa', 'searxng'] as const

export type SearchProviderKind = (typeof searchProviderKinds)[number]

export const runtimeAuthStatuses = ['ok', 'missing', 'unknown', 'not-applicable'] as const

export type RuntimeAuthStatus = (typeof runtimeAuthStatuses)[number]

export interface ModelCapabilities {
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
  readonly supportsVision?: boolean
  readonly supportsReasoning?: boolean
  readonly reasoningOptions?: readonly ReasoningEffort[]
  readonly costTier?: 'free' | 'low' | 'medium' | 'high'
}

export interface ModelDescriptor {
  readonly id: string
  readonly label?: string
  readonly capabilities?: ModelCapabilities
}

export interface ProviderSettings {
  readonly id: string
  readonly displayName: string
  readonly protocol: ProviderProtocol
  readonly baseUrl: string
  readonly models: readonly string[]
  readonly modelDescriptors?: readonly ModelDescriptor[]
  /** Whether a key is saved. No part of a key is ever returned (FR-040). */
  readonly hasKey: boolean
  /** The saved key can be read on this computer and account. */
  readonly keyAvailable: boolean
  readonly builtIn: boolean
  readonly apiVersion?: string
  readonly defaultBaseUrl?: string
  readonly keyless?: boolean
}

export const providerTestKinds = [
  'ok',
  'auth_failed',
  'forbidden',
  'model_not_found',
  'rate_limited',
  'quota_exceeded',
  'network_error',
  'tls_error',
  'timeout',
  'protocol_error',
  'upstream_error',
] as const

export type ProviderTestKind = (typeof providerTestKinds)[number]

export type ProviderTestRequest =
  | { readonly providerId: string; readonly model?: string }
  | {
      readonly protocol: ProviderProtocol
      readonly baseUrl: string
      readonly apiVersion?: string
      readonly key?: string
      readonly model?: string
    }

export interface ProviderTestResponse {
  readonly ok: boolean
  readonly kind: ProviderTestKind
  readonly latencyMs: number
  readonly httpStatus?: number
  readonly resolvedModel?: string
  readonly detail?: string
}

export type ProviderCatalogRequest =
  | { readonly providerId: string }
  | {
      readonly protocol: ProviderProtocol
      readonly baseUrl: string
      readonly apiVersion?: string
      readonly key?: string
    }

export interface ProviderCatalogResponse {
  readonly models: readonly ModelDescriptor[]
}

export interface RuntimeDiagnosticDetail {
  readonly executablePath?: string
  readonly version?: string
  readonly searchedLocations?: readonly string[]
  readonly fixHint?: string
}

export interface RuntimeStatusView {
  readonly id: string
  readonly label: string
  readonly kind: 'byok' | 'cli-subscription'
  readonly available: boolean
  readonly authStatus: RuntimeAuthStatus
  readonly authHint?: string
  readonly reason?: string
  readonly detail?: RuntimeDiagnosticDetail
  readonly models?: readonly ModelDescriptor[]
}

export interface ResearchSettings {
  readonly provider: SearchProviderKind
  readonly configured: boolean
  readonly environmentKey: boolean
  readonly freeOnly: boolean
  readonly baseUrl?: string
  readonly hasKey?: boolean
}

export interface WebSettings {
  readonly research?: ResearchSettings
  readonly providers: readonly ProviderSettings[]
  /** The version of the provider configurations; a provider write increases it once. */
  readonly providersVersion: number
  readonly preferencesVersion: number
  /** The credential store of this computer can keep keys. */
  readonly persistentKeys: boolean
  readonly builtIns: readonly ProviderTemplate[]
  /** Whether the Agent runtime can run requests, and why not. */
  readonly runtime: { readonly available: boolean; readonly reason?: string; readonly detail?: RuntimeDiagnosticDetail }
  readonly runtimes?: readonly RuntimeStatusView[]
  readonly allowedLocalHosts?: readonly string[]
  readonly mcpSummary?: { readonly configuredCount: number; readonly enabledCount: number; readonly version: number }
}

export interface ProviderTemplate {
  readonly id: string
  readonly displayName: string
  readonly protocol: ProviderProtocol
  readonly baseUrl: string
  readonly apiVersion?: string
  readonly keyless?: boolean
  /** What the user gives for this provider (BR-006). */
  readonly needs: readonly ('key' | 'baseUrl' | 'apiVersion')[]
}

export const titleSources = ['auto', 'manual'] as const

export type TitleSource = (typeof titleSources)[number]

export type ActiveRequestStatus = 'active' | 'waiting_approval'

export interface WebSession {
  /** Derived from the first user message; absent on older Hosts. */
  readonly title?: string
  readonly titleSource?: TitleSource
  readonly pinnedAt?: string | null
  readonly archivedAt?: string | null
  readonly activeRequestStatus?: ActiveRequestStatus
  readonly queuedCount?: number
  /** True only when at least one slide has a published revision. */
  readonly hasSlides?: boolean
  readonly sessionId: string
  readonly createdAt: string
  readonly updatedAt: string
  readonly messageCount: number
  readonly selection?: ModelSelection
  /** The selected model was removed; the chat has no selected model (FR-065). */
  readonly removedSelection?: ModelSelection
  readonly selectable: boolean
  readonly activeRequestId?: string
  /** Workspace of the chat. Every chat belongs to one workspace. */
  readonly workspaceId: string
  /** False when the saved work of the chat cannot be read; the chat stays listed (FR-050). */
  readonly readable: boolean
  /** True while the Host keeps a non-empty draft for the chat. */
  readonly hasDraft?: boolean
  readonly permissionMode?: PermissionMode
}

export interface ChatPatchBody {
  readonly title?: string
  readonly pinned?: boolean
  readonly archived?: boolean
  readonly workspaceId?: string
  readonly permissionMode?: PermissionMode
}

export interface ChatDeleteResult {
  readonly deleted: true
  readonly sessionId: string
}

export interface ChatSearchMatch {
  readonly sessionId: string
  readonly title: string
  readonly workspaceId: string
  readonly updatedAt: string
  readonly snippets: readonly { readonly messageSequence?: number; readonly text: string }[]
}

export interface ChatSearchResponse {
  readonly matches: readonly ChatSearchMatch[]
  readonly total: number
}

export type WorkspaceFolderStatus = 'none' | 'available' | 'unreadable' | 'different-folder'

export interface WorkspaceLinkedFolderView {
  readonly id: string
  readonly folder: string
  readonly name: string
  readonly folderStatus: WorkspaceFolderStatus
  readonly addedAt: string
}

export interface WorkspaceGrantView {
  readonly id: string
  readonly operation: ApprovalOperation
  readonly scopeKey: string
  readonly createdAt: string
}

/** Browser projection of a workspace. The folder path is shown to the user who chose it, on the local Host only. */
export interface WorkspaceView {
  readonly id: string
  readonly name: string
  readonly folder: string | null
  readonly isDefault: boolean
  readonly folderStatus: WorkspaceFolderStatus
  readonly linkedFolders?: readonly WorkspaceLinkedFolderView[]
}

export interface RecentFolderView {
  readonly folder: string
  readonly name: string
  readonly lastUsedAt: string
}

export interface WorkspaceList {
  readonly workspaces: readonly WorkspaceView[]
  /** The workspace in use. */
  readonly selectedId: string
  readonly version: number
  readonly recentFolders?: readonly RecentFolderView[]
}

export const workspaceDeleteChatActions = ['move-default', 'move-workspace', 'delete-chats'] as const

export type WorkspaceDeleteChatAction = (typeof workspaceDeleteChatActions)[number]

export interface WorkspaceDeleteBody {
  readonly expectedVersion: number
  readonly chatAction?: WorkspaceDeleteChatAction
  readonly targetWorkspaceId?: string
}

export type PickFolderResponse = { readonly cancelled: true } | { readonly cancelled: false; readonly folder: string }

export interface WorkspaceFileEntry {
  readonly path: string
  readonly name: string
  readonly kind: 'file' | 'directory'
  readonly byteSize?: number
  readonly modifiedAt?: string
  readonly readByAgent?: boolean
}

export interface WorkspaceFileListBody {
  readonly path?: string
  readonly linkedFolderId?: string
}

export interface WorkspaceFileListResponse {
  readonly workspaceId: string
  readonly path: string
  readonly entries: readonly WorkspaceFileEntry[]
  readonly truncated: boolean
}

export interface WorkspaceFileSearchBody {
  readonly query: string
  readonly limit?: number
  readonly linkedFolderId?: string
}

export interface WorkspaceFileSearchResponse {
  readonly workspaceId: string
  readonly entries: readonly WorkspaceFileEntry[]
  readonly truncated: boolean
}

export interface WorkspaceFilePreviewBody {
  readonly path: string
  readonly linkedFolderId?: string
}

export interface WorkspaceFilePreviewResponse {
  readonly workspaceId: string
  readonly path: string
  readonly kind: 'text' | 'image'
  readonly contentType: string
  readonly text?: string
  readonly imageBase64?: string
  readonly truncated: boolean
  readonly omitted?: readonly string[]
}

export interface ChatDraft {
  readonly sessionId: string
  readonly text: string
  readonly attachmentIds?: readonly string[]
  readonly revision?: number
  readonly attachments?: readonly AttachmentView[]
  readonly markedRegions?: readonly MarkedSlideRegion[]
  readonly contextRefs?: readonly ContextRef[]
  readonly publicResearch?: boolean
  readonly mode?: ComposerMode
  readonly mcpServerIds?: readonly string[]
}

/** Backdrops the user can choose. `none` keeps the static gradient and runs no animation. The Browser draws each one. */
export const backgroundIds = ['none', 'koi', 'rain', 'forest', 'stars', 'sakura'] as const

export type BackgroundId = (typeof backgroundIds)[number]

export const sendKeyModes = ['enter', 'mod-enter'] as const

export type SendKeyMode = (typeof sendKeyModes)[number]

export interface NotificationPreferences {
  readonly desktop: boolean
  readonly sound: boolean
}

/** Interface preferences kept by the Host, so they survive a change of origin (the local port is random). */
export interface WebPreferences {
  readonly theme: 'light' | 'dark' | 'system'
  /** The backdrop behind the glass window. */
  readonly background: BackgroundId
  readonly sendKey?: SendKeyMode
  readonly notifications?: NotificationPreferences
  readonly defaultModel?: ModelSelection | null
  readonly utilityModel?: ModelSelection | null
  readonly allowedLocalHosts?: readonly string[]
  readonly favoriteModels?: readonly ModelSelection[]
  readonly onboardingDismissed?: boolean
  readonly version: number
}

export interface SystemInfoResponse {
  readonly appVersion: string
  readonly nodeVersion: string
  readonly platform: string
  readonly dataRoot: string
  readonly runtime: WebSettings['runtime']
  readonly storageBytes: {
    readonly databases: number
    readonly attachments: number
    readonly decks: number
    readonly runtime: number
    readonly total: number
  }
}
