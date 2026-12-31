import { DatabaseError } from './records.ts'
import type {
  ActivityStatus,
  ReasoningEffort,
  RequestEventBody,
  RequestStatus,
  ResearchSource,
  RunErrorDetail,
  RunStopReason,
  RunUsageView,
} from './records.ts'

const requestStatuses: readonly RequestStatus[] = [
  'queued',
  'active',
  'waiting_approval',
  'paused',
  'completed',
  'failed',
  'stopped',
  'interrupted',
]

const activityStatuses: readonly ActivityStatus[] = ['running', 'completed', 'failed', 'stopped']
const stopReasons: readonly RunStopReason[] = ['step-limit', 'budget-exceeded']

const reasoningEffortValues: readonly ReasoningEffort[] = [
  'default',
  'off',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
]

export const requestCodePattern = /^[A-Z][A-Z0-9_]{0,63}$/
export const requestIdPattern = /^[\w.:-]{1,200}$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hasOnlyKeys(record: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(record).every(key => allowed.includes(key))
}

function isOptionalBoundedString(value: unknown, max: number): boolean {
  return value === undefined || (typeof value === 'string' && value.length <= max)
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

export function isRequestStatus(value: unknown): value is RequestStatus {
  return typeof value === 'string' && requestStatuses.some(status => status === value)
}

export function isActivityStatus(value: unknown): value is ActivityStatus {
  return typeof value === 'string' && activityStatuses.some(status => status === value)
}

export function isStopReason(value: unknown): value is RunStopReason {
  return typeof value === 'string' && stopReasons.some(reason => reason === value)
}

export function isReasoningEffort(value: unknown): value is ReasoningEffort {
  return typeof value === 'string' && reasoningEffortValues.some(effort => effort === value)
}

export function isErrorDetail(value: unknown): value is RunErrorDetail {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ['httpStatus', 'errorType', 'stderrTail', 'retryable']) ||
    (value.httpStatus !== undefined &&
      (typeof value.httpStatus !== 'number' ||
        !Number.isSafeInteger(value.httpStatus) ||
        value.httpStatus < 100 ||
        value.httpStatus > 599)) ||
    (value.errorType !== undefined && (typeof value.errorType !== 'string' || value.errorType.length > 100)) ||
    (value.stderrTail !== undefined && (typeof value.stderrTail !== 'string' || value.stderrTail.length > 4096)) ||
    (value.retryable !== undefined && typeof value.retryable !== 'boolean')
  )
    return false
  return true
}

export function isUsageView(value: unknown): value is RunUsageView {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ['modelCalls', 'inputTokens', 'outputTokens', 'contextWindow']) ||
    typeof value.modelCalls !== 'number' ||
    !Number.isSafeInteger(value.modelCalls) ||
    value.modelCalls < 0
  )
    return false
  return (
    (value.inputTokens === undefined || isFiniteNonNegative(value.inputTokens)) &&
    (value.outputTokens === undefined || isFiniteNonNegative(value.outputTokens)) &&
    (value.contextWindow === undefined || isFiniteNonNegative(value.contextWindow))
  )
}

function isNoticeDetail(value: unknown): boolean {
  if (!isRecord(value) || Object.keys(value).length > 32) return false
  return Object.entries(value).every(
    ([key, item]) =>
      /^[\w.-]{1,100}$/.test(key) &&
      ((typeof item === 'string' && item.length <= 4096) ||
        (typeof item === 'number' && Number.isFinite(item)) ||
        typeof item === 'boolean'),
  )
}

function isApprovalMetadata(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false
  if (!hasOnlyKeys(value, ['folderPath', 'serverId', 'toolName', 'readOnlyHint', 'url', 'host'])) return false
  return (
    (value.folderPath === undefined ||
      (typeof value.folderPath === 'string' && value.folderPath.length > 0 && value.folderPath.length <= 4096)) &&
    (value.serverId === undefined ||
      (typeof value.serverId === 'string' && value.serverId.length > 0 && value.serverId.length <= 100)) &&
    (value.toolName === undefined ||
      (typeof value.toolName === 'string' && value.toolName.length > 0 && value.toolName.length <= 200)) &&
    (value.readOnlyHint === undefined || typeof value.readOnlyHint === 'boolean') &&
    (value.url === undefined || (typeof value.url === 'string' && value.url.length > 0 && value.url.length <= 2048)) &&
    (value.host === undefined || (typeof value.host === 'string' && value.host.length > 0 && value.host.length <= 253))
  )
}

const approvalOperationValues = ['read-file', 'mcp-tool-call', 'web-fetch'] as const
const approvalDecisionScopeValues = ['allow-once', 'allow-chat', 'allow-workspace', 'link-folder'] as const

function isApprovalBody(value: Record<string, unknown>): boolean {
  if (!hasOnlyKeys(value, ['kind', 'approval']) || !isRecord(value.approval)) return false
  const approval = value.approval
  return (
    hasOnlyKeys(approval, [
      'approvalId',
      'requestId',
      'operation',
      'target',
      'reason',
      'state',
      'metadata',
      'decisionScope',
      'guidance',
    ]) &&
    typeof approval.approvalId === 'string' &&
    requestIdPattern.test(approval.approvalId) &&
    typeof approval.requestId === 'string' &&
    requestIdPattern.test(approval.requestId) &&
    approvalOperationValues.some(operation => operation === approval.operation) &&
    typeof approval.target === 'string' &&
    approval.target.length > 0 &&
    approval.target.length <= 4096 &&
    typeof approval.reason === 'string' &&
    approval.reason.length > 0 &&
    approval.reason.length <= 500 &&
    ['pending', 'allowed', 'refused', 'cancelled'].includes(String(approval.state)) &&
    (approval.metadata === undefined || isApprovalMetadata(approval.metadata)) &&
    (approval.decisionScope === undefined ||
      approvalDecisionScopeValues.some(scope => scope === approval.decisionScope)) &&
    (approval.guidance === undefined || (typeof approval.guidance === 'string' && approval.guidance.length <= 500))
  )
}

/** Only the documented shapes are saved; anything else is refused instead of stored as an opaque blob. */
export function validateEvent(value: unknown): asserts value is RequestEventBody {
  let valid = false
  if (isRecord(value)) {
    if (value.kind === 'status') {
      valid =
        isRequestStatus(value.status) &&
        hasOnlyKeys(value, ['kind', 'status', 'errorCode', 'stopReason', 'errorDetail']) &&
        (value.errorCode === undefined ||
          (typeof value.errorCode === 'string' && requestCodePattern.test(value.errorCode))) &&
        (value.stopReason === undefined || isStopReason(value.stopReason)) &&
        (value.errorDetail === undefined || isErrorDetail(value.errorDetail))
    } else if (value.kind === 'activity') {
      valid =
        hasOnlyKeys(value, [
          'kind',
          'id',
          'label',
          'type',
          'status',
          'startedAt',
          'endedAt',
          'summary',
          'inputPreview',
          'outputPreview',
          'errorDetail',
        ]) &&
        typeof value.id === 'string' &&
        requestIdPattern.test(value.id) &&
        typeof value.label === 'string' &&
        value.label.length > 0 &&
        value.label.length <= 100 &&
        (value.type === 'model' || value.type === 'tool') &&
        isActivityStatus(value.status) &&
        isOptionalBoundedString(value.startedAt, 100) &&
        isOptionalBoundedString(value.endedAt, 100) &&
        isOptionalBoundedString(value.summary, 200) &&
        isOptionalBoundedString(value.inputPreview, 2048) &&
        isOptionalBoundedString(value.outputPreview, 4096) &&
        isOptionalBoundedString(value.errorDetail, 4096)
    } else if (value.kind === 'thinking') {
      valid =
        hasOnlyKeys(value, ['kind', 'part', 'text']) &&
        typeof value.part === 'string' &&
        value.part.length > 0 &&
        value.part.length <= 100 &&
        typeof value.text === 'string' &&
        value.text.length <= 512_000
    } else if (value.kind === 'usage') {
      valid = hasOnlyKeys(value, ['kind', 'usage']) && isUsageView(value.usage)
    } else if (value.kind === 'text') {
      valid =
        hasOnlyKeys(value, ['kind', 'part', 'text']) &&
        typeof value.part === 'string' &&
        requestIdPattern.test(value.part) &&
        typeof value.text === 'string' &&
        value.text.length <= 1_000_000
    } else if (value.kind === 'notice') {
      valid =
        hasOnlyKeys(value, ['kind', 'code', 'detail']) &&
        typeof value.code === 'string' &&
        requestCodePattern.test(value.code) &&
        (value.detail === undefined || isNoticeDetail(value.detail))
    } else if (value.kind === 'approval') {
      valid = isApprovalBody(value)
    }
  }
  if (!valid) throw new DatabaseError('REQUEST_EVENT', 'Request event does not match the supported format')
}

const researchSourceKeys = [
  'sourceId',
  'version',
  'kind',
  'provider',
  'query',
  'title',
  'url',
  'content',
  'partial',
  'fingerprint',
  'retrievedAt',
  'providerRequestId',
  'location',
] as const

const researchSourceProviderValues = ['tavily', 'brave', 'exa', 'searxng', 'web-fetch'] as const

function isResearchSourceProvider(value: unknown): value is ResearchSource['provider'] {
  return researchSourceProviderValues.some(provider => provider === value)
}

export function parseResearchSource(raw: string): ResearchSource {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new DatabaseError('SESSION_CORRUPT', 'Stored research source does not match the supported format')
  }
  if (
    !isRecord(parsed) ||
    !hasOnlyKeys(parsed, researchSourceKeys) ||
    typeof parsed.sourceId !== 'string' ||
    parsed.version !== 1 ||
    parsed.kind !== 'research' ||
    !isResearchSourceProvider(parsed.provider) ||
    typeof parsed.query !== 'string' ||
    typeof parsed.title !== 'string' ||
    typeof parsed.url !== 'string' ||
    typeof parsed.content !== 'string' ||
    parsed.partial !== true ||
    typeof parsed.fingerprint !== 'string' ||
    typeof parsed.retrievedAt !== 'string' ||
    (parsed.providerRequestId !== undefined && typeof parsed.providerRequestId !== 'string') ||
    !isRecord(parsed.location) ||
    !hasOnlyKeys(parsed.location, ['kind', 'start', 'end']) ||
    parsed.location.kind !== 'research-result' ||
    parsed.location.start !== 0 ||
    typeof parsed.location.end !== 'number' ||
    !Number.isSafeInteger(parsed.location.end) ||
    parsed.location.end < 0
  ) {
    throw new DatabaseError('SESSION_CORRUPT', 'Stored research source does not match the supported format')
  }
  return {
    sourceId: parsed.sourceId,
    version: 1,
    kind: 'research',
    provider: parsed.provider,
    query: parsed.query,
    title: parsed.title,
    url: parsed.url,
    content: parsed.content,
    partial: true,
    fingerprint: parsed.fingerprint,
    retrievedAt: parsed.retrievedAt,
    ...(parsed.providerRequestId !== undefined ? { providerRequestId: parsed.providerRequestId } : {}),
    location: { kind: 'research-result', start: 0, end: parsed.location.end },
  }
}
