import type {
  AgentRequest,
  ApprovalDecision,
  ApprovalDecisionBody,
  ApprovalMetadata,
  ApprovalOperation,
  ApprovalView,
  ComposerMode,
  ContextRef,
  MarkedSlideRegion,
  ModelDescriptor,
  ModelSelection,
  PermissionMode,
  ProviderProtocol,
  RequestEvent,
  ReasoningEffort,
  RequestEventBody,
  RequestStatus,
  RunErrorDetail,
  RunStopReason,
  RunUsageView,
  RuntimeAuthStatus,
  RuntimeDiagnosticDetail,
  TerminalStatus,
} from '@deckagent/host-contracts'

export type RunOwnerKind = 'chat'

/** Maximum number of queued turns one owner can keep at the same time. */
export const maxQueuedRequestsPerChat = 10

export const summarizedNotice = 'CONVERSATION_SUMMARIZED'

export interface RunOwner {
  readonly kind: RunOwnerKind
  readonly id: string
}

export function runOwnerKey(owner: RunOwner): string {
  return `${owner.kind}:${owner.id}`
}

export type SourceKind = 'workspace-files' | 'attachments' | 'research'

export interface RunGrants {
  readonly publicResearch: boolean
  readonly sourceKinds: readonly SourceKind[]
  readonly mode?: ComposerMode
  readonly permissionMode?: PermissionMode
  readonly mcpServerIds?: readonly string[]
  readonly webFetch?: boolean
}

export interface RunPlan {
  readonly owner: RunOwner
  /** An ID that the caller already issued, for example when the user confirms a deck. When it is missing, runs/ makes an ID. */
  readonly requestId?: string
  readonly input: string
  readonly selection: ModelSelection
  readonly grants: RunGrants
  readonly stepLimit: number | 'none'
  readonly contributions: readonly RunContribution[]
  /** A pass that does not call the runtime, for example the deck command `restore`. */
  readonly skipRuntime?: boolean
  beforeRun?(context: RunLifecycleContext): Promise<void>
  next?(result: RunResult, context?: RunLifecycleContext): Promise<RunPlan | undefined>
  finalize?(result: RunResult, context: RunLifecycleContext): Promise<RunResult>
  closingText?(status: TerminalStatus): string | undefined
}

export interface RunLifecycleContext {
  readonly owner: RunOwner
  readonly requestId: string
  readonly signal: AbortSignal
  emit(event: RunEvent): Promise<void>
}

export interface RunStartOptions {
  readonly attachmentIds?: readonly string[]
  readonly draftRevision?: number
  /** The text that the user typed, when the request text also holds selected answers. The draft check uses it. */
  readonly draftText?: string
  readonly markedRegions?: readonly MarkedSlideRegion[]
  /** The failed request whose ready attachments the new request reuses. */
  readonly retryOfRequestId?: string
  readonly onAdmitted?: () => void
  readonly runtime?: AgentRuntime
}

export interface RunSnapshot {
  readonly requestId: string
  readonly owner: RunOwner
  readonly status: RequestStatus
  readonly errorCode?: string
  readonly stopReason?: RunStopReason
  readonly errorDetail?: RunErrorDetail
  readonly usage?: RunUsageView
  readonly text: string
  readonly sequence: number
  readonly pendingApproval?: ApprovalView | null
}

export interface PreparationContext {
  readonly owner: RunOwner
  readonly requestId: string
  readonly grants: RunGrants
  readonly signal: AbortSignal
}

export interface RunContribution {
  readonly name: string
  contribute(context: PreparationContext): Promise<RunParts>
}

export interface RunParts {
  readonly instructions?: readonly string[]
  readonly tools?: ToolSet
  readonly resources?: readonly RunResource[]
}

export interface ConversationMessage {
  readonly role: 'user' | 'assistant'
  readonly content: string
  readonly unfinished?: true
  readonly attachments?: readonly { readonly attachmentId: string; readonly name: string }[]
}

export type RunResource = { readonly kind: 'conversation'; readonly messages: readonly ConversationMessage[] }

export interface ApprovalStep {
  readonly key: string
  readonly operation: ApprovalOperation
  readonly target: string
  readonly reason: string
  readonly metadata?: ApprovalMetadata
  readonly scopeKey?: string
  readonly readOnlyHint?: boolean
}

export interface ApprovalOutcome {
  readonly allowed: boolean
  readonly decision?: ApprovalDecision
  readonly guidance?: string
}

export interface ToolInputSchema {
  readonly type: 'object'
  readonly properties?: Readonly<Record<string, unknown>>
  readonly required?: readonly string[]
  readonly additionalProperties?: boolean | Readonly<Record<string, unknown>>
  readonly [keyword: string]: unknown
}

export interface ToolSchema {
  readonly name: string
  readonly description: string
  readonly inputSchema: ToolInputSchema
  readonly readOnlyHint?: boolean
}

export interface ToolResult {
  readonly isError: boolean
  readonly content: readonly (
    | { readonly type: 'text'; readonly text: string }
    | { readonly type: 'image'; readonly data: string; readonly mimeType: string }
  )[]
}

export interface ToolContext {
  readonly owner: RunOwner
  readonly requestId: string
  readonly signal: AbortSignal
  approve(step: ApprovalStep): Promise<ApprovalOutcome>
}

export interface ToolExecutor {
  execute(name: string, args: unknown, context: ToolContext): Promise<ToolResult>
}

export interface ToolSet {
  readonly context: string
  readonly manifest: string
  readonly schemas: readonly ToolSchema[]
  readonly executor: ToolExecutor
}

export interface RunTools {
  readonly context: string
  readonly manifest: string
  readonly schemas: readonly ToolSchema[]
  call(name: string, args: unknown, signal?: AbortSignal): Promise<ToolResult>
}

/** How a run authenticates to its provider: a Host-owned key or a CLI subscription runtime. */
export type ProviderAuth = { readonly kind: 'api-key'; readonly key?: string } | { readonly kind: 'cli-native' }

/** The provider settings a run is admitted with, frozen at admission (FR-042). Host-only: it holds the key. */
export interface ProviderRunSettings {
  readonly provider: string
  readonly protocol: ProviderProtocol
  readonly baseUrl: string
  readonly model: string
  readonly key?: string
  readonly auth?: ProviderAuth
  readonly apiVersion?: string
  readonly utilityProvider?: ProviderRunSettings
  readonly reasoningEffort?: ReasoningEffort
  readonly capabilities?: {
    readonly contextWindow: number
    readonly maxOutputTokens: number
    readonly supportsVision: boolean
    readonly supportsReasoning: boolean
  }
}

export interface ProviderResolver {
  resolve(selection: ModelSelection): Promise<ProviderRunSettings>
}

export interface RunInput {
  readonly owner: RunOwner
  readonly requestId: string
  readonly provider: ProviderRunSettings
  readonly instructions: readonly string[]
  readonly tools?: RunTools
  readonly resources: readonly RunResource[]
  readonly stepLimit: number | 'none'
  readonly signal: AbortSignal
  onApprovalWait(listener: (waiting: boolean) => void): () => void
}

export type RunEvent = Exclude<RequestEventBody, { readonly kind: 'status' | 'approval' }>

export interface RunUsage {
  readonly modelCalls: number
  readonly inputTokens?: number
  readonly outputTokens?: number
}

export interface RunSink {
  emit(event: RunEvent): Promise<void>
  usage(total: RunUsage): void
}

export type RunErrorCategory =
  | 'provider-auth'
  | 'provider-rate-limit'
  | 'provider-quota'
  | 'provider-network'
  | 'provider-model'
  | 'provider-other'
  | 'context-limit'
  | 'input-unsupported'
  | 'content-blocked'
  | 'timeout'
  | 'stopped'
  | 'runtime-unavailable'
  | 'runtime-config'
  | 'runtime-protocol'
  | 'runtime-incomplete'
  | 'runtime-failed'

export interface RunError {
  readonly category: RunErrorCategory
  readonly code: string
  readonly retryable?: boolean
  readonly detail?: RunErrorDetail
}

export type RunResult =
  | { readonly status: 'completed'; readonly usage: RunUsage; commit?(): void }
  | { readonly status: 'paused'; readonly reason: RunStopReason; readonly usage: RunUsage; commit?(): void }
  | { readonly status: 'failed'; readonly usage: RunUsage; readonly error: RunError; commit?(): void }

export type RuntimeAvailability =
  | { readonly available: true; readonly detail?: RuntimeDiagnosticDetail }
  | {
      readonly available: false
      readonly code: string
      readonly detail?: RuntimeDiagnosticDetail
    }

export interface RuntimeAuthProbe {
  readonly status: RuntimeAuthStatus
  readonly hint?: string
  readonly executablePath?: string
  readonly version?: string
}

export interface AgentRuntime {
  readonly name: string
  readonly kind?: 'byok' | 'cli-subscription'
  readonly label?: string
  availability(): Promise<RuntimeAvailability>
  run(input: RunInput, sink: RunSink): Promise<RunResult>
  rescan?(): Promise<RuntimeAvailability>
  authProbe?(): Promise<RuntimeAuthProbe>
  listModels?(): Promise<readonly ModelDescriptor[]>
  steer?(requestId: string, text: string): Promise<boolean>
  deleteOwnerData?(ownerKey: string): Promise<void>
  sweepOrphanOwnerDirs?(activeOwnerKeys: Iterable<string>): Promise<number>
}

export interface RunGrantHooks {
  isGranted?(owner: RunOwner, step: ApprovalStep): Promise<boolean> | boolean
  recordGrant?(
    owner: RunOwner,
    step: ApprovalStep,
    decision: Exclude<ApprovalDecision, 'allow-once' | 'refuse'>,
  ): Promise<void> | void
}

export interface RuntimeRegistry {
  readonly defaultId: string
  get(runtimeId?: string): AgentRuntime | undefined
  list(): readonly AgentRuntime[]
}

export function createRuntimeRegistry(defaultId: string, runtimes: readonly AgentRuntime[]): RuntimeRegistry {
  const byId = new Map(runtimes.map(runtime => [runtime.name, runtime] as const))
  return {
    defaultId,
    get(runtimeId) {
      return byId.get(runtimeId ?? defaultId)
    },
    list: () => [...runtimes],
  }
}

export interface RunBudgetLimits {
  readonly modelCalls?: number
  readonly inputTokens?: number
  readonly outputTokens?: number
}

export type RunBudgetReason = 'model-calls' | 'input-tokens' | 'output-tokens'

export interface RunBudgetTracker {
  record(total: RunUsage): void
  latest(): RunUsage
  exceeded(): RunBudgetReason | undefined
}

export interface RunRecord {
  readonly publicResearch?: boolean
  readonly requestId: string
  readonly owner: RunOwner
  readonly status: RequestStatus
  readonly selection: ModelSelection
  readonly historyStart: number
  readonly startedAt: string
  readonly endedAt?: string
  readonly errorCode?: string
  readonly stopReason?: RunStopReason
  readonly errorDetail?: RunErrorDetail
  readonly usage?: RunUsageView
  readonly lastSequence: number
  readonly summarized?: true
}

export interface RunFinishMeta {
  readonly stopReason?: RunStopReason
  readonly errorDetail?: RunErrorDetail
  readonly usage?: RunUsageView
}

/** The turn fields persisted while a request waits in the queue. */
export interface QueuedTurnPayload {
  readonly input: string
  readonly attachmentIds?: readonly string[]
  readonly markedRegions?: readonly MarkedSlideRegion[]
  readonly contextRefs?: readonly ContextRef[]
  readonly publicResearch?: boolean
  readonly mode?: ComposerMode
  readonly mcpServerIds?: readonly string[]
  readonly retryOfRequestId?: string
  readonly deck?: AgentRequest['deck']
  readonly continueDeck?: true
}

/** One persisted queued turn as the queue store reads it. */
export interface QueuedRunRecord {
  readonly requestId: string
  readonly owner: RunOwner
  readonly selection: ModelSelection
  readonly input: string
  readonly queueOrder: number
  readonly createdAt: string
  readonly payload: QueuedTurnPayload
}

/** The removed queued turn and the attachment rows that were unlinked from it. */
export interface RemovedQueuedRunRecord extends QueuedRunRecord {
  readonly attachmentIds: readonly string[]
}

/** The failed queued turn and the attachment rows that were unlinked from it. */
export interface FailedQueuedRunRecord {
  readonly requestId: string
  readonly attachmentIds: readonly string[]
}

const secretPatterns: readonly RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /\bsk-[A-Za-z0-9_-]{4,}/gi,
  /\btvly-[A-Za-z0-9_-]+/gi,
  /\bAIza[A-Za-z0-9_-]{20,}/g,
  /(?:"?(?:authorization|x-api-key|api[-_]?key|token|secret)"?\s*[:=]\s*)(?:(?:bearer|basic)\s+)?(?:\[REDACTED\]|"[^"]*"|'[^']*'|[^\s,;'"}\]&]+)/gi,
]

/** Shared credential redaction for logs, diagnostics, stderr and tool previews. */
export function redactSecrets(text: string, secrets: readonly (string | undefined)[], minSecretLength = 3): string {
  let redacted = text
  const values = secrets
    .filter((secret): secret is string => typeof secret === 'string' && secret.length >= minSecretLength)
    .toSorted((left, right) => right.length - left.length)
  for (const secret of values) redacted = redacted.split(secret).join('[REDACTED]')
  for (const pattern of secretPatterns) redacted = redacted.replace(pattern, '[REDACTED]')
  return redacted
}

/** Input for enqueueing one turn of an owner. */
export interface RunEnqueuePlan {
  readonly owner: RunOwner
  readonly selection: ModelSelection
  readonly input: string
  readonly attachmentIds?: readonly string[]
  readonly draftRevision?: number
  /** The text the user typed, when `input` also holds selected answers. The draft check uses it. */
  readonly draftText?: string
  readonly markedRegions?: readonly MarkedSlideRegion[]
  readonly contextRefs?: readonly ContextRef[]
  readonly publicResearch?: boolean
  readonly mode?: ComposerMode
  readonly mcpServerIds?: readonly string[]
  readonly retryOfRequestId?: string
  readonly deck?: AgentRequest['deck']
  readonly continueDeck?: true
}

export interface EnqueueRunInput extends RunEnqueuePlan {
  readonly requestId: string
}

/** Called when an owner becomes idle after a completed run so the queue can start the next turn. */
export type RunQueueDrain = (owner: RunOwner) => void | Promise<unknown>

export interface ApprovalCreateResult {
  readonly approval: ApprovalView
  readonly events: readonly RequestEvent[]
}

export interface ApprovalDecisionResult {
  readonly approval: ApprovalView
  readonly stepKey: string
  readonly operation: ApprovalOperation
  readonly metadata?: ApprovalMetadata
  readonly events: readonly RequestEvent[]
}

export interface RunStore {
  readonly approvals?: {
    create(requestId: string, step: ApprovalStep): ApprovalCreateResult
    decide(
      requestId: string,
      approvalId: string,
      decision: ApprovalDecisionBody | 'allow-once' | 'refuse',
    ): ApprovalDecisionResult
    pending(requestId: string): ApprovalView | undefined
  }
  admit(input: {
    readonly publicResearch?: boolean
    readonly requestId: string
    readonly owner: RunOwner
    readonly input: string
    readonly selection: ModelSelection
    readonly attachmentIds?: readonly string[]
    readonly draftRevision?: number
    readonly draftText?: string
    readonly markedRegions?: readonly MarkedSlideRegion[]
    readonly retryOfRequestId?: string
  }): RunRecord
  append(requestId: string, event: RunEvent): RequestEvent
  finish(
    requestId: string,
    status: TerminalStatus,
    errorCode?: string,
    meta?: RunFinishMeta,
  ): readonly RequestEvent[] | undefined
  get(requestId: string): RunRecord | undefined
  list(owner: RunOwner): readonly RunRecord[]
  events(requestId: string, after?: number): readonly RequestEvent[]
  text(requestId: string): string
  activeFor(owner: RunOwner): string | undefined
  enqueue?(input: EnqueueRunInput): QueuedRunRecord
  listQueued?(owner: RunOwner): readonly QueuedRunRecord[]
  updateQueued?(owner: RunOwner, requestId: string, input: string): QueuedRunRecord
  reorderQueued?(owner: RunOwner, requestIds: readonly string[]): void
  removeQueued?(owner: RunOwner, requestId: string): RemovedQueuedRunRecord
  moveQueuedToFront?(owner: RunOwner, requestId: string): QueuedRunRecord
  claimNextQueued?(owner: RunOwner): QueuedRunRecord | undefined
  failQueued?(owner: RunOwner, requestId: string, errorCode: string): FailedQueuedRunRecord
  /** The ID of the queue head, read without parsing its stored payload. */
  headQueuedId?(owner: RunOwner): string | undefined
  queuedCount?(owner: RunOwner): number
  activeStatus?(owner: RunOwner): 'active' | 'waiting_approval' | undefined
}

type RunFailureDetailInput = RuntimeDiagnosticDetail | Readonly<Record<string, string | boolean | readonly string[]>>

function scalarFailureDetail(detail: RunFailureDetailInput): Readonly<Record<string, string | boolean>> {
  const result: Record<string, string | boolean> = {}
  for (const [key, value] of Object.entries(detail)) {
    result[key] = Array.isArray(value) ? value.join(', ') : value
  }
  return result
}

export class RunFailure extends Error {
  readonly detail: Readonly<Record<string, string | boolean>> | undefined

  constructor(
    readonly code: string,
    detail?: RunFailureDetailInput,
  ) {
    super(code)
    this.name = 'RunFailure'
    this.detail = detail === undefined ? undefined : scalarFailureDetail(detail)
  }
}
