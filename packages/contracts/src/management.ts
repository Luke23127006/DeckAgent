import type { MarkedSlideRegion } from '@deckagent/presentation-document'
import type { AttachmentView, ModelSelection, ReasoningEffort } from './requests.ts'

/** API protocols of BR-005 V-4. */
export const providerProtocols = ['chat-completions', 'responses', 'anthropic-messages', 'gemini'] as const

export type ProviderProtocol = (typeof providerProtocols)[number]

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
  | { readonly protocol: ProviderProtocol; readonly baseUrl: string; readonly key?: string; readonly model?: string }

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
  | { readonly protocol: ProviderProtocol; readonly baseUrl: string; readonly key?: string }

export interface ProviderCatalogResponse {
  readonly models: readonly ModelDescriptor[]
}

export interface WebSettings {
  readonly research?: {
    readonly provider: 'tavily'
    readonly configured: boolean
    readonly environmentKey: boolean
    readonly freeOnly: true
  }
  readonly providers: readonly ProviderSettings[]
  /** The version of the provider configurations; a provider write increases it once. */
  readonly providersVersion: number
  readonly preferencesVersion: number
  /** The credential store of this computer can keep keys. */
  readonly persistentKeys: boolean
  readonly builtIns: readonly ProviderTemplate[]
  /** Whether the Agent runtime can run requests, and why not. */
  readonly runtime: { readonly available: boolean; readonly reason?: string }
}

export interface ProviderTemplate {
  readonly id: string
  readonly displayName: string
  readonly protocol: ProviderProtocol
  readonly baseUrl: string
  /** What the user gives for this provider (BR-006). */
  readonly needs: readonly ('key' | 'baseUrl')[]
}

export interface WebSession {
  /** Derived from the first user message; absent on older Hosts. */
  readonly title?: string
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
}

export type WorkspaceFolderStatus = 'none' | 'available' | 'unreadable' | 'different-folder'

/** Browser projection of a workspace. The folder path is shown to the user who chose it, on the local Host only. */
export interface WorkspaceView {
  readonly id: string
  readonly name: string
  readonly folder: string | null
  readonly isDefault: boolean
  readonly folderStatus: WorkspaceFolderStatus
}

export interface WorkspaceList {
  readonly workspaces: readonly WorkspaceView[]
  /** The workspace in use. */
  readonly selectedId: string
  readonly version: number
}

export interface ChatDraft {
  readonly sessionId: string
  readonly text: string
  readonly attachmentIds?: readonly string[]
  readonly revision?: number
  readonly attachments?: readonly AttachmentView[]
  readonly markedRegions?: readonly MarkedSlideRegion[]
}

/** Backdrops the user can choose. `none` keeps the static gradient and runs no animation. The Browser draws each one. */
export const backgroundIds = ['none', 'koi', 'rain', 'forest', 'stars', 'sakura'] as const

export type BackgroundId = (typeof backgroundIds)[number]

/** Interface preferences kept by the Host, so they survive a change of origin (the local port is random). */
export interface WebPreferences {
  readonly theme: 'light' | 'dark' | 'system'
  /** The backdrop behind the glass window. */
  readonly background: BackgroundId
  readonly version: number
}
