import type {
  AgentRequest,
  ApprovalView,
  MarkedSlideRegion,
  ModelSelection,
  RequestEvent,
  RequestSnapshot,
} from '@deckagent/host-contracts'
import type { RunOwner, RunPlan, RunSnapshot, RunStartOptions } from '../../runs/ports.ts'
import { RunFailure, summarizedNotice } from '../../runs/ports.ts'
import { ChatError } from './chats.errors.ts'
import { toChatRequest, type ChatHistoryMessage } from './chats.service.ts'
import { createMarkedRegionsContribution, type SlideNodeTextResolver } from './chats.run-contribution.ts'

export interface ChatRunOperations {
  start(plan: RunPlan, options?: RunStartOptions): Promise<RunSnapshot>
  get(requestId: string): RunSnapshot
  decide(requestId: string, approvalId: string, decision: 'allow-once' | 'refuse'): ApprovalView
  events(requestId: string, after: number): readonly RequestEvent[]
  stop(requestId: string): RunSnapshot
  subscribe(listener: (event: RequestEvent) => void): () => void
  active?(owner: RunOwner): string | undefined
  latest?(owner: RunOwner): string | undefined
  selectionOf?(requestId: string): ModelSelection | undefined
  wait?(requestId: string): Promise<RunSnapshot>
}

export interface DeckRunPlanner {
  prepare(
    request: AgentRequest,
    selection: ModelSelection,
  ): Promise<{ readonly plan: RunPlan; readonly options?: RunStartOptions }>
}

export interface ChatRequestDependencies {
  readonly chats: {
    getInfo(
      id: string,
    ): Promise<{ readonly selection?: ModelSelection; readonly removedSelection?: ModelSelection } | undefined>
    read(id: string): Promise<readonly ChatHistoryMessage[]>
  }
  readonly providers: {
    providerSettings(): readonly { readonly models: readonly string[] }[]
    selectable(value: ModelSelection): boolean
  }
  readonly runs: ChatRunOperations
  readonly deckPlanner: DeckRunPlanner
  /** Returns the generation continuation plan when the paused request belongs to an incomplete generation. */
  continueGeneration?(
    sessionId: string,
    requestId: string,
    selection: ModelSelection,
  ): Promise<{ readonly plan: RunPlan; readonly options?: RunStartOptions } | undefined>
  readonly readSlideNodeText?: SlideNodeTextResolver
  preflightResearch(selected: boolean): Promise<void>
}

function userTypedText(input: string, markedRegions: readonly MarkedSlideRegion[] | undefined): string {
  if (!markedRegions?.length) return input
  const prefix = `${markedRegions.map(region => `[${region.slideId}/${region.label}]`).join(' ')}\n`
  return input.startsWith(prefix) ? input.slice(prefix.length) : input
}

const compactInstruction =
  'Summarize the conversation concisely so another model can continue the work from your summary. Keep the user goals, decisions, facts, constraints, open tasks and needed context. Do not call tools and do not add unrelated content.'

const reasoningEfforts = ['default', 'off', 'minimal', 'low', 'medium', 'high', 'xhigh'] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isReasoningEffort(value: unknown): value is NonNullable<ModelSelection['reasoningEffort']> {
  return typeof value === 'string' && reasoningEfforts.some(effort => effort === value)
}

function snapshotSelection(request: RunSnapshot): ModelSelection | undefined {
  if (!('selection' in request)) return undefined
  const value = request.selection
  if (!isRecord(value) || typeof value.provider !== 'string' || typeof value.model !== 'string') return undefined
  return {
    provider: value.provider,
    model: value.model,
    ...(typeof value.runtimeId === 'string' ? { runtimeId: value.runtimeId } : {}),
    ...(isReasoningEffort(value.reasoningEffort) ? { reasoningEffort: value.reasoningEffort } : {}),
  }
}

/** Admits, reads and stops requests of a chat, and names the reason when a chat cannot start one. */
export class ChatRequestService {
  constructor(private readonly deps: ChatRequestDependencies) {}

  async readSelection(sessionId: string): Promise<ModelSelection> {
    const info = await this.deps.chats.getInfo(sessionId).catch(() => undefined)
    if (!info) throw new ChatError('SESSION_NOT_FOUND')

    try {
      await this.deps.chats.read(sessionId)
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'SESSION_CORRUPT')
        throw new ChatError('CHAT_UNREADABLE')
      throw new ChatError('SESSION_UNAVAILABLE')
    }

    const configured = this.deps.providers.providerSettings()

    if (!info.selection || !this.deps.providers.selectable(info.selection)) {
      const reason = !configured.length
        ? 'no-provider'
        : !configured.some(provider => provider.models.length)
          ? 'no-model'
          : info.selection || info.removedSelection
            ? 'model-removed'
            : 'no-selection'
      throw new ChatError('NO_SELECTABLE_MODEL', { reason })
    }

    return info.selection
  }

  async submit(request: AgentRequest): Promise<RequestSnapshot> {
    const draftText = userTypedText(request.input, request.markedRegions)
    if (
      !draftText.trim() &&
      !(request.attachmentIds && request.attachmentIds.length > 0) &&
      !request.deck?.answers?.length
    )
      throw new RunFailure('REQUEST_EMPTY')
    const selected = await this.readSelection(request.sessionId)
    const prepared =
      request.deck || request.continueDeck
        ? await this.deps.deckPlanner.prepare(request, selected)
        : {
            plan: {
              owner: { kind: 'chat' as const, id: request.sessionId },
              input: request.input,
              selection: selected,
              grants: {
                publicResearch: request.publicResearch === true,
                sourceKinds: ['workspace-files', 'attachments', 'research'] as const,
              },
              stepLimit: 8,
              contributions: [],
            },
          }
    const plan: RunPlan = request.markedRegions?.length
      ? {
          ...prepared.plan,
          contributions: [
            ...prepared.plan.contributions,
            createMarkedRegionsContribution(request.markedRegions, this.deps.readSlideNodeText),
          ],
        }
      : prepared.plan
    await this.deps.preflightResearch(plan.grants.publicResearch)
    try {
      return toChatRequest(
        await this.deps.runs.start(plan, {
          ...prepared.options,
          ...(request.attachmentIds === undefined ? {} : { attachmentIds: request.attachmentIds }),
          ...(request.draftRevision === undefined ? {} : { draftRevision: request.draftRevision, draftText }),
          ...(request.markedRegions === undefined ? {} : { markedRegions: request.markedRegions }),
          ...(request.retryOfRequestId === undefined ? {} : { retryOfRequestId: request.retryOfRequestId }),
        }),
      )
    } catch (error) {
      if (error instanceof RunFailure && error.code === 'RUN_OWNER_BUSY') throw new ChatError('SESSION_BUSY')
      throw error
    }
  }

  async continue(requestId: string): Promise<RequestSnapshot> {
    const request = this.deps.runs.get(requestId)
    if (request.status !== 'paused') throw new ChatError('REQUEST_NOT_PAUSED')
    const latest = this.deps.runs.latest?.(request.owner)
    if (latest !== undefined && latest !== requestId) throw new ChatError('REQUEST_NOT_PAUSED')
    const sessionId = request.owner.id
    const selection = await this.continueSelection(sessionId, request, requestId)
    const continuation = await this.deps.continueGeneration?.(sessionId, requestId, selection)
    const plan: RunPlan = continuation?.plan ?? {
      owner: { kind: 'chat', id: sessionId },
      input: 'Continue from where you paused.',
      selection,
      grants: {
        publicResearch: false,
        sourceKinds: ['workspace-files', 'attachments', 'research'],
      },
      stepLimit: 8,
      contributions: [],
    }
    await this.deps.preflightResearch(plan.grants.publicResearch)
    try {
      return toChatRequest(await this.deps.runs.start(plan, continuation?.options))
    } catch (error) {
      if (error instanceof RunFailure && error.code === 'RUN_OWNER_BUSY') throw new ChatError('SESSION_BUSY')
      throw error
    }
  }

  async compact(sessionId: string): Promise<{ readonly compacted: true; readonly requestId: string }> {
    const info = await this.deps.chats.getInfo(sessionId).catch(() => undefined)
    if (!info) throw new ChatError('SESSION_NOT_FOUND')

    let history: readonly ChatHistoryMessage[]
    try {
      history = await this.deps.chats.read(sessionId)
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'SESSION_CORRUPT')
        throw new ChatError('CHAT_UNREADABLE')
      throw new ChatError('SESSION_UNAVAILABLE')
    }

    if (this.deps.runs.active?.({ kind: 'chat', id: sessionId })) throw new ChatError('SESSION_BUSY')
    if (history.length === 0) throw new RunFailure('REQUEST_EMPTY')
    if (!info.selection) throw new ChatError('MODEL_NOT_SELECTED')
    const selection = await this.readSelection(sessionId)

    const plan: RunPlan = {
      owner: { kind: 'chat', id: sessionId },
      input: 'Summarize the conversation concisely so it can continue.',
      selection,
      grants: { publicResearch: false, sourceKinds: [] },
      stepLimit: 1,
      contributions: [
        {
          name: 'conversation-compact',
          async contribute() {
            return { instructions: [compactInstruction] }
          },
        },
      ],
      async finalize(result, context) {
        if (result.status === 'completed') await context.emit({ kind: 'notice', code: summarizedNotice })
        return result
      },
    }

    let admitted: RunSnapshot
    try {
      admitted = await this.deps.runs.start(plan)
    } catch (error) {
      if (error instanceof RunFailure && error.code === 'RUN_OWNER_BUSY') throw new ChatError('SESSION_BUSY')
      throw error
    }
    if (this.deps.runs.wait) {
      const settled = await this.deps.runs.wait(admitted.requestId)
      if (settled.status !== 'completed') {
        if (settled.status === 'failed') throw new RunFailure(settled.errorCode ?? 'RUNTIME_FAILED')
        throw new ChatError('REQUEST_NOT_COMPLETED')
      }
    }
    return { compacted: true, requestId: admitted.requestId }
  }

  private async continueSelection(sessionId: string, request: RunSnapshot, requestId: string): Promise<ModelSelection> {
    try {
      return await this.readSelection(sessionId)
    } catch (error) {
      const saved = this.deps.runs.selectionOf?.(requestId) ?? snapshotSelection(request)
      if (error instanceof ChatError && error.code === 'NO_SELECTABLE_MODEL' && saved) return saved
      throw error
    }
  }

  get(requestId: string): RequestSnapshot {
    try {
      return toChatRequest(this.deps.runs.get(requestId))
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'SESSION_CORRUPT')
        throw new ChatError('CHAT_UNREADABLE')
      throw error
    }
  }

  decide(requestId: string, approvalId: string, decision: 'allow-once' | 'refuse'): ApprovalView {
    return this.deps.runs.decide(requestId, approvalId, decision)
  }

  events(requestId: string, after: number): readonly RequestEvent[] {
    try {
      return this.deps.runs.events(requestId, after)
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'SESSION_CORRUPT')
        throw new ChatError('CHAT_UNREADABLE')
      throw error
    }
  }

  stop(requestId: string): RequestSnapshot {
    try {
      return toChatRequest(this.deps.runs.stop(requestId))
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'SESSION_CORRUPT')
        throw new ChatError('CHAT_UNREADABLE')
      throw error
    }
  }

  subscribe(listener: (event: RequestEvent) => void): () => void {
    return this.deps.runs.subscribe(listener)
  }
}
