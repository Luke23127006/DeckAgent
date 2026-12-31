import { randomUUID } from 'node:crypto'
import { approvalDecisions } from '@deckagent/host-contracts'
import type {
  ApprovalDecision,
  ApprovalDecisionBody,
  ApprovalView,
  RequestEvent,
  TerminalStatus,
} from '@deckagent/host-contracts'
import { createRunBudget } from '../budget/index.ts'
import type {
  AgentRuntime,
  ApprovalOutcome,
  ApprovalStep,
  EnqueueRunInput,
  FailedQueuedRunRecord,
  ProviderResolver,
  ProviderRunSettings,
  QueuedRunRecord,
  RemovedQueuedRunRecord,
  RunBudgetLimits,
  RunBudgetReason,
  RunContribution,
  RunEnqueuePlan,
  RunEvent,
  RunFinishMeta,
  RunGrantHooks,
  RunGrants,
  RunInput,
  RunLifecycleContext,
  RunOwner,
  RunPlan,
  RunQueueDrain,
  RunRecord,
  RunResult,
  RunSink,
  RunSnapshot,
  RunStartOptions,
  RunStore,
  RunTools,
  RunUsage,
  RuntimeRegistry,
  ToolResult,
} from '../ports.ts'
import { RunFailure, redactSecrets, runOwnerKey } from '../ports.ts'
import { prepareRunInput } from '../preparation/index.ts'
import { abortableDelay, decideSafeRetry } from './retry-policy.ts'
import { canonicalJson, createToolLoopGuard, type ToolLoopGuard, type ToolLoopDecision } from './tool-loop-guard.ts'

interface Execution {
  readonly requestId: string
  readonly owner: RunOwner
  readonly abort: AbortController
  readonly closingText?: (status: TerminalStatus) => string | undefined
  /** Set once the terminal status is saved: every later runtime write is refused. */
  ended: boolean
  work: Promise<void>
  toolQueue: Promise<void>
  waiting?: {
    readonly approvalId: string
    readonly step: ApprovalStep
    readonly resolve: (outcome: ApprovalOutcome) => void
  }
  readonly waitListeners: Set<(waiting: boolean) => void>
  budgetExceededReason?: RunBudgetReason
  loopHalted: boolean
  hadUserVisibleOutput: boolean
  hadToolCall: boolean
  hadApproval: boolean
  lastUsageKey?: string
}

export interface RunControllerOptions {
  readonly store: RunStore
  readonly admit?: (input: Parameters<RunStore['admit']>[0], persist: RunStore['admit']) => RunRecord
  readonly enqueue?: (input: EnqueueRunInput, persist: (input: EnqueueRunInput) => QueuedRunRecord) => QueuedRunRecord
  readonly runtime?: AgentRuntime
  readonly runtimes?: RuntimeRegistry
  readonly providers: ProviderResolver
  readonly contributions?: readonly RunContribution[]
  readonly budget?: RunBudgetLimits
  readonly hasTools?: boolean
  readonly retryDelayMs?: number
  readonly maxRetries?: number
  readonly onOwnerIdle?: RunQueueDrain
  /** Multi-scope grant hooks owned by the composition root (session/workspace grants and linked folders). */
  readonly grants?: RunGrantHooks
  /** Live integration secrets that tool previews must also redact, for example the research key. */
  readonly secrets?: () => readonly (string | undefined)[]
}

interface ToolCapabilityOptions {
  readonly secrets: readonly (string | undefined)[]
  readonly loopGuard: ToolLoopGuard
  readonly latestUsage: () => RunUsage
}

/** How long a new run waits for a stopped execution to release its owner. */
const releaseWait = 5000

const maxBusyOwners = 16

const admitPassthroughCodes = new Set([
  'SESSION_NOT_FOUND',
  'SESSION_CORRUPT',
  'DRAFT_CONFLICT',
  'ATTACHMENT_COUNT_EXCEEDED',
  'ATTACHMENT_REJECTED',
  'ATTACHMENT_NOT_READY',
  'ATTACHMENT_NOT_FOUND',
  'REQUEST_EMPTY',
  'QUEUE_FULL',
])

function errorCodeOf(error: unknown): string | undefined {
  return error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined
}

function mapAdmitError(error: unknown): RunFailure {
  const code = errorCodeOf(error)
  if (code === 'REQUEST_ACTIVE' || code === 'RUN_OWNER_BUSY') return new RunFailure('RUN_OWNER_BUSY')
  if (code && admitPassthroughCodes.has(code)) return new RunFailure(code)
  return new RunFailure('REQUEST_NOT_SAVED')
}

const queuePassthroughCodes = new Set([
  'QUEUE_FULL',
  'QUEUED_REQUEST_NOT_FOUND',
  'INVALID_REQUEST',
  'SESSION_NOT_FOUND',
])

function mapQueueError(error: unknown): RunFailure {
  const code = errorCodeOf(error)
  if (code && queuePassthroughCodes.has(code)) return new RunFailure(code)
  return mapAdmitError(error)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Removes credential shapes and the active provider key from tool previews. */
export function redactToolText(text: string, secrets: readonly (string | undefined)[]): string {
  return redactSecrets(text, secrets, 6)
}

const summaryKeys = ['path', 'query', 'attachmentId', 'slideId', 'sourceId', 'label', 'target'] as const

function summarizeToolArgs(args: unknown, secrets: readonly (string | undefined)[]): string | undefined {
  if (!isRecord(args)) return undefined
  const record = args
  let candidate: string | undefined
  for (const key of summaryKeys) {
    const value = record[key]
    if (typeof value === 'string' && value.length > 0) {
      candidate = value
      break
    }
  }
  if (candidate === undefined) {
    for (const value of Object.values(record)) {
      if (typeof value !== 'string' || value.length === 0) continue
      if (value.length <= 200) {
        candidate = value
        break
      }
      candidate ??= value
    }
  }
  if (candidate === undefined) return undefined
  return redactToolText(candidate, secrets).slice(0, 200)
}

function previewToolInput(args: unknown, secrets: readonly (string | undefined)[]): string {
  return redactToolText(canonicalJson(args), secrets).slice(0, 2048)
}

function previewToolOutput(result: ToolResult, secrets: readonly (string | undefined)[]): string {
  const text = result.content
    .filter(item => item.type === 'text')
    .map(item => item.text)
    .join('\n')
  return redactToolText(text, secrets).slice(0, 4096)
}

function commitResult(result: RunResult): void {
  if (!('commit' in result)) return
  const commit = result.commit
  if (typeof commit === 'function') commit()
}

function addUsage(left: RunUsage, right: RunUsage): RunUsage {
  const inputTokens =
    left.inputTokens === undefined && right.inputTokens === undefined
      ? undefined
      : (left.inputTokens ?? 0) + (right.inputTokens ?? 0)
  const outputTokens =
    left.outputTokens === undefined && right.outputTokens === undefined
      ? undefined
      : (left.outputTokens ?? 0) + (right.outputTokens ?? 0)
  return {
    modelCalls: left.modelCalls + right.modelCalls,
    ...(inputTokens === undefined ? {} : { inputTokens }),
    ...(outputTokens === undefined ? {} : { outputTokens }),
  }
}

function withUsage(result: RunResult, usage: RunUsage): RunResult {
  if (result.status === 'completed') return { ...result, usage }
  if (result.status === 'paused') return { ...result, usage }
  return { ...result, usage }
}

function providerSecrets(provider: ProviderRunSettings | undefined): readonly (string | undefined)[] {
  return [provider?.key, provider?.auth?.kind === 'api-key' ? provider.auth.key : undefined]
}

function normalizeDecision(decisionOrBody: ApprovalDecisionBody | 'allow-once' | 'refuse'): ApprovalDecisionBody {
  const body: ApprovalDecisionBody | { readonly decision: string; readonly guidance?: unknown } =
    typeof decisionOrBody === 'string' ? { decision: decisionOrBody } : decisionOrBody
  const decision = approvalDecisions.find(item => item === body.decision)
  if (decision === undefined) throw new RunFailure('INVALID_REQUEST')
  if (body.guidance === undefined) return { decision }
  if (decision !== 'refuse' || typeof body.guidance !== 'string') throw new RunFailure('INVALID_REQUEST')
  const guidance = body.guidance.trim()
  if (guidance.length > 500) throw new RunFailure('INVALID_REQUEST')
  return { decision, ...(guidance.length > 0 ? { guidance } : {}) }
}

function stepFromApproval(approval: ApprovalView): ApprovalStep {
  const metadata = approval.metadata
  const derivedScopeKey =
    approval.operation === 'mcp-tool-call'
      ? metadata?.serverId && metadata.toolName
        ? `mcp:${metadata.serverId}:${metadata.toolName}`
        : undefined
      : approval.operation === 'web-fetch'
        ? metadata?.host
          ? `web-fetch:${metadata.host}`
          : undefined
        : metadata?.folderPath
          ? `read-file:${metadata.folderPath}`
          : undefined
  return {
    key: approval.approvalId,
    operation: approval.operation,
    target: approval.target,
    reason: approval.reason,
    ...(metadata === undefined ? {} : { metadata }),
    ...(derivedScopeKey === undefined ? {} : { scopeKey: derivedScopeKey }),
    ...(metadata?.readOnlyHint === undefined ? {} : { readOnlyHint: metadata.readOnlyHint }),
  }
}

/**
 * Host authority for the run lifecycle (ADR-001, ADR-002): admission with one active run for each owner,
 * persist-then-publish events, approvals, Stop, budget, multi-pass plans and the terminal status.
 * The runtime and the modules only supply evidence.
 */
export class RunController {
  private readonly executions = new Map<string, Execution>()
  /** Owners whose execution has not settled yet, including a stopped one whose process is still ending. */
  private readonly busy = new Map<string, Execution>()
  private readonly admitting = new Set<string>()
  private readonly claimed = new Set<string>()
  private readonly listeners = new Set<(event: RequestEvent) => void>()
  private closed = false

  constructor(private readonly options: RunControllerOptions) {}

  async start(plan: RunPlan, options?: RunStartOptions): Promise<RunSnapshot> {
    if (this.closed) throw new RunFailure('HOST_CLOSED')

    if (plan.requestId) {
      const saved = this.options.store.get(plan.requestId)
      if (saved) {
        if (saved.owner.kind !== plan.owner.kind || saved.owner.id !== plan.owner.id)
          throw new RunFailure('GENERATION_LINK_CONFLICT')
        return this.get(plan.requestId)
      }
    }

    const key = runOwnerKey(plan.owner)
    if (this.admitting.has(key)) throw new RunFailure('RUN_OWNER_BUSY')

    this.admitting.add(key)

    try {
      const previous = this.busy.get(key)
      if (previous && !previous.ended) throw new RunFailure('RUN_OWNER_BUSY')
      // A stopped run already shows as stopped; its process gets a short time to end before the owner runs again.
      if (previous)
        await Promise.race([previous.work, new Promise(resolve => setTimeout(resolve, releaseWait).unref())])
      if (this.busy.has(key)) throw new RunFailure('RUN_OWNER_BUSY')
      if (this.options.store.activeFor(plan.owner)) throw new RunFailure('RUN_OWNER_BUSY')
      if (this.busy.size >= maxBusyOwners) throw new RunFailure('HOST_BUSY')
      const runtime = options?.runtime ?? this.options.runtimes?.get(plan.selection.runtimeId) ?? this.options.runtime
      if (!runtime) throw new RunFailure('RUNTIME_UNAVAILABLE')
      let provider: ProviderRunSettings | undefined
      if (!plan.skipRuntime) {
        const availability = await runtime.availability()
        if (!availability.available) throw new RunFailure(availability.code, availability.detail)
        provider = await this.options.providers.resolve(plan.selection)
        if (this.closed) throw new RunFailure('HOST_CLOSED')
      }
      const requestId = plan.requestId ?? `req-${randomUUID()}`
      const admitInput = {
        requestId,
        owner: plan.owner,
        input: plan.input,
        selection: plan.selection,
        ...(plan.grants.publicResearch ? { publicResearch: true } : {}),
        ...(options?.attachmentIds === undefined ? {} : { attachmentIds: options.attachmentIds }),
        ...(options?.draftRevision === undefined ? {} : { draftRevision: options.draftRevision }),
        ...(options?.draftText === undefined ? {} : { draftText: options.draftText }),
        ...(options?.markedRegions === undefined ? {} : { markedRegions: options.markedRegions }),
        ...(options?.retryOfRequestId === undefined ? {} : { retryOfRequestId: options.retryOfRequestId }),
      }
      let admitted: RunRecord
      try {
        admitted = this.options.admit
          ? this.options.admit(admitInput, input => this.options.store.admit(input))
          : this.options.store.admit(admitInput)
      } catch (error) {
        throw mapAdmitError(error)
      }
      try {
        options?.onAdmitted?.()
      } catch {
        this.options.store.finish(requestId, 'failed', 'GENERATION_LINK_FAILED')
        throw new RunFailure('GENERATION_LINK_FAILED')
      }
      const execution: Execution = {
        requestId,
        owner: plan.owner,
        abort: new AbortController(),
        ...(plan.closingText ? { closingText: plan.closingText } : {}),
        ended: false,
        work: Promise.resolve(),
        toolQueue: Promise.resolve(),
        waitListeners: new Set(),
        loopHalted: false,
        hadUserVisibleOutput: false,
        hadToolCall: false,
        hadApproval: false,
      }
      this.executions.set(requestId, execution)
      this.busy.set(key, execution)
      for (const event of this.options.store.events(requestId)) this.publish(event)
      execution.work = this.run(execution, plan, runtime, provider)
      return {
        requestId,
        owner: plan.owner,
        status: admitted.status,
        text: '',
        sequence: admitted.lastSequence,
      }
    } finally {
      this.admitting.delete(key)
    }
  }

  get(requestId: string): RunSnapshot {
    const request = this.options.store.get(requestId)
    if (!request) throw new RunFailure('REQUEST_NOT_FOUND')
    return {
      requestId,
      owner: request.owner,
      status: request.status,
      ...(request.errorCode ? { errorCode: request.errorCode } : {}),
      ...(request.stopReason ? { stopReason: request.stopReason } : {}),
      ...(request.errorDetail ? { errorDetail: request.errorDetail } : {}),
      ...(request.usage ? { usage: request.usage } : {}),
      text: this.options.store.text(requestId),
      sequence: request.lastSequence,
      ...(this.options.hasTools === true
        ? { pendingApproval: this.options.store.approvals?.pending(requestId) ?? null }
        : {}),
    }
  }

  activeSnapshot(requestId: string): RunSnapshot {
    return this.get(requestId)
  }

  selectionOf(requestId: string): RunRecord['selection'] | undefined {
    return this.options.store.get(requestId)?.selection
  }

  wait(requestId: string): Promise<RunSnapshot> {
    const execution = this.executions.get(requestId)
    if (!execution) return Promise.resolve(this.get(requestId))
    return execution.work.then(() => this.get(requestId))
  }

  decide(
    requestId: string,
    approvalId: string,
    decisionOrBody: ApprovalDecisionBody | 'allow-once' | 'refuse',
  ): ApprovalView | Promise<ApprovalView> {
    const body = normalizeDecision(decisionOrBody)
    const decision = body.decision
    if (decision === 'allow-once' || decision === 'refuse') return this.commitDecision(requestId, approvalId, body)
    const recordGrant = this.options.grants?.recordGrant
    if (!recordGrant) return this.commitDecision(requestId, approvalId, body)
    return this.recordGrantAndDecide(requestId, approvalId, body, decision, recordGrant)
  }

  private async recordGrantAndDecide(
    requestId: string,
    approvalId: string,
    body: ApprovalDecisionBody,
    decision: Exclude<ApprovalDecision, 'allow-once' | 'refuse'>,
    recordGrant: NonNullable<RunGrantHooks['recordGrant']>,
  ): Promise<ApprovalView> {
    const approvals = this.options.store.approvals
    if (!approvals) return this.commitDecision(requestId, approvalId, body)
    let pending: ApprovalView | undefined
    let owner: RunOwner | undefined
    try {
      pending = approvals.pending(requestId)
      const execution = this.executions.get(requestId)
      owner = execution?.owner ?? this.options.store.get(requestId)?.owner
    } catch {
      return this.commitDecision(requestId, approvalId, body)
    }
    if (!pending || pending.approvalId !== approvalId || !owner) return this.commitDecision(requestId, approvalId, body)
    const execution = this.executions.get(requestId)
    const step = execution?.waiting?.approvalId === approvalId ? execution.waiting.step : stepFromApproval(pending)
    await recordGrant(owner, step, decision)
    return this.commitDecision(requestId, approvalId, body)
  }

  private commitDecision(requestId: string, approvalId: string, body: ApprovalDecisionBody): ApprovalView {
    const approvals = this.options.store.approvals
    if (!approvals) throw new RunFailure('APPROVAL_NOT_FOUND')
    try {
      const decisionArg: ApprovalDecisionBody | 'allow-once' | 'refuse' =
        body.decision === 'allow-once' || (body.decision === 'refuse' && body.guidance === undefined)
          ? body.decision
          : body
      const change = approvals.decide(requestId, approvalId, decisionArg)
      for (const event of change.events) this.publish(event)
      const execution = this.executions.get(requestId)
      if (execution?.waiting?.approvalId === approvalId) {
        const waiter = execution.waiting
        delete execution.waiting
        this.notifyWaiters(execution, false)
        waiter.resolve({
          allowed: change.approval.state === 'allowed',
          decision: body.decision,
          ...(change.approval.guidance === undefined ? {} : { guidance: change.approval.guidance }),
        })
      }
      return change.approval
    } catch (error) {
      const code = errorCodeOf(error)
      if (code === 'APPROVAL_NOT_FOUND' || code === 'REQUEST_NOT_FOUND') throw new RunFailure('APPROVAL_NOT_FOUND')
      if (code === 'APPROVAL_CONFLICT' || code === 'REQUEST_CLOSED') throw new RunFailure(code)
      if (code === 'INVALID_REQUEST') throw new RunFailure('INVALID_REQUEST')
      const execution = this.executions.get(requestId)
      if (execution && !execution.ended) this.end(execution, 'failed', 'REQUEST_NOT_SAVED')
      throw new RunFailure('REQUEST_NOT_SAVED')
    }
  }

  events(requestId: string, after: number): readonly RequestEvent[] {
    if (!this.options.store.get(requestId)) throw new RunFailure('REQUEST_NOT_FOUND')
    return this.options.store.events(requestId, after)
  }

  /** The active run of an owner, as saved. */
  active(owner: RunOwner): string | undefined {
    return this.options.store.activeFor(owner)
  }

  /** The newest saved request of an owner, as saved. */
  latest(owner: RunOwner): string | undefined {
    return this.options.store.list(owner).at(-1)?.requestId
  }

  /**
   * User Stop: takes effect at once even when the runtime sends nothing (NFR-011). The terminal status is saved first,
   * so the execution's later events are refused; then its process is ended.
   */
  stop(requestId: string): RunSnapshot {
    const execution = this.executions.get(requestId)
    if (!execution) {
      if (!this.options.store.get(requestId)) throw new RunFailure('REQUEST_NOT_FOUND')
      return this.get(requestId)
    }
    if (!execution.ended) {
      this.end(execution, 'stopped')
      execution.abort.abort()
    }
    return this.get(requestId)
  }

  subscribe(listener: (event: RequestEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Host shutdown: active work did not finish and is never resumed (FR-019). */
  async close(): Promise<void> {
    this.closed = true
    for (const execution of this.executions.values()) {
      if (!execution.ended) this.end(execution, 'interrupted', 'HOST_STOPPED')
      execution.abort.abort()
    }
    await Promise.all([...this.executions.values()].map(execution => execution.work))
  }

  /** Queues one turn of an owner through the admission hook of that owner. */
  enqueue(input: RunEnqueuePlan): QueuedRunRecord {
    const requestId = `req-${randomUUID()}`
    const admitInput: EnqueueRunInput = { ...input, requestId }
    const storeEnqueue = this.options.store.enqueue
    if (!storeEnqueue && !this.options.enqueue) throw new RunFailure('REQUEST_NOT_SAVED')
    try {
      const persist = (value: EnqueueRunInput): QueuedRunRecord => {
        if (!storeEnqueue) throw new RunFailure('REQUEST_NOT_SAVED')
        return storeEnqueue.call(this.options.store, value)
      }
      return this.options.enqueue ? this.options.enqueue(admitInput, persist) : persist(admitInput)
    } catch (error) {
      if (error instanceof RunFailure) throw error
      throw mapQueueError(error)
    }
  }

  listQueued(owner: RunOwner): readonly QueuedRunRecord[] {
    return this.options.store.listQueued?.(owner) ?? []
  }

  updateQueued(owner: RunOwner, requestId: string, input: string): QueuedRunRecord {
    const update = this.options.store.updateQueued
    if (!update) throw new RunFailure('REQUEST_NOT_SAVED')
    try {
      return update.call(this.options.store, owner, requestId, input)
    } catch (error) {
      throw mapQueueError(error)
    }
  }

  reorderQueued(owner: RunOwner, requestIds: readonly string[]): void {
    const reorder = this.options.store.reorderQueued
    if (!reorder) throw new RunFailure('REQUEST_NOT_SAVED')
    try {
      reorder.call(this.options.store, owner, requestIds)
    } catch (error) {
      throw mapQueueError(error)
    }
  }

  removeQueued(owner: RunOwner, requestId: string): RemovedQueuedRunRecord {
    const remove = this.options.store.removeQueued
    if (!remove) throw new RunFailure('REQUEST_NOT_SAVED')
    try {
      return remove.call(this.options.store, owner, requestId)
    } catch (error) {
      throw mapQueueError(error)
    }
  }

  moveQueuedToFront(owner: RunOwner, requestId: string): QueuedRunRecord {
    const move = this.options.store.moveQueuedToFront
    if (!move) throw new RunFailure('REQUEST_NOT_SAVED')
    try {
      return move.call(this.options.store, owner, requestId)
    } catch (error) {
      throw mapQueueError(error)
    }
  }

  claimNextQueued(owner: RunOwner): QueuedRunRecord | undefined {
    const claim = this.options.store.claimNextQueued
    if (!claim) return undefined
    try {
      const claimed = claim.call(this.options.store, owner)
      if (claimed) this.claimed.add(claimed.requestId)
      return claimed
    } catch (error) {
      throw mapQueueError(error)
    }
  }

  failQueued(owner: RunOwner, requestId: string, errorCode: string): FailedQueuedRunRecord {
    const fail = this.options.store.failQueued
    if (!fail) throw new RunFailure('REQUEST_NOT_SAVED')
    try {
      return fail.call(this.options.store, owner, requestId, errorCode)
    } catch (error) {
      throw mapQueueError(error)
    }
  }

  headQueuedId(owner: RunOwner): string | undefined {
    return this.options.store.headQueuedId?.(owner)
  }

  queuedCount(owner: RunOwner): number {
    return this.options.store.queuedCount?.(owner) ?? 0
  }

  activeStatus(owner: RunOwner): 'active' | 'waiting_approval' | undefined {
    if (this.options.store.activeStatus) return this.options.store.activeStatus(owner)
    const active = this.options.store.activeFor(owner)
    if (!active) return undefined
    const record = this.options.store.get(active)
    return record?.status === 'active' || record?.status === 'waiting_approval' ? record.status : undefined
  }

  /** Stops the active run of an owner and waits for its work to settle, bounded by releaseWait. */
  async stopAndWaitIdle(owner: RunOwner): Promise<void> {
    const key = runOwnerKey(owner)
    const activeId = this.options.store.activeFor(owner)
    const execution = this.busy.get(key) ?? (activeId ? this.executions.get(activeId) : undefined)
    if (!execution) {
      if (activeId && !this.claimed.has(activeId) && !this.admitting.has(key)) {
        const written = this.options.store.finish(activeId, 'stopped')
        for (const event of written ?? []) this.publish(event)
      }
      return
    }
    if (!execution.ended) {
      this.end(execution, 'stopped')
      execution.abort.abort()
    }
    let timer: NodeJS.Timeout | undefined
    await Promise.race([
      execution.work.catch(() => {}),
      new Promise<void>(resolve => {
        timer = setTimeout(resolve, releaseWait)
        timer.unref()
      }),
    ])
    if (timer) clearTimeout(timer)
  }

  /** Starts an already claimed queued request on its active row. */
  async startClaimed(claimed: QueuedRunRecord, plan: RunPlan, options?: RunStartOptions): Promise<RunSnapshot> {
    const requestId = claimed.requestId
    if (this.closed) {
      this.failClaimed(requestId, 'HOST_CLOSED')
      throw new RunFailure('HOST_CLOSED')
    }
    const key = runOwnerKey(plan.owner)
    if (this.admitting.has(key)) {
      this.failClaimed(requestId, 'RUN_OWNER_BUSY')
      throw new RunFailure('RUN_OWNER_BUSY')
    }
    this.admitting.add(key)
    try {
      const previous = this.busy.get(key)
      if (previous && !previous.ended) {
        this.failClaimed(requestId, 'RUN_OWNER_BUSY')
        throw new RunFailure('RUN_OWNER_BUSY')
      }
      if (previous)
        await Promise.race([previous.work, new Promise(resolve => setTimeout(resolve, releaseWait).unref())])
      if (this.busy.has(key)) {
        this.failClaimed(requestId, 'RUN_OWNER_BUSY')
        throw new RunFailure('RUN_OWNER_BUSY')
      }
      if (this.busy.size >= maxBusyOwners) {
        this.failClaimed(requestId, 'HOST_BUSY')
        throw new RunFailure('HOST_BUSY')
      }
      const runtime = options?.runtime ?? this.options.runtimes?.get(plan.selection.runtimeId) ?? this.options.runtime
      if (!runtime) {
        this.failClaimed(requestId, 'RUNTIME_UNAVAILABLE')
        throw new RunFailure('RUNTIME_UNAVAILABLE')
      }
      let provider: ProviderRunSettings | undefined
      if (!plan.skipRuntime) {
        const availability = await runtime.availability()
        if (!availability.available) {
          this.failClaimed(requestId, availability.code)
          throw new RunFailure(availability.code, availability.detail)
        }
        try {
          provider = await this.options.providers.resolve(plan.selection)
        } catch (error) {
          this.failClaimed(requestId, errorCodeOf(error) ?? 'REQUEST_NOT_SAVED')
          throw error
        }
        if (this.closed) {
          this.failClaimed(requestId, 'HOST_CLOSED')
          throw new RunFailure('HOST_CLOSED')
        }
      }
      const admitted = this.options.store.get(requestId)
      if (!admitted) throw new RunFailure('REQUEST_NOT_FOUND')
      if (admitted.status !== 'active') return this.get(requestId)
      const execution: Execution = {
        requestId,
        owner: plan.owner,
        abort: new AbortController(),
        ...(plan.closingText ? { closingText: plan.closingText } : {}),
        ended: false,
        work: Promise.resolve(),
        toolQueue: Promise.resolve(),
        waitListeners: new Set(),
        loopHalted: false,
        hadUserVisibleOutput: false,
        hadToolCall: false,
        hadApproval: false,
      }
      this.executions.set(requestId, execution)
      this.busy.set(key, execution)
      for (const event of this.options.store.events(requestId)) this.publish(event)
      execution.work = this.run(execution, plan, runtime, provider)
      return {
        requestId,
        owner: plan.owner,
        status: admitted.status,
        text: '',
        sequence: admitted.lastSequence,
      }
    } finally {
      this.admitting.delete(key)
      this.claimed.delete(requestId)
    }
  }

  /** Marks a claimed queued request failed when its plan cannot start. */
  failClaimed(requestId: string, errorCode: string): void {
    this.claimed.delete(requestId)
    if (!this.options.store.get(requestId)) return
    const code = /^[A-Z][A-Z0-9_]{0,63}$/.test(errorCode) ? errorCode : 'REQUEST_NOT_SAVED'
    try {
      const written = this.options.store.finish(requestId, 'failed', code)
      for (const event of written ?? []) this.publish(event)
    } catch {
      /* The request cannot be saved; the caller receives the original failure. */
    }
  }

  private async run(
    execution: Execution,
    plan: RunPlan,
    runtime: AgentRuntime,
    provider: ProviderRunSettings | undefined,
  ): Promise<void> {
    const budget = createRunBudget(this.options.budget, () => {
      execution.budgetExceededReason = budget.exceeded() ?? 'model-calls'
      execution.abort.abort()
    })
    const loopGuard = createToolLoopGuard()
    const contextWindow = provider?.capabilities?.contextWindow
    let result: RunResult = { status: 'completed', usage: budget.latest() }

    try {
      let current = plan
      for (;;) {
        execution.hadUserVisibleOutput = false
        execution.hadToolCall = false
        execution.hadApproval = false
        await current.beforeRun?.(this.lifecycleContext(execution))
        if (execution.ended || execution.budgetExceededReason) break
        if (!current.skipRuntime) {
          const prepared = await prepareRunInput({
            plan: current,
            requestId: execution.requestId,
            signal: execution.abort.signal,
            registered: this.options.contributions ?? [],
            providers: provider ? { resolve: async () => provider } : this.options.providers,
            approve: step => this.approve(execution, step, current.grants),
            onApprovalWait: listener => {
              execution.waitListeners.add(listener)
              listener(!!execution.waiting)
              return () => execution.waitListeners.delete(listener)
            },
          })
          const input: RunInput = prepared.tools
            ? {
                ...prepared,
                tools: this.toolCapability(execution, prepared.tools, {
                  secrets: [...providerSecrets(prepared.provider), ...(this.options.secrets?.() ?? [])],
                  loopGuard,
                  latestUsage: () => budget.latest(),
                }),
              }
            : prepared
          result = await this.runWithRetry(
            execution,
            runtime,
            input,
            this.sink(execution, budget.record, contextWindow),
          )
        } else {
          result = { status: 'completed', usage: budget.latest() }
        }
        if (execution.ended || execution.budgetExceededReason || result.status !== 'completed') break
        const next = await current.next?.(result, this.lifecycleContext(execution))
        if (!next) break
        current = next
      }
      const finalize = plan.finalize ?? current.finalize
      if (finalize && !execution.ended) result = await finalize(result, this.lifecycleContext(execution))
    } catch (error) {
      if (!execution.ended)
        result = {
          status: 'failed',
          usage: budget.latest(),
          error: { category: 'runtime-failed', code: error instanceof RunFailure ? error.code : 'RUNTIME_FAILED' },
        }
    }

    if (!execution.ended) {
      let saved: boolean
      if (execution.budgetExceededReason) {
        saved = this.end(execution, 'paused', undefined, {
          stopReason: 'budget-exceeded',
          usage: budget.latest(),
        })
      } else if (result.status === 'completed') {
        saved = this.end(execution, 'completed', undefined, { usage: result.usage })
      } else if (result.status === 'paused') {
        saved = this.end(execution, 'paused', undefined, { stopReason: result.reason, usage: result.usage })
      } else {
        saved = this.end(execution, 'failed', result.error.code, {
          usage: result.usage,
          ...(result.error.detail === undefined ? {} : { errorDetail: result.error.detail }),
        })
      }
      if (saved && (execution.budgetExceededReason !== undefined || result.status !== 'failed')) {
        try {
          commitResult(result)
        } catch {
          /* The native session is not kept; the next run starts a new one. */
        }
      }
    }

    const key = runOwnerKey(execution.owner)
    if (this.busy.get(key) === execution) this.busy.delete(key)

    // Keep a bounded number of settled executions; saved records remain readable from the store.
    if (this.executions.size > 256)
      for (const [id, item] of this.executions) {
        if (item.ended && !this.busy.has(runOwnerKey(item.owner))) {
          this.executions.delete(id)
          break
        }
      }
  }

  private async runWithRetry(
    execution: Execution,
    runtime: AgentRuntime,
    input: RunInput,
    sink: RunSink,
  ): Promise<RunResult> {
    const maxRetries = this.options.maxRetries ?? 2
    let attempt = 0
    let priorUsage: RunUsage = { modelCalls: 0 }
    for (;;) {
      const attemptSink: RunSink = {
        emit: event => sink.emit(event),
        usage: total => sink.usage(addUsage(priorUsage, total)),
      }
      const result = await runtime.run(input, attemptSink)
      const accumulated = withUsage(result, addUsage(priorUsage, result.usage))
      if (execution.ended || execution.abort.signal.aborted || execution.budgetExceededReason) return accumulated
      if (accumulated.status !== 'failed') return accumulated

      const decision = decideSafeRetry({
        error: accumulated.error,
        attempt,
        maxRetries,
        hadUserVisibleOutput: execution.hadUserVisibleOutput,
        hadToolCall: execution.hadToolCall,
        hadApproval: execution.hadApproval,
      })
      if (!decision.retry) return accumulated

      const delayMs = this.options.retryDelayMs ?? decision.delayMs
      try {
        await this.writeEvent(execution, {
          kind: 'notice',
          code: 'PROVIDER_RETRYING',
          detail: { attempt: attempt + 1, maxRetries, delayMs },
        })
      } catch {
        return accumulated
      }

      const completed = await abortableDelay(delayMs, execution.abort.signal)
      if (!completed || execution.ended || execution.abort.signal.aborted || execution.budgetExceededReason)
        return accumulated
      priorUsage = accumulated.usage
      attempt += 1
    }
  }

  private sink(execution: Execution, record: (total: RunUsage) => void, contextWindow?: number): RunSink {
    return {
      emit: event => this.writeEvent(execution, event),
      usage: total => {
        record(total)
        const usage = { ...total, ...(contextWindow === undefined ? {} : { contextWindow }) }
        const key = canonicalJson(usage)
        if (execution.lastUsageKey === key) return
        execution.lastUsageKey = key
        void this.writeEvent(execution, { kind: 'usage', usage }).catch(() => {
          /* A refused or failed write already ended the request; usage is informational after that. */
        })
      },
    }
  }

  /** Saves the terminal status once, then publishes it. Returns false when the run had already ended. */
  private end(execution: Execution, status: TerminalStatus, errorCode?: string, meta?: RunFinishMeta): boolean {
    execution.ended = true
    const waiting = execution.waiting
    delete execution.waiting
    waiting?.resolve({ allowed: false })
    let written: readonly RequestEvent[] | undefined

    try {
      const text = execution.closingText?.(status)
      if (text)
        this.publish(this.options.store.append(execution.requestId, { kind: 'text', part: 'generation-summary', text }))
    } catch {
      if (status === 'completed') {
        status = 'failed'
        errorCode = 'REQUEST_NOT_SAVED'
      }
    }

    try {
      written = this.options.store.finish(execution.requestId, status, errorCode, meta)
    } catch {
      written = undefined
    }

    for (const event of written ?? []) this.publish(event)

    execution.abort.abort()
    if (written && status === 'completed' && !this.closed) {
      const owner = execution.owner
      queueMicrotask(() => {
        if (this.closed) return
        try {
          void Promise.resolve(this.options.onOwnerIdle?.(owner)).catch(() => {})
        } catch {
          /* A drain failure leaves the remaining queued items for the user. */
        }
      })
    }
    return !!written
  }

  private publish(event: RequestEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event)
      } catch {
        /* One broken stream does not affect the run or other streams. */
      }
    }
  }

  private notifyWaiters(execution: Execution, waiting: boolean): void {
    for (const listener of execution.waitListeners) {
      try {
        listener(waiting)
      } catch {
        /* An observer cannot grant or refuse a step. */
      }
    }
  }

  private lifecycleContext(execution: Execution): RunLifecycleContext {
    return {
      owner: execution.owner,
      requestId: execution.requestId,
      signal: execution.abort.signal,
      emit: event => this.writeEvent(execution, event),
    }
  }

  private async writeEvent(execution: Execution, event: RunEvent): Promise<void> {
    if (execution.ended) throw new Error('Request ended')
    if (event.kind === 'text' || event.kind === 'thinking') execution.hadUserVisibleOutput = true
    let saved: RequestEvent
    try {
      saved = this.options.store.append(execution.requestId, event)
    } catch (error) {
      // A write the Host cannot save stops the work instead of continuing unrecorded (UC-003 A50).
      if (!execution.ended) this.end(execution, 'failed', 'REQUEST_NOT_SAVED')
      throw error
    }
    this.publish(saved)
  }

  private async approve(execution: Execution, step: ApprovalStep, plan: RunGrants): Promise<ApprovalOutcome> {
    const approvals = this.options.store.approvals
    if (execution.ended || execution.abort.signal.aborted || !approvals) return { allowed: false }
    if (
      plan.mode === 'plan' &&
      step.readOnlyHint !== true &&
      step.operation !== 'read-file' &&
      step.operation !== 'web-fetch'
    )
      return { allowed: false, guidance: 'Plan mode is read-only. Mutating tools are blocked.' }
    if (
      plan.permissionMode === 'auto-read' &&
      (step.operation === 'read-file' ||
        step.operation === 'web-fetch' ||
        (step.operation === 'mcp-tool-call' && step.readOnlyHint === true))
    )
      return { allowed: true }
    if ((await this.options.grants?.isGranted?.(execution.owner, step)) === true) return { allowed: true }

    let change: ReturnType<NonNullable<RunStore['approvals']>['create']>

    try {
      change = approvals.create(execution.requestId, step)
    } catch {
      this.end(execution, 'failed', 'REQUEST_NOT_SAVED')
      throw new RunFailure('REQUEST_NOT_SAVED')
    }

    execution.hadApproval = true
    if (change.approval.state === 'refused')
      return {
        allowed: false,
        decision: 'refuse',
        ...(change.approval.guidance === undefined ? {} : { guidance: change.approval.guidance }),
      }

    const allowed = new Promise<ApprovalOutcome>(resolve => {
      execution.waiting = { approvalId: change.approval.approvalId, step, resolve }
    })
    this.notifyWaiters(execution, true)

    for (const event of change.events) this.publish(event)

    return allowed
  }

  private toolCapability(execution: Execution, tools: RunTools, options: ToolCapabilityOptions): RunTools {
    const failure = (code: string): ToolResult => ({ isError: true, content: [{ type: 'text', text: code }] })

    const applyLoopDecision = async (decision: ToolLoopDecision, toolName: string): Promise<ToolResult | undefined> => {
      if (decision.action === 'warn')
        try {
          await this.writeEvent(execution, {
            kind: 'notice',
            code: 'TOOL_LOOP_WARNING',
            detail: { tool: toolName, count: decision.count },
          })
          return undefined
        } catch {
          return failure('REQUEST_NOT_SAVED')
        }
      if (decision.action !== 'halt') return undefined
      execution.loopHalted = true
      this.end(execution, 'failed', 'TOOL_LOOP_HALTED', { usage: options.latestUsage() })
      execution.abort.abort()
      return failure('TOOL_LOOP_HALTED')
    }

    return {
      context: tools.context,
      manifest: tools.manifest,
      schemas: tools.schemas,
      call: (name, args, signal) => {
        const work = execution.toolQueue.then(async () => {
          if (execution.ended || execution.abort.signal.aborted) return failure('REQUEST_CLOSED')
          if (!tools.schemas.some(tool => tool.name === name)) return failure('TOOL_NOT_ALLOWED')
          const activityId = `tool-${randomUUID()}`
          const startedAt = new Date().toISOString()
          const summary = summarizeToolArgs(args, options.secrets)
          const inputPreview = previewToolInput(args, options.secrets)
          const emit = (
            status: 'running' | 'completed' | 'failed',
            details: {
              readonly endedAt?: string
              readonly outputPreview?: string
              readonly errorDetail?: string
            } = {},
          ) => {
            if (execution.ended) return
            this.publish(
              this.options.store.append(execution.requestId, {
                kind: 'activity',
                id: activityId,
                label: name.slice(0, 100),
                type: 'tool',
                status,
                startedAt,
                ...(details.endedAt === undefined ? {} : { endedAt: details.endedAt }),
                ...(summary === undefined ? {} : { summary }),
                inputPreview,
                ...(details.outputPreview === undefined ? {} : { outputPreview: details.outputPreview }),
                ...(details.errorDetail === undefined ? {} : { errorDetail: details.errorDetail }),
              }),
            )
          }

          try {
            emit('running')
          } catch {
            if (!execution.ended) this.end(execution, 'failed', 'REQUEST_NOT_SAVED')
            return failure('REQUEST_NOT_SAVED')
          }

          execution.hadToolCall = true
          let result: ToolResult
          try {
            result = await tools.call(name, args, signal)
          } catch (error) {
            if (execution.ended || execution.abort.signal.aborted) return failure('REQUEST_CLOSED')
            const code = errorCodeOf(error)
            if (code === 'SESSION_STORAGE' || code === 'SESSION_CLOSED' || code === 'SESSION_CORRUPT') {
              this.end(execution, 'failed', 'REQUEST_NOT_SAVED')
              return failure('REQUEST_NOT_SAVED')
            }
            const endedAt = new Date().toISOString()
            const message = error instanceof Error ? error.message : String(error)
            const errorDetail = redactToolText(message, options.secrets).slice(0, 4096)
            try {
              emit('failed', { endedAt, errorDetail })
            } catch {
              if (!execution.ended) this.end(execution, 'failed', 'REQUEST_NOT_SAVED')
              return failure('REQUEST_NOT_SAVED')
            }
            const halted = await applyLoopDecision(options.loopGuard.record(name, args, true), name)
            if (halted) return halted
            return failure(code && /^SOURCE_[A-Z_]+$/.test(code) ? code : 'TOOL_FAILED')
          }

          if (execution.ended || execution.abort.signal.aborted) return failure('REQUEST_CLOSED')
          const endedAt = new Date().toISOString()
          const preview = previewToolOutput(result, options.secrets)
          try {
            emit(
              result.isError ? 'failed' : 'completed',
              result.isError ? { endedAt, errorDetail: preview } : { endedAt, outputPreview: preview },
            )
          } catch {
            if (!execution.ended) this.end(execution, 'failed', 'REQUEST_NOT_SAVED')
            return failure('REQUEST_NOT_SAVED')
          }
          const halted = await applyLoopDecision(options.loopGuard.record(name, args, result.isError), name)
          if (halted) return halted
          return result
        })
        execution.toolQueue = work.then(
          () => {},
          () => {},
        )
        return work
      },
    }
  }
}
