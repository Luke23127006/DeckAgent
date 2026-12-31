import type { DatabaseSync } from 'node:sqlite'
import { decodeAgentRequest, RequestValidationError } from '@deckagent/host-contracts'
import type { QueuedRunRecord, QueuedTurnPayload, RunOwner } from '../runs/ports.ts'
import { DatabaseError } from './records.ts'
import type {
  ActivityRecord,
  ModelSelection,
  ReasoningEffort,
  RequestEvent,
  RequestRecord,
  RunErrorDetail,
  RunStopReason,
  RunUsageView,
} from './records.ts'
import { isErrorDetail, isReasoningEffort, isRequestStatus, isStopReason, validateEvent } from './request-validation.ts'

export const activeRequestFilter = "status IN ('active','waiting_approval')"

/** Notice a runtime saves when the conversation before the request was summarized for the model (FR-079). */
export const summarizedNotice = 'CONVERSATION_SUMMARIZED'

function readOwner(row: Record<string, unknown>): RunOwner {
  if (row.owner_kind !== 'chat') throw new DatabaseError('SESSION_CORRUPT', 'Stored request has an unknown owner kind')
  return { kind: 'chat', id: String(row.owner_id) }
}

function readSelection(row: Record<string, unknown>): ModelSelection {
  const reasoningEffort = readReasoningEffort(row.reasoning_effort)
  return {
    ...(row.runtime_id === null ? {} : { runtimeId: String(row.runtime_id) }),
    provider: String(row.provider),
    model: String(row.model),
    ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
  }
}

function readReasoningEffort(value: unknown): ReasoningEffort | undefined {
  if (value === null || value === undefined) return undefined
  if (!isReasoningEffort(value))
    throw new DatabaseError('SESSION_CORRUPT', 'Stored request has an unknown reasoning effort')
  return value
}

function readStopReason(value: unknown): RunStopReason | undefined {
  if (value === null || value === undefined) return undefined
  if (!isStopReason(value)) throw new DatabaseError('SESSION_CORRUPT', 'Stored request has an unknown stop reason')
  return value
}

function parseStoredErrorDetail(value: unknown): RunErrorDetail | undefined {
  if (value === null || value === undefined) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(String(value))
  } catch {
    throw new DatabaseError('SESSION_CORRUPT', 'Stored request error detail cannot be read')
  }
  if (!isErrorDetail(parsed)) throw new DatabaseError('SESSION_CORRUPT', 'Stored request error detail is invalid')
  return {
    ...(parsed.httpStatus === undefined ? {} : { httpStatus: parsed.httpStatus }),
    ...(parsed.errorType === undefined ? {} : { errorType: parsed.errorType }),
    ...(parsed.stderrTail === undefined ? {} : { stderrTail: parsed.stderrTail }),
    ...(parsed.retryable === undefined ? {} : { retryable: parsed.retryable }),
  }
}

function readOptionalToken(value: unknown): number | undefined {
  if (value === null || value === undefined) return undefined
  const token = Number(value)
  if (!Number.isFinite(token) || token < 0)
    throw new DatabaseError('SESSION_CORRUPT', 'Stored request usage count is invalid')
  return token
}

function readUsage(row: Record<string, unknown>): RunUsageView | undefined {
  if (row.model_calls === null || row.model_calls === undefined) return undefined
  const modelCalls = Number(row.model_calls)
  if (!Number.isSafeInteger(modelCalls) || modelCalls < 0)
    throw new DatabaseError('SESSION_CORRUPT', 'Stored request model call count is invalid')
  const inputTokens = readOptionalToken(row.input_tokens)
  const outputTokens = readOptionalToken(row.output_tokens)
  const contextWindow = readOptionalToken(row.context_window)
  return {
    modelCalls,
    ...(inputTokens === undefined ? {} : { inputTokens }),
    ...(outputTokens === undefined ? {} : { outputTokens }),
    ...(contextWindow === undefined ? {} : { contextWindow }),
  }
}

export function readRequest(db: DatabaseSync, requestId: string): RequestRecord | undefined {
  const row = db
    .prepare(`SELECT r.*, (SELECT COALESCE(MAX(sequence), 0) FROM request_events e WHERE e.request_id = r.id) AS last_sequence,
      EXISTS (SELECT 1 FROM request_events e WHERE e.request_id = r.id AND json_extract(e.payload, '$.kind') = 'notice'
        AND json_extract(e.payload, '$.code') = '${summarizedNotice}') AS summarized
      FROM requests r WHERE id = ?`)
    .get(requestId)
  if (!row) return undefined
  if (!isRequestStatus(row.status)) throw new DatabaseError('SESSION_CORRUPT', 'Stored request has an unknown status')
  const stopReason = readStopReason(row.stop_reason)
  const errorDetail = parseStoredErrorDetail(row.error_detail)
  const usage = readUsage(row)
  return {
    requestId: String(row.id),
    publicResearch:
      db.prepare('SELECT selected FROM request_research WHERE request_id = ?').get(requestId)?.selected === 1,
    owner: readOwner(row),
    status: row.status,
    selection: readSelection(row),
    historyStart: Number(row.history_start),
    startedAt: String(row.started_at),
    ...(row.ended_at === null ? {} : { endedAt: String(row.ended_at) }),
    ...(row.error_code === null ? {} : { errorCode: String(row.error_code) }),
    ...(stopReason === undefined ? {} : { stopReason }),
    ...(errorDetail === undefined ? {} : { errorDetail }),
    ...(usage === undefined ? {} : { usage }),
    lastSequence: Number(row.last_sequence),
    ...(Number(row.summarized) ? { summarized: true as const } : {}),
  }
}

export function requireRequest(db: DatabaseSync, requestId: string): RequestRecord {
  const request = readRequest(db, requestId)
  if (!request) throw new DatabaseError('REQUEST_NOT_FOUND', 'Request does not exist')
  return request
}

export function listRequests(db: DatabaseSync, owner: RunOwner): readonly RequestRecord[] {
  const records: RequestRecord[] = []
  // Queued turns are read through the queue view, not as executed request history.
  for (const row of db
    .prepare("SELECT id FROM requests WHERE owner_kind = ? AND owner_id = ? AND status != 'queued' ORDER BY rowid")
    .all(owner.kind, owner.id)) {
    const record = readRequest(db, String(row.id))
    if (record) records.push(record)
  }
  return records
}

export function activeRequestFor(db: DatabaseSync, owner: RunOwner): string | undefined {
  const row = db
    .prepare(`SELECT id FROM requests WHERE owner_kind = ? AND owner_id = ? AND ${activeRequestFilter}`)
    .get(owner.kind, owner.id)
  return row ? String(row.id) : undefined
}

export function readRequestEvent(requestId: string, row: Record<string, unknown>): RequestEvent {
  let body: unknown
  try {
    body = JSON.parse(String(row.payload))
    validateEvent(body)
  } catch {
    throw new DatabaseError('SESSION_CORRUPT', 'Stored request event does not match the supported format')
  }
  return { ...body, requestId, sequence: Number(row.sequence), timestamp: String(row.created_at) }
}

export function readRequestEvents(db: DatabaseSync, requestId: string, after = 0): readonly RequestEvent[] {
  return db
    .prepare(
      'SELECT sequence, created_at, payload FROM request_events WHERE request_id = ? AND sequence > ? ORDER BY sequence',
    )
    .all(requestId, after)
    .map(row => readRequestEvent(requestId, row))
}

function earliestTimestamp(first: string | undefined, next: string | undefined): string | undefined {
  if (first === undefined) return next
  if (next === undefined) return first
  return next < first ? next : first
}

function latestTimestamp(first: string | undefined, next: string | undefined): string | undefined {
  if (first === undefined) return next
  if (next === undefined) return first
  return next > first ? next : first
}

function mergeActivity(
  existing: ActivityRecord | undefined,
  event: Extract<RequestEvent, { kind: 'activity' }>,
): ActivityRecord {
  const startedAt = earliestTimestamp(existing?.startedAt, event.startedAt)
  const endedAt = latestTimestamp(existing?.endedAt, event.endedAt)
  const summary = event.summary ?? existing?.summary
  const inputPreview = event.inputPreview ?? existing?.inputPreview
  const outputPreview = event.outputPreview ?? existing?.outputPreview
  const errorDetail = event.errorDetail ?? existing?.errorDetail
  return {
    requestId: event.requestId,
    sequence: existing?.sequence ?? event.sequence,
    id: event.id,
    label: event.label,
    type: event.type,
    status: event.status,
    ...(startedAt === undefined ? {} : { startedAt }),
    ...(endedAt === undefined ? {} : { endedAt }),
    ...(summary === undefined ? {} : { summary }),
    ...(inputPreview === undefined ? {} : { inputPreview }),
    ...(outputPreview === undefined ? {} : { outputPreview }),
    ...(errorDetail === undefined ? {} : { errorDetail }),
  }
}

export function readRequestActivities(db: DatabaseSync, owner: RunOwner): readonly ActivityRecord[] {
  const activities = new Map<string, ActivityRecord>()
  for (const row of db
    .prepare(`SELECT e.request_id, e.sequence, e.created_at, e.payload FROM request_events e
        JOIN requests r ON r.id = e.request_id WHERE r.owner_kind = ? AND r.owner_id = ? ORDER BY r.rowid, e.sequence`)
    .all(owner.kind, owner.id)) {
    const event = readRequestEvent(String(row.request_id), row)
    if (event.kind !== 'activity') continue
    const key = `${event.requestId}/${event.id}`
    activities.set(key, mergeActivity(activities.get(key), event))
  }
  // A Map keeps first-insertion order: requests oldest first, activities in the order they started.
  return [...activities.values()]
}

export function assembleRequestText(db: DatabaseSync, requestId: string): string {
  const parts = new Map<string, string>()
  for (const event of readRequestEvents(db, requestId)) {
    if (event.kind === 'text') parts.set(event.part, event.text)
  }
  return [...parts.values()].filter(text => text.trim()).join('\n\n')
}

export function serializeQueuedPayload(payload: QueuedTurnPayload): string {
  return JSON.stringify({
    input: payload.input,
    ...(payload.attachmentIds === undefined ? {} : { attachmentIds: payload.attachmentIds }),
    ...(payload.markedRegions === undefined ? {} : { markedRegions: payload.markedRegions }),
    ...(payload.contextRefs === undefined ? {} : { contextRefs: payload.contextRefs }),
    ...(payload.publicResearch === undefined ? {} : { publicResearch: payload.publicResearch }),
    ...(payload.mode === undefined ? {} : { mode: payload.mode }),
    ...(payload.mcpServerIds === undefined ? {} : { mcpServerIds: payload.mcpServerIds }),
    ...(payload.retryOfRequestId === undefined ? {} : { retryOfRequestId: payload.retryOfRequestId }),
    ...(payload.deck === undefined ? {} : { deck: payload.deck }),
    ...(payload.continueDeck === true ? { continueDeck: true } : {}),
  })
}

export function parseQueuedPayload(raw: unknown): QueuedTurnPayload {
  let parsed: unknown
  try {
    parsed = JSON.parse(String(raw))
  } catch {
    throw new DatabaseError('SESSION_CORRUPT', 'Stored queued request payload cannot be read')
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
    throw new DatabaseError('SESSION_CORRUPT', 'Stored queued request payload is invalid')
  try {
    const request = decodeAgentRequest({ ...parsed, sessionId: 'chat-queued' }, Number.MAX_SAFE_INTEGER)
    return {
      input: request.input,
      ...(request.attachmentIds === undefined ? {} : { attachmentIds: request.attachmentIds }),
      ...(request.markedRegions === undefined ? {} : { markedRegions: request.markedRegions }),
      ...(request.contextRefs === undefined ? {} : { contextRefs: request.contextRefs }),
      ...(request.publicResearch === undefined ? {} : { publicResearch: request.publicResearch }),
      ...(request.mode === undefined ? {} : { mode: request.mode }),
      ...(request.mcpServerIds === undefined ? {} : { mcpServerIds: request.mcpServerIds }),
      ...(request.retryOfRequestId === undefined ? {} : { retryOfRequestId: request.retryOfRequestId }),
      ...(request.deck === undefined ? {} : { deck: request.deck }),
      ...(request.continueDeck === true ? { continueDeck: true as const } : {}),
    }
  } catch (error) {
    if (error instanceof RequestValidationError)
      throw new DatabaseError('SESSION_CORRUPT', 'Stored queued request payload is invalid')
    throw error
  }
}

export function readQueuedRecord(row: Record<string, unknown>): QueuedRunRecord {
  if (row.owner_kind !== 'chat')
    throw new DatabaseError('SESSION_CORRUPT', 'Stored queued request has an unknown owner kind')
  const queueOrder = Number(row.queue_order)
  if (row.queue_order === null || row.queue_order === undefined || !Number.isSafeInteger(queueOrder))
    throw new DatabaseError('SESSION_CORRUPT', 'Stored queued request has an invalid queue order')
  const payload = parseQueuedPayload(row.queued_payload)
  return {
    requestId: String(row.id),
    owner: { kind: 'chat', id: String(row.owner_id) },
    selection: readSelection(row),
    input: payload.input,
    queueOrder,
    createdAt: String(row.started_at),
    payload,
  }
}

export function queuedRow(db: DatabaseSync, requestId: string): Record<string, unknown> | undefined {
  return db.prepare("SELECT * FROM requests WHERE id = ? AND status = 'queued'").get(requestId)
}

export function listQueuedRequests(db: DatabaseSync, owner: RunOwner): readonly QueuedRunRecord[] {
  return db
    .prepare(
      "SELECT * FROM requests WHERE owner_kind = ? AND owner_id = ? AND status = 'queued' ORDER BY queue_order ASC, rowid ASC",
    )
    .all(owner.kind, owner.id)
    .map(row => readQueuedRecord(row))
}

export function readQueuedRequest(db: DatabaseSync, owner: RunOwner, requestId: string): QueuedRunRecord | undefined {
  const row = queuedRow(db, requestId)
  if (!row || String(row.owner_kind) !== owner.kind || String(row.owner_id) !== owner.id) return undefined
  return readQueuedRecord(row)
}

export function nextQueueOrder(db: DatabaseSync, owner: RunOwner): number {
  const row = db
    .prepare(
      "SELECT MAX(queue_order) AS last FROM requests WHERE owner_kind = ? AND owner_id = ? AND status = 'queued'",
    )
    .get(owner.kind, owner.id)
  const last = row?.last === null || row?.last === undefined ? 0 : Number(row.last)
  return (Number.isSafeInteger(last) ? last : 0) + 1
}

export function countQueuedRequests(db: DatabaseSync, owner: RunOwner): number {
  const row = db
    .prepare("SELECT COUNT(*) AS count FROM requests WHERE owner_kind = ? AND owner_id = ? AND status = 'queued'")
    .get(owner.kind, owner.id)
  return Number(row?.count ?? 0)
}
