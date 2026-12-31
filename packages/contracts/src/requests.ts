import type { InterviewTopic } from './brief.ts'
import type { MarkedSlideRegion } from '@deckagent/presentation-document'
import type { ConfirmationReceipt } from './deck.ts'

export const reasoningEfforts = ['default', 'off', 'minimal', 'low', 'medium', 'high', 'xhigh'] as const

export type ReasoningEffort = (typeof reasoningEfforts)[number]

export interface ModelSelection {
  readonly runtimeId?: string
  readonly provider: string
  readonly model: string
  readonly reasoningEffort?: ReasoningEffort
}

export const composerModes = ['chat', 'deck', 'plan', 'research'] as const

export type ComposerMode = (typeof composerModes)[number]

export const permissionModes = ['ask', 'auto-read'] as const

export type PermissionMode = (typeof permissionModes)[number]

export const approvalOperations = ['read-file', 'mcp-tool-call', 'web-fetch'] as const

export type ApprovalOperation = (typeof approvalOperations)[number]

export const approvalDecisions = ['allow-once', 'allow-chat', 'allow-workspace', 'link-folder', 'refuse'] as const

export type ApprovalDecision = (typeof approvalDecisions)[number]

export const researchSourceProviders = ['tavily', 'brave', 'exa', 'searxng', 'web-fetch'] as const

export type ResearchSourceProvider = (typeof researchSourceProviders)[number]

export type ContextRef =
  | { readonly kind: 'workspace-file'; readonly path: string; readonly label?: string }
  | { readonly kind: 'workspace-folder'; readonly path: string; readonly label?: string }
  | { readonly kind: 'attachment'; readonly attachmentId: string; readonly label?: string }
  | { readonly kind: 'slide'; readonly slideId: string; readonly label?: string }
  | { readonly kind: 'url'; readonly url: string; readonly label?: string }

/** A generic chat request (B02). Generation entries arrive with their own builds. */
export interface AgentRequest {
  /** Explicit user request to finish an existing incomplete deck, without another confirmation. */
  readonly continueDeck?: true
  readonly deck?: DeckRequest
  readonly publicResearch?: boolean
  readonly sessionId: string
  readonly input: string
  readonly attachmentIds?: readonly string[]
  readonly draftRevision?: number
  readonly markedRegions?: readonly MarkedSlideRegion[]
  readonly contextRefs?: readonly ContextRef[]
  readonly mode?: ComposerMode
  readonly mcpServerIds?: readonly string[]
  /** The failed or interrupted request whose ready attachments this request reuses. */
  readonly retryOfRequestId?: string
}

/** The interview topics that the user can answer by a selection. Sources, images and format use their own choices. */
export type AnswerTopic = Extract<
  InterviewTopic,
  'topic' | 'audience' | 'duration' | 'purpose' | 'language' | 'template' | 'design-system'
>

/** An answer that the user selected in the interview card, not typed text. */
export interface InterviewAnswer {
  readonly topic: AnswerTopic
  readonly value: string
}

export interface DeckRequest {
  readonly action: 'collect' | 'skip' | 'revise' | 'question' | 'clarify' | 'restore'
  readonly expectedBriefVersion: number
  readonly expectedOutline: { readonly outlineId: string; readonly version: number } | null
  readonly restoreOutlineId?: string
  readonly formatChoice?: 'html'
  readonly imageChoice?: 'none' | 'attachments' | 'public-research'
  readonly imageProviderChoice?: 'tavily' | 'commons'
  readonly sourceChoice?: {
    readonly material: boolean
    readonly modelKnowledge: boolean
    readonly publicResearch: boolean
  }
  /** Selected interview answers. Only a `collect` request carries them, each topic at most once. */
  readonly answers?: readonly InterviewAnswer[]
}

/** Safe history projection, independent of private managed-file metadata. */
export interface AttachmentView {
  readonly attachmentId: string
  readonly name: string
  readonly state: 'preparing' | 'ready' | 'rejected'
  readonly byteSize: number
  readonly detectedType?: string
  readonly rejectionCode?: string
  readonly preparation?: {
    readonly parserVersion: string
    readonly capabilities: readonly string[]
    readonly completeness: 'complete' | 'partial'
    readonly omitted: readonly { readonly code: string; readonly entry?: string }[]
  }
  readonly source?: {
    readonly sourceId: string
    readonly version: number
    readonly kind: 'attachment'
    readonly label: string
  }
}

export interface ApprovalMetadata {
  readonly folderPath?: string
  readonly serverId?: string
  readonly toolName?: string
  readonly readOnlyHint?: boolean
  readonly url?: string
  readonly host?: string
}

export interface ApprovalView {
  readonly approvalId: string
  readonly requestId: string
  readonly operation: ApprovalOperation
  readonly target: string
  readonly reason: string
  readonly state: 'pending' | 'allowed' | 'refused' | 'cancelled'
  readonly metadata?: ApprovalMetadata
  readonly decisionScope?: Exclude<ApprovalDecision, 'refuse'>
  readonly guidance?: string
}

export interface ApprovalDecisionBody {
  readonly decision: ApprovalDecision
  readonly guidance?: string
}

export interface SessionGrantView {
  readonly id: string
  readonly operation: ApprovalOperation
  readonly scopeKey: string
  readonly createdAt: string
}

/**
 * Request lifecycle decided by the Host (ADR-0004). `active` and `waiting_approval` hold the chat's one active slot;
 * `queued` waits outside that slot.
 */
export type RequestStatus =
  | 'queued'
  | 'active'
  | 'waiting_approval'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'stopped'
  | 'interrupted'

export type ActivityStatus = 'running' | 'completed' | 'failed' | 'stopped'
export type TerminalStatus = 'paused' | 'completed' | 'failed' | 'stopped' | 'interrupted'

export interface QueuedRequestView {
  readonly requestId: string
  readonly sessionId: string
  readonly input: string
  readonly queueOrder: number
  readonly createdAt: string
  readonly attachmentIds?: readonly string[]
  readonly markedRegions?: readonly MarkedSlideRegion[]
  readonly contextRefs?: readonly ContextRef[]
  readonly publicResearch?: boolean
  readonly mode?: ComposerMode
  readonly mcpServerIds?: readonly string[]
}

export interface QueueListResponse {
  readonly sessionId: string
  readonly items: readonly QueuedRequestView[]
}

export interface QueueUpdateBody {
  readonly input: string
}

export interface QueueReorderBody {
  readonly requestIds: readonly string[]
}

export const runStopReasons = ['step-limit', 'budget-exceeded'] as const

export type RunStopReason = (typeof runStopReasons)[number]

export interface RunUsageView {
  readonly modelCalls: number
  readonly inputTokens?: number
  readonly outputTokens?: number
  readonly contextWindow?: number
}

export interface RunErrorDetail {
  readonly httpStatus?: number
  readonly errorType?: string
  readonly stderrTail?: string
  readonly retryable?: boolean
}

/** Sanitized product events. Raw runtime output, provider errors and credentials never become an event. */
export type RequestEventBody =
  | {
      readonly kind: 'status'
      readonly status: RequestStatus
      readonly errorCode?: string
      readonly stopReason?: RunStopReason
      readonly errorDetail?: RunErrorDetail
    }
  | {
      readonly kind: 'activity'
      readonly id: string
      readonly label: string
      readonly type: 'model' | 'tool'
      readonly status: ActivityStatus
      readonly startedAt?: string
      readonly endedAt?: string
      readonly summary?: string
      readonly inputPreview?: string
      readonly outputPreview?: string
      readonly errorDetail?: string
    }
  | { readonly kind: 'thinking'; readonly part: string; readonly text: string }
  | { readonly kind: 'usage'; readonly usage: RunUsageView }
  | { readonly kind: 'text'; readonly part: string; readonly text: string }
  | {
      readonly kind: 'notice'
      readonly code: string
      readonly detail?: Readonly<Record<string, string | number | boolean>>
    }
  | { readonly kind: 'approval'; readonly approval: ApprovalView }

export type RequestEvent = RequestEventBody & {
  readonly requestId: string
  /** Monotonic within the request; the reconnect cursor. */
  readonly sequence: number
  readonly timestamp: string
}

/** Current state of one request, read from saved records. `sequence` is the newest saved event. */
export interface RequestSnapshot {
  readonly requestId: string
  readonly sessionId: string
  readonly status: RequestStatus
  readonly errorCode?: string
  readonly stopReason?: RunStopReason
  readonly errorDetail?: RunErrorDetail
  readonly usage?: RunUsageView
  /** Assistant text saved so far. */
  readonly text: string
  readonly sequence: number
  readonly pendingApproval?: ApprovalView | null
}

export interface StoredRequest {
  readonly publicResearch?: boolean
  readonly requestId: string
  readonly sessionId: string
  readonly status: RequestStatus
  readonly selection: ModelSelection
  /** Index of the request's user message in the public history. */
  readonly historyStart: number
  readonly startedAt: string
  readonly endedAt?: string
  readonly errorCode?: string
  readonly stopReason?: RunStopReason
  readonly errorDetail?: RunErrorDetail
  readonly usage?: RunUsageView
  readonly lastSequence: number
  /** FR-079: the conversation before this request was summarized for the model; the summary starts here. */
  readonly summarized?: true
}

export interface StoredActivity {
  readonly requestId: string
  readonly sequence: number
  readonly id: string
  readonly label: string
  readonly type: 'model' | 'tool'
  readonly status: ActivityStatus
  readonly startedAt?: string
  readonly endedAt?: string
  readonly summary?: string
  readonly inputPreview?: string
  readonly outputPreview?: string
  readonly errorDetail?: string
}

/** Browser projection deliberately excludes provider protocol metadata and tool arguments. */
export interface HistoryMessage {
  readonly role: 'user' | 'assistant' | 'tool'
  readonly content: string
  /** An assistant reply of a request that did not finish: the part saved before it ended. */
  readonly interrupted?: true
  /** Optional tool identity for matching output to its Activity; no tool arguments. */
  readonly toolCallId?: string
  readonly name?: string
  readonly isError?: boolean
  readonly attachments?: readonly AttachmentView[]
  readonly markedRegions?: readonly MarkedSlideRegion[]
}

export interface ConfirmationResult {
  readonly receipt: ConfirmationReceipt
  readonly request: RequestSnapshot
}
