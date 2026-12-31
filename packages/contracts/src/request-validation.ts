import { z } from 'zod'
import { mcpServerIdPattern } from './mcp.ts'
import {
  approvalDecisions,
  approvalOperations,
  composerModes,
  runStopReasons,
  type AgentRequest,
  type AnswerTopic,
  type ApprovalDecisionBody,
  type ApprovalMetadata,
  type ApprovalView,
  type AttachmentView,
  type ContextRef,
  type DeckRequest,
  type InterviewAnswer,
  type QueueListResponse,
  type QueuedRequestView,
  type RequestEvent,
  type RunErrorDetail,
  type RunUsageView,
} from './requests.ts'
import type { MarkedSlideRegion } from '@deckagent/presentation-document'
import {
  attachmentId,
  entityId,
  errorCode,
  invalidResponse,
  nonEmptyText,
  nonNegativeInt,
  positiveInt,
} from './validation-primitives.ts'

export type RequestValidationCode =
  | 'INVALID_REQUEST'
  | 'INVALID_SESSION'
  | 'INVALID_SELECTION'
  | 'REQUEST_EMPTY'
  | 'REQUEST_TEXT_TOO_LONG'

export class RequestValidationError extends Error {
  public readonly code: RequestValidationCode

  constructor(code: RequestValidationCode, message: string) {
    super(message)
    this.name = 'RequestValidationError'
    this.code = code
  }
}

const requestTextLimit = 16000
const answerLimit = 300

/** The topics that the interview card can answer, in the order of the interview. */
export const answerTopics = [
  'topic',
  'audience',
  'duration',
  'purpose',
  'language',
  'template',
  'design-system',
] as const satisfies readonly AnswerTopic[]

const answerLabels: Readonly<Record<AnswerTopic, string>> = {
  topic: 'Topic',
  audience: 'Audience',
  duration: 'Duration',
  purpose: 'Purpose',
  language: 'Language',
  template: 'Template',
  'design-system': 'Design system',
}

/**
 * The text of a request with selected interview answers: the typed text, then one line for each answer. The Host
 * keeps this text in the history and gives it to the model, so the user sees what DeckAgent received.
 */
export function composeAnswerInput(input: string, answers: readonly InterviewAnswer[] | undefined): string {
  if (!answers?.length) return input
  const lines = ['Selected answers:', ...answers.map(answer => `- ${answerLabels[answer.topic]}: ${answer.value}`)]
  const typed = input.trim()
  return typed ? `${typed}\n\n${lines.join('\n')}` : lines.join('\n')
}

const approvalMetadataSchema = z.strictObject({
  folderPath: z.string().min(1).max(4096).optional(),
  serverId: z.string().min(1).max(100).optional(),
  toolName: z.string().min(1).max(200).optional(),
  readOnlyHint: z.boolean().optional(),
  url: z.string().min(1).max(2048).optional(),
  host: z.string().min(1).max(253).optional(),
})

const approvalDecisionScopeSchema = z.enum(['allow-once', 'allow-chat', 'allow-workspace', 'link-folder'])

const approvalViewSchema = z.strictObject({
  approvalId: entityId,
  requestId: entityId,
  operation: z.enum(approvalOperations),
  target: z.string().min(1).max(4096),
  reason: z.string().min(1).max(500),
  state: z.enum(['pending', 'allowed', 'refused', 'cancelled']),
  metadata: approvalMetadataSchema.optional(),
  decisionScope: approvalDecisionScopeSchema.optional(),
  guidance: z.string().max(500).optional(),
})

const attachmentSchema = z.object({
  attachmentId,
  name: z.string().refine(s => !!s.trim()),
  state: z.enum(['preparing', 'ready', 'rejected']),
  byteSize: nonNegativeInt,
  detectedType: z.string().optional(),
  rejectionCode: errorCode.optional(),
  preparation: z
    .object({
      parserVersion: z.string(),
      capabilities: z.array(z.string()),
      completeness: z.enum(['complete', 'partial']),
      omitted: z.array(z.object({ code: errorCode, entry: z.string().optional() })),
    })
    .optional(),
  source: z
    .object({
      sourceId: z.string().min(1),
      version: positiveInt,
      kind: z.literal('attachment'),
      label: z.string(),
    })
    .optional(),
})

const requestEventBase = {
  requestId: entityId,
  sequence: positiveInt,
  timestamp: z.string(),
}

const nonNegativeFinite = z.number().refine(value => Number.isFinite(value) && value >= 0)

export const runErrorDetailSchema = z.strictObject({
  httpStatus: z.number().int().min(100).max(599).optional(),
  errorType: z.string().max(100).optional(),
  stderrTail: z.string().max(4096).optional(),
  retryable: z.boolean().optional(),
})

export const runUsageViewSchema = z.strictObject({
  modelCalls: nonNegativeInt,
  inputTokens: nonNegativeFinite.optional(),
  outputTokens: nonNegativeFinite.optional(),
  contextWindow: nonNegativeFinite.optional(),
})

const noticeDetailSchema = z
  .record(
    z.string().regex(/^[\w.-]{1,100}$/),
    z.union([z.string().max(4096), z.number().refine(Number.isFinite), z.boolean()]),
  )
  .refine(value => Object.keys(value).length <= 32)

const requestEventSchema = z.discriminatedUnion('kind', [
  z.object({
    ...requestEventBase,
    kind: z.literal('status'),
    status: z.enum(['queued', 'active', 'waiting_approval', 'paused', 'completed', 'failed', 'stopped', 'interrupted']),
    errorCode: errorCode.optional(),
    stopReason: z.enum(runStopReasons).optional(),
    errorDetail: runErrorDetailSchema.optional(),
  }),
  z.object({
    ...requestEventBase,
    kind: z.literal('activity'),
    id: z.string(),
    label: z.string(),
    type: z.enum(['model', 'tool']),
    status: z.enum(['running', 'completed', 'failed', 'stopped']),
    startedAt: z.string().max(100).optional(),
    endedAt: z.string().max(100).optional(),
    summary: z.string().max(200).optional(),
    inputPreview: z.string().max(2048).optional(),
    outputPreview: z.string().max(4096).optional(),
    errorDetail: z.string().max(4096).optional(),
  }),
  z.object({
    ...requestEventBase,
    kind: z.literal('thinking'),
    part: z.string().min(1).max(100),
    text: z.string().max(512_000),
  }),
  z.object({
    ...requestEventBase,
    kind: z.literal('usage'),
    usage: runUsageViewSchema,
  }),
  z.object({
    ...requestEventBase,
    kind: z.literal('text'),
    part: z.string(),
    text: z.string(),
  }),
  z.object({
    ...requestEventBase,
    kind: z.literal('notice'),
    code: errorCode,
    detail: noticeDetailSchema.optional(),
  }),
  z.object({
    ...requestEventBase,
    kind: z.literal('approval'),
    approval: approvalViewSchema,
  }),
])

const deckRequestSchema = z.strictObject({
  action: z.enum(['collect', 'skip', 'revise', 'question', 'clarify', 'restore']),
  expectedBriefVersion: nonNegativeInt,
  expectedOutline: z.strictObject({ outlineId: entityId, version: positiveInt }).nullable(),
  restoreOutlineId: entityId.optional(),
  formatChoice: z.literal('html').optional(),
  imageChoice: z.enum(['none', 'attachments', 'public-research']).optional(),
  imageProviderChoice: z.enum(['tavily', 'commons']).optional(),
  sourceChoice: z
    .strictObject({
      material: z.boolean(),
      modelKnowledge: z.boolean(),
      publicResearch: z.boolean(),
    })
    .optional(),
  answers: z
    .array(z.strictObject({ topic: z.enum(answerTopics), value: z.string() }))
    .min(1)
    .max(answerTopics.length)
    .optional(),
})

export const markedRegionSchema = z.strictObject({
  slideId: entityId,
  nodeId: entityId,
  subPath: z
    .string()
    .regex(/^[\w.-]{1,100}$/)
    .optional(),
  label: nonEmptyText.max(200),
})

const contextRefPathSchema = z
  .string()
  .max(1024)
  .refine(s => s.trim().length > 0 && s.isWellFormed() && !s.includes('\0'))

const contextRefLabelSchema = nonEmptyText.max(200)

function isContextUrl(value: string): boolean {
  if (value.length === 0 || value.length > 2048) return false
  if (
    value.trim() !== value ||
    /\s/.test(value) ||
    value.includes('\\') ||
    value.includes('\0') ||
    !value.isWellFormed()
  )
    return false
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  return url.protocol === 'https:' && !url.username && !url.password && url.hostname.length > 0
}

const contextRefUrlSchema = z.string().max(2048).refine(isContextUrl)

export const contextRefSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('workspace-file'),
    path: contextRefPathSchema,
    label: contextRefLabelSchema.optional(),
  }),
  z.strictObject({
    kind: z.literal('workspace-folder'),
    path: contextRefPathSchema,
    label: contextRefLabelSchema.optional(),
  }),
  z.strictObject({
    kind: z.literal('attachment'),
    attachmentId,
    label: contextRefLabelSchema.optional(),
  }),
  z.strictObject({
    kind: z.literal('slide'),
    slideId: entityId,
    label: contextRefLabelSchema.optional(),
  }),
  z.strictObject({
    kind: z.literal('url'),
    url: contextRefUrlSchema,
    label: contextRefLabelSchema.optional(),
  }),
])

export const contextRefsSchema = z
  .array(contextRefSchema)
  .max(20)
  .superRefine((refs, context) => {
    if (refs.filter(ref => ref.kind === 'url').length > 5)
      context.addIssue({ code: 'custom', message: 'A request can reference at most 5 URLs' })
  })

export const composerModeSchema = z.enum(composerModes)

export const mcpServerIdsSchema = z.array(z.string().regex(mcpServerIdPattern)).max(20)

type ParsedContextRef = z.infer<typeof contextRefSchema>

function contextRefKey(ref: ContextRef): string {
  if (ref.kind === 'workspace-file' || ref.kind === 'workspace-folder') return `${ref.kind}:${ref.path}`
  if (ref.kind === 'attachment') return `attachment:${ref.attachmentId}`
  if (ref.kind === 'url') return `url:${ref.url}`
  return `slide:${ref.slideId}`
}

function buildContextRef(ref: ParsedContextRef): ContextRef {
  const label = ref.label === undefined ? {} : { label: ref.label }
  if (ref.kind === 'workspace-file' || ref.kind === 'workspace-folder')
    return { kind: ref.kind, path: ref.path, ...label }
  if (ref.kind === 'attachment') return { kind: 'attachment', attachmentId: ref.attachmentId, ...label }
  if (ref.kind === 'url') return { kind: 'url', url: ref.url, ...label }
  return { kind: 'slide', slideId: ref.slideId, ...label }
}

/** Builds the deduplicated ContextRef list that is kept on a request or a draft. */
export function buildContextRefs(refs: readonly ParsedContextRef[]): readonly ContextRef[] {
  const seen = new Set<string>()
  const result: ContextRef[] = []
  for (const item of refs) {
    const value = buildContextRef(item)
    const key = contextRefKey(value)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(value)
  }
  return result
}

function buildMarkedRegions(regions: z.infer<typeof markedRegionSchema>[]): MarkedSlideRegion[] {
  return regions.map(region => ({
    slideId: region.slideId,
    nodeId: region.nodeId,
    label: region.label,
    ...(region.subPath === undefined ? {} : { subPath: region.subPath }),
  }))
}

const agentRequestSchema = z.strictObject({
  sessionId: entityId,
  input: z.string(),
  attachmentIds: z.array(attachmentId).optional(),
  draftRevision: nonNegativeInt.optional(),
  publicResearch: z.boolean().optional(),
  deck: deckRequestSchema.optional(),
  continueDeck: z.literal(true).optional(),
  markedRegions: z.array(markedRegionSchema).min(1).max(20).optional(),
  contextRefs: contextRefsSchema.optional(),
  mode: composerModeSchema.optional(),
  mcpServerIds: mcpServerIdsSchema.optional(),
  retryOfRequestId: entityId.optional(),
})

const queuedRequestViewSchema = z.object({
  requestId: entityId,
  sessionId: entityId,
  input: z.string(),
  queueOrder: z.number().int().refine(Number.isSafeInteger),
  createdAt: z.string(),
  attachmentIds: z
    .array(attachmentId)
    .refine(items => new Set(items).size === items.length)
    .optional(),
  markedRegions: z.array(markedRegionSchema).max(20).optional(),
  contextRefs: contextRefsSchema.optional(),
  publicResearch: z.boolean().optional(),
  mode: composerModeSchema.optional(),
  mcpServerIds: mcpServerIdsSchema.optional(),
})

const queueListResponseSchema = z.object({
  sessionId: entityId,
  items: z.array(queuedRequestViewSchema),
})

const queueUpdateBodySchema = z.strictObject({
  input: z
    .string()
    .max(requestTextLimit)
    .refine(s => s.trim().length > 0 && s.isWellFormed()),
})

const queueReorderBodySchema = z.strictObject({
  requestIds: z.array(entityId).refine(ids => new Set(ids).size === ids.length),
})

const approvalDecisionBodySchema = z
  .strictObject({
    decision: z.enum(approvalDecisions),
    guidance: z
      .string()
      .transform(value => value.trim())
      .refine(value => value.length <= 500 && value.isWellFormed())
      .optional(),
  })
  .superRefine((body, context) => {
    if (body.guidance !== undefined && body.decision !== 'refuse')
      context.addIssue({ code: 'custom', message: 'Guidance is only allowed with a refusal' })
  })

function buildApprovalMetadata(data: z.infer<typeof approvalMetadataSchema>): ApprovalMetadata {
  return {
    ...(data.folderPath === undefined ? {} : { folderPath: data.folderPath }),
    ...(data.serverId === undefined ? {} : { serverId: data.serverId }),
    ...(data.toolName === undefined ? {} : { toolName: data.toolName }),
    ...(data.readOnlyHint === undefined ? {} : { readOnlyHint: data.readOnlyHint }),
    ...(data.url === undefined ? {} : { url: data.url }),
    ...(data.host === undefined ? {} : { host: data.host }),
  }
}

function buildApprovalView(data: z.infer<typeof approvalViewSchema>): ApprovalView {
  return {
    approvalId: data.approvalId,
    requestId: data.requestId,
    operation: data.operation,
    target: data.target,
    reason: data.reason,
    state: data.state,
    ...(data.metadata === undefined ? {} : { metadata: buildApprovalMetadata(data.metadata) }),
    ...(data.decisionScope === undefined ? {} : { decisionScope: data.decisionScope }),
    ...(data.guidance === undefined ? {} : { guidance: data.guidance }),
  }
}

/** Decodes the approval of a decision reply or a request snapshot. */
export function decodeApprovalView(value: unknown): ApprovalView {
  const parsed = approvalViewSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  return buildApprovalView(parsed.data)
}

export function decodeAttachment(value: unknown): AttachmentView {
  const parsed = attachmentSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  const data = parsed.data
  return {
    attachmentId: data.attachmentId,
    name: data.name,
    state: data.state,
    byteSize: data.byteSize,
    ...(data.detectedType !== undefined ? { detectedType: data.detectedType } : {}),
    ...(data.rejectionCode !== undefined ? { rejectionCode: data.rejectionCode } : {}),
    ...(data.source !== undefined ? { source: data.source } : {}),
    ...(data.preparation !== undefined
      ? {
          preparation: {
            parserVersion: data.preparation.parserVersion,
            capabilities: data.preparation.capabilities,
            completeness: data.preparation.completeness,
            omitted: data.preparation.omitted.map(item => ({
              code: item.code,
              ...(item.entry !== undefined ? { entry: item.entry } : {}),
            })),
          },
        }
      : {}),
  }
}

export function buildErrorDetail(data: z.infer<typeof runErrorDetailSchema>): RunErrorDetail {
  return {
    ...(data.httpStatus !== undefined ? { httpStatus: data.httpStatus } : {}),
    ...(data.errorType !== undefined ? { errorType: data.errorType } : {}),
    ...(data.stderrTail !== undefined ? { stderrTail: data.stderrTail } : {}),
    ...(data.retryable !== undefined ? { retryable: data.retryable } : {}),
  }
}

export function buildUsageView(data: z.infer<typeof runUsageViewSchema>): RunUsageView {
  return {
    modelCalls: data.modelCalls,
    ...(data.inputTokens !== undefined ? { inputTokens: data.inputTokens } : {}),
    ...(data.outputTokens !== undefined ? { outputTokens: data.outputTokens } : {}),
    ...(data.contextWindow !== undefined ? { contextWindow: data.contextWindow } : {}),
  }
}

/** Only the documented event shapes; anything else is a broken stream, never rendered. */
export function requestEvent(value: unknown): RequestEvent {
  const parsed = requestEventSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()

  const data = parsed.data
  const base = { requestId: data.requestId, sequence: data.sequence, timestamp: data.timestamp }
  if (data.kind === 'status') {
    const errorDetail = data.errorDetail === undefined ? undefined : buildErrorDetail(data.errorDetail)
    return {
      ...base,
      kind: 'status',
      status: data.status,
      ...(data.errorCode !== undefined ? { errorCode: data.errorCode } : {}),
      ...(data.stopReason !== undefined ? { stopReason: data.stopReason } : {}),
      ...(errorDetail !== undefined ? { errorDetail } : {}),
    }
  }

  if (data.kind === 'activity') {
    return {
      ...base,
      kind: 'activity',
      id: data.id,
      label: data.label,
      type: data.type,
      status: data.status,
      ...(data.startedAt !== undefined ? { startedAt: data.startedAt } : {}),
      ...(data.endedAt !== undefined ? { endedAt: data.endedAt } : {}),
      ...(data.summary !== undefined ? { summary: data.summary } : {}),
      ...(data.inputPreview !== undefined ? { inputPreview: data.inputPreview } : {}),
      ...(data.outputPreview !== undefined ? { outputPreview: data.outputPreview } : {}),
      ...(data.errorDetail !== undefined ? { errorDetail: data.errorDetail } : {}),
    }
  }

  if (data.kind === 'thinking') {
    return { ...base, kind: 'thinking', part: data.part, text: data.text }
  }

  if (data.kind === 'usage') {
    return { ...base, kind: 'usage', usage: buildUsageView(data.usage) }
  }

  if (data.kind === 'text') {
    return { ...base, kind: 'text', part: data.part, text: data.text }
  }

  if (data.kind === 'notice') {
    return {
      ...base,
      kind: 'notice',
      code: data.code,
      ...(data.detail !== undefined ? { detail: { ...data.detail } } : {}),
    }
  }

  if (data.approval.requestId !== data.requestId) return invalidResponse()
  return { ...base, kind: 'approval', approval: buildApprovalView(data.approval) }
}

function decodeDeckRequest(deck: z.infer<typeof deckRequestSchema>): DeckRequest {
  if (deck.restoreOutlineId !== undefined && deck.action !== 'restore') {
    throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
  }
  if (deck.imageProviderChoice !== undefined && deck.imageChoice !== 'public-research') {
    throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
  }
  const answers = deck.answers?.map(answer => ({ topic: answer.topic, value: answer.value.trim() }))
  if (
    answers !== undefined &&
    (deck.action !== 'collect' ||
      new Set(answers.map(answer => answer.topic)).size !== answers.length ||
      answers.some(answer => !answer.value || [...answer.value].length > answerLimit || !answer.value.isWellFormed()))
  ) {
    throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
  }
  return {
    action: deck.action,
    expectedBriefVersion: deck.expectedBriefVersion,
    expectedOutline: deck.expectedOutline,
    ...(deck.formatChoice !== undefined ? { formatChoice: deck.formatChoice } : {}),
    ...(deck.imageChoice !== undefined ? { imageChoice: deck.imageChoice } : {}),
    ...(deck.imageProviderChoice !== undefined ? { imageProviderChoice: deck.imageProviderChoice } : {}),
    ...(deck.restoreOutlineId !== undefined ? { restoreOutlineId: deck.restoreOutlineId } : {}),
    ...(deck.sourceChoice !== undefined ? { sourceChoice: deck.sourceChoice } : {}),
    ...(answers !== undefined ? { answers } : {}),
  }
}

export function decodeAgentRequest(value: unknown, maxAttachments: number): AgentRequest {
  const parsed = agentRequestSchema.safeParse(value)
  if (!parsed.success) {
    throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
  }

  const data = parsed.data
  if (
    data.continueDeck === true &&
    (data.deck !== undefined || (data.attachmentIds !== undefined && data.attachmentIds.length > 0))
  ) {
    throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
  }

  const deck = data.deck !== undefined ? decodeDeckRequest(data.deck) : undefined
  const ids = data.attachmentIds
  if (ids !== undefined && (ids.length > maxAttachments || new Set(ids).size !== ids.length)) {
    throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
  }
  // Selected interview answers are content too: a request may carry only them.
  if (!data.input.trim() && !(ids !== undefined && ids.length > 0) && !deck?.answers?.length) {
    throw new RequestValidationError('REQUEST_EMPTY', 'Request input is empty')
  }
  if ([...composeAnswerInput(data.input, deck?.answers)].length > requestTextLimit) {
    throw new RequestValidationError('REQUEST_TEXT_TOO_LONG', 'Request input exceeds the character limit')
  }
  if (!data.input.isWellFormed()) {
    throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
  }

  return {
    ...(data.continueDeck === true ? { continueDeck: true } : {}),
    ...(deck !== undefined ? { deck } : {}),
    sessionId: data.sessionId,
    input: data.input,
    ...(data.publicResearch !== undefined ? { publicResearch: data.publicResearch } : {}),
    ...(ids !== undefined ? { attachmentIds: ids } : {}),
    ...(data.draftRevision !== undefined ? { draftRevision: data.draftRevision } : {}),
    ...(data.markedRegions !== undefined ? { markedRegions: buildMarkedRegions(data.markedRegions) } : {}),
    ...(data.contextRefs !== undefined ? { contextRefs: buildContextRefs(data.contextRefs) } : {}),
    ...(data.mode !== undefined ? { mode: data.mode } : {}),
    ...(data.mcpServerIds !== undefined ? { mcpServerIds: data.mcpServerIds } : {}),
    ...(data.retryOfRequestId !== undefined ? { retryOfRequestId: data.retryOfRequestId } : {}),
  }
}

export function decodeApprovalDecisionBody(value: unknown): ApprovalDecisionBody {
  const parsed = approvalDecisionBodySchema.safeParse(value)
  if (!parsed.success) {
    throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
  }
  const { decision, guidance } = parsed.data
  return {
    decision,
    ...(guidance === undefined || guidance.length === 0 ? {} : { guidance }),
  }
}

export function decodeQueueUpdateBody(value: unknown): { readonly input: string } {
  const parsed = queueUpdateBodySchema.safeParse(value)
  if (!parsed.success) throw new RequestValidationError('INVALID_REQUEST', 'Queue update payload is invalid')
  return { input: parsed.data.input }
}

export function decodeQueueReorderBody(value: unknown): { readonly requestIds: readonly string[] } {
  const parsed = queueReorderBodySchema.safeParse(value)
  if (!parsed.success) throw new RequestValidationError('INVALID_REQUEST', 'Queue reorder payload is invalid')
  return { requestIds: parsed.data.requestIds }
}

export function decodeQueueListResponse(value: unknown): QueueListResponse {
  const parsed = queueListResponseSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  const { sessionId, items } = parsed.data
  return {
    sessionId,
    items: items.map(
      (item): QueuedRequestView => ({
        requestId: item.requestId,
        sessionId: item.sessionId,
        input: item.input,
        queueOrder: item.queueOrder,
        createdAt: item.createdAt,
        ...(item.attachmentIds === undefined ? {} : { attachmentIds: item.attachmentIds }),
        ...(item.markedRegions === undefined ? {} : { markedRegions: buildMarkedRegions(item.markedRegions) }),
        ...(item.contextRefs === undefined ? {} : { contextRefs: buildContextRefs(item.contextRefs) }),
        ...(item.publicResearch === undefined ? {} : { publicResearch: item.publicResearch }),
        ...(item.mode === undefined ? {} : { mode: item.mode }),
        ...(item.mcpServerIds === undefined ? {} : { mcpServerIds: item.mcpServerIds }),
      }),
    ),
  }
}
