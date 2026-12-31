import { createHash, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { MarkedSlideRegion, SessionGrantView } from '@deckagent/host-contracts'
import type {
  EnqueueRunInput,
  FailedQueuedRunRecord,
  QueuedRunRecord,
  RemovedQueuedRunRecord,
  RunFinishMeta,
  RunOwner,
  RunStore,
} from '../runs/ports.ts'
import { maxQueuedRequestsPerChat } from '../runs/ports.ts'
import { ApprovalLog } from './approvals.ts'
import { DatabaseError } from './records.ts'
import type {
  ActivityRecord,
  ActivityStatus,
  ApprovalOperation,
  ModelSelection,
  RequestEvent,
  RequestEventBody,
  RequestRecord,
  ResearchSource,
  RunErrorDetail,
  RuntimeBinding,
  TerminalStatus,
} from './records.ts'
import {
  activeRequestFilter,
  activeRequestFor,
  assembleRequestText,
  countQueuedRequests,
  listRequests,
  listQueuedRequests,
  nextQueueOrder,
  queuedRow,
  readQueuedRecord,
  readRequest,
  readRequestActivities,
  readRequestEvents,
  requireRequest,
  serializeQueuedPayload,
} from './request-queries.ts'
import {
  readResearchSources,
  readSourceCatalogue,
  reserveResearchAttempt,
  saveResearchResults,
  saveSourceRead,
} from './request-sources.ts'
import {
  isErrorDetail,
  isStopReason,
  isUsageView,
  requestCodePattern,
  requestIdPattern,
  validateEvent,
} from './request-validation.ts'
import { deleteRuntimeBinding, readRuntimeBinding, saveRuntimeBinding } from './runtime-bindings.ts'
import type { ChatDatabase } from './chat-database.ts'

export { summarizedNotice } from './request-queries.ts'

export interface RunAdmitInput {
  readonly publicResearch?: boolean
  readonly requestId: string
  readonly owner: RunOwner
  readonly input: string
  readonly selection: ModelSelection
  readonly attachmentIds?: readonly string[]
  readonly draftRevision?: number
  /** The text that the user typed, when the request text also holds selected answers. The draft check uses it. */
  readonly draftText?: string
  readonly markedRegions?: readonly MarkedSlideRegion[]
  readonly retryOfRequestId?: string
}

export interface RunStoreHooks {
  beforeAdmit?(input: RunAdmitInput): { readonly historyStart: number; readonly messageSequence?: number }
  afterAdmit?(input: RunAdmitInput, messageSequence: number | undefined): void
  beforeQueuedAdmit?(input: EnqueueRunInput): { readonly historyStart: number; readonly messageSequence?: number }
  afterQueuedAdmit?(input: EnqueueRunInput, messageSequence: number | undefined): void
  afterEnqueue?(input: EnqueueRunInput): void
  onSettle?(owner: RunOwner, status: TerminalStatus, text: string): void
  onChatsChanged?(version: number): void
}

function parseOwnerKey(ownerKey: string): { readonly kind: string; readonly id: string } | undefined {
  const index = ownerKey.indexOf(':')
  if (index <= 0 || index === ownerKey.length - 1) return undefined
  return { kind: ownerKey.slice(0, index), id: ownerKey.slice(index + 1) }
}

function copyErrorDetail(detail: RunErrorDetail): RunErrorDetail {
  return {
    ...(detail.httpStatus !== undefined ? { httpStatus: detail.httpStatus } : {}),
    ...(detail.errorType !== undefined ? { errorType: detail.errorType } : {}),
    ...(detail.stderrTail !== undefined ? { stderrTail: detail.stderrTail } : {}),
    ...(detail.retryable !== undefined ? { retryable: detail.retryable } : {}),
  }
}

function validateFinishMeta(meta: RunFinishMeta | undefined): void {
  if (meta?.stopReason !== undefined && !isStopReason(meta.stopReason))
    throw new DatabaseError('REQUEST_EVENT', 'Invalid stop reason')
  if (meta?.errorDetail !== undefined && !isErrorDetail(meta.errorDetail))
    throw new DatabaseError('REQUEST_EVENT', 'Invalid error detail')
  if (meta?.usage !== undefined && !isUsageView(meta.usage))
    throw new DatabaseError('REQUEST_EVENT', 'Invalid usage total')
}

const grantOperationValues: readonly ApprovalOperation[] = ['read-file', 'mcp-tool-call', 'web-fetch']

function isGrantOperation(value: unknown): value is ApprovalOperation {
  return typeof value === 'string' && grantOperationValues.some(operation => operation === value)
}

function readSessionGrant(row: Record<string, unknown>): SessionGrantView {
  const operation = row.operation
  if (!isGrantOperation(operation)) throw new DatabaseError('SESSION_CORRUPT', 'Stored grant operation is unreadable')
  return {
    id: String(row.id),
    operation,
    scopeKey: String(row.scope_key),
    createdAt: String(row.created_at),
  }
}

/**
 * Durable run store backed by `ChatDatabase` (schema v12). Owns `requests`, `request_events`,
 * `request_approvals`, `session_grants`, `runtime_bindings`, `source_reads`, `request_research` and `research_sources`.
 */
export class SqliteRunStore implements RunStore {
  private readonly db: DatabaseSync
  readonly approvals: ApprovalLog

  constructor(
    private readonly sessionDb: ChatDatabase,
    private readonly hooks: RunStoreHooks = {},
  ) {
    this.db = sessionDb.db
    this.approvals = new ApprovalLog(this.db, {
      run: operation => this.sessionDb.run(operation),
      transaction: operation => this.sessionDb.transaction(operation),
      assertActive: requestId => {
        const request = requireRequest(this.db, requestId)
        if (request.status !== 'active' && request.status !== 'waiting_approval')
          throw new DatabaseError('REQUEST_CLOSED', 'The request has ended')
      },
      insert: (requestId, event, timestamp) => {
        const saved = this.insert(requestId, event, timestamp ?? new Date().toISOString())
        if (event.kind === 'status' && (event.status === 'waiting_approval' || event.status === 'active'))
          this.bumpChatsVersion()
        return saved
      },
    })
  }

  /**
   * Admission: runs `beforeAdmit`, inserts the active run, runs `afterAdmit`, and saves the initial status event
   * inside one `ChatDatabase` transaction. One active run is allowed per `(owner_kind, owner_id)`.
   */
  admit(input: RunAdmitInput): RequestRecord {
    return this.sessionDb.transaction(() => {
      if (!requestIdPattern.test(input.requestId)) throw new DatabaseError('SESSION_CONFIG', 'Invalid request ID')
      if (
        this.db
          .prepare(`SELECT 1 FROM requests WHERE owner_kind = ? AND owner_id = ? AND ${activeRequestFilter}`)
          .get(input.owner.kind, input.owner.id)
      )
        throw new DatabaseError('RUN_OWNER_BUSY', 'The run owner already has an active request')

      const prepared = this.hooks.beforeAdmit?.(input) ?? { historyStart: 0 }
      const now = new Date().toISOString()

      this.db
        .prepare(
          `INSERT INTO requests (id, owner_kind, owner_id, status, provider, model, runtime_id, reasoning_effort, history_start, started_at)
           VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          input.requestId,
          input.owner.kind,
          input.owner.id,
          input.selection.provider,
          input.selection.model,
          input.selection.runtimeId ?? null,
          input.selection.reasoningEffort ?? null,
          prepared.historyStart,
          now,
        )

      this.db
        .prepare('INSERT INTO request_research (request_id, selected) VALUES (?, ?)')
        .run(input.requestId, input.publicResearch === true ? 1 : 0)

      this.hooks.afterAdmit?.(input, prepared.messageSequence)
      this.insert(input.requestId, { kind: 'status', status: 'active' }, now)
      return requireRequest(this.db, input.requestId)
    })
  }

  /** Persist one event of an active request. A request that ended accepts no more writes. */
  append(requestId: string, event: RequestEventBody): RequestEvent {
    validateEvent(event)
    return this.sessionDb.transaction(() => {
      const request = requireRequest(this.db, requestId)
      if (request.status !== 'active' && request.status !== 'waiting_approval')
        throw new DatabaseError('REQUEST_CLOSED', 'The request has ended')
      if (event.kind === 'status' || event.kind === 'approval')
        throw new DatabaseError('REQUEST_EVENT', 'Status and approvals are owned by Host operations')
      return this.insert(requestId, event, new Date().toISOString())
    })
  }

  /** End an active request once, settling activities, assistant text and terminal status in one transaction. */
  finish(
    requestId: string,
    status: TerminalStatus,
    errorCode?: string,
    meta?: RunFinishMeta,
  ): readonly RequestEvent[] | undefined {
    if (errorCode !== undefined && !requestCodePattern.test(errorCode))
      throw new DatabaseError('REQUEST_EVENT', 'Invalid error code')
    validateFinishMeta(meta)
    return this.sessionDb.transaction(() => this.settle(requestId, status, errorCode, meta))
  }

  /** Host start: every request left active by an earlier run did not finish. Nothing is started again (FR-019). */
  interruptActive(): number {
    return this.sessionDb.transaction(() => {
      const rows = this.db
        .prepare(
          `SELECT r.id, r.started_at,
            (SELECT MAX(e.created_at) FROM request_events e WHERE e.request_id = r.id) AS last_at
           FROM requests r WHERE ${activeRequestFilter}`,
        )
        .all()
      for (const row of rows) {
        const endedAt = row.last_at === null || row.last_at === undefined ? String(row.started_at) : String(row.last_at)
        this.settle(String(row.id), 'interrupted', 'HOST_RESTARTED', undefined, endedAt)
      }
      return rows.length
    })
  }

  get(requestId: string): RequestRecord | undefined {
    return this.sessionDb.run(() => readRequest(this.db, requestId))
  }

  list(owner: RunOwner): readonly RequestRecord[] {
    return this.sessionDb.run(() => listRequests(this.db, owner))
  }

  activeFor(owner: RunOwner): string | undefined {
    return this.sessionDb.run(() => activeRequestFor(this.db, owner))
  }

  events(requestId: string, after = 0): readonly RequestEvent[] {
    return this.sessionDb.run(() => readRequestEvents(this.db, requestId, after))
  }

  activities(owner: RunOwner): readonly ActivityRecord[] {
    return this.sessionDb.run(() => readRequestActivities(this.db, owner))
  }

  text(requestId: string): string {
    return this.sessionDb.run(() => assembleRequestText(this.db, requestId))
  }

  binding(ownerKey: string): RuntimeBinding | undefined {
    return this.sessionDb.run(() => readRuntimeBinding(this.db, ownerKey))
  }

  bind(binding: RuntimeBinding): void {
    this.sessionDb.transaction(() => saveRuntimeBinding(this.db, binding))
  }

  unbind(ownerKey: string): void {
    this.sessionDb.run(() => deleteRuntimeBinding(this.db, ownerKey))
  }

  lastCompletedRequestId(ownerKey: string, currentRequestId: string): string | undefined {
    return this.sessionDb.run(() => {
      const owner = parseOwnerKey(ownerKey)
      if (!owner) return undefined
      const row = this.db
        .prepare(
          `SELECT id FROM requests
           WHERE owner_kind = ? AND owner_id = ? AND id != ? AND status != 'queued'
           ORDER BY rowid DESC LIMIT 1`,
        )
        .get(owner.kind, owner.id, currentRequestId)
      return row ? String(row.id) : undefined
    })
  }

  sourceCatalogue(sessionId: string) {
    return this.sessionDb.run(() => readSourceCatalogue(this.db, sessionId))
  }

  recordSourceRead(
    requestId: string,
    value: {
      readonly origin: string
      readonly label: string
      readonly fingerprint: string
      readonly lineCount: number
      readonly kind: 'project-file' | 'approved-file'
    },
  ) {
    return this.sessionDb.transaction(() => saveSourceRead(this.db, requestId, value))
  }

  reserveResearch(requestId: string, sessionId: string): void {
    this.sessionDb.transaction(() => reserveResearchAttempt(this.db, requestId, sessionId))
  }

  recordResearch(
    requestId: string,
    sessionId: string,
    query: string,
    result: {
      readonly requestId?: string
      readonly provider?: ResearchSource['provider']
      readonly results: readonly { readonly title: string; readonly url: string; readonly content: string }[]
    },
    provider?: ResearchSource['provider'],
  ): readonly ResearchSource[] {
    const resolvedProvider = provider ?? result.provider ?? 'tavily'
    if (!['tavily', 'brave', 'exa', 'searxng', 'web-fetch'].includes(resolvedProvider))
      throw new DatabaseError('INVALID_REQUEST', 'Invalid research provider')
    return this.sessionDb.transaction(() => {
      const sources = saveResearchResults(this.db, requestId, sessionId, query, result)
      if (resolvedProvider === 'tavily') return sources
      return sources.map(source => {
        const updated: ResearchSource = { ...source, provider: resolvedProvider }
        this.db
          .prepare('UPDATE research_sources SET payload = ? WHERE id = ?')
          .run(JSON.stringify(updated), source.sourceId)
        return updated
      })
    })
  }

  recordWebFetch(
    requestId: string,
    value: {
      readonly title: string
      readonly url: string
      readonly content: string
      readonly query: string
    },
  ): ResearchSource {
    if (
      typeof value.title !== 'string' ||
      value.title.length > 300 ||
      typeof value.url !== 'string' ||
      value.url.length > 2048 ||
      !/^https?:\/\//.test(value.url) ||
      typeof value.content !== 'string' ||
      value.content.length > 65_536 ||
      typeof value.query !== 'string' ||
      value.query.length > 2048
    )
      throw new DatabaseError('INVALID_REQUEST', 'Invalid web fetch source')
    return this.sessionDb.transaction(() => {
      const request = requireRequest(this.db, requestId)
      if (request.status !== 'active' || request.owner.kind !== 'chat')
        throw new DatabaseError('REQUEST_CLOSED', 'Request is not active')
      const source: ResearchSource = {
        sourceId: `src-${randomUUID()}`,
        version: 1,
        kind: 'research',
        provider: 'web-fetch',
        query: value.query,
        title: value.title || value.url,
        url: value.url,
        content: value.content,
        partial: true,
        fingerprint: createHash('sha256').update(value.content).digest('hex'),
        retrievedAt: new Date().toISOString(),
        location: { kind: 'research-result', start: 0, end: value.content.length },
      }
      this.db
        .prepare('INSERT INTO research_sources (id, request_id, session_id, payload) VALUES (?, ?, ?, ?)')
        .run(source.sourceId, requestId, request.owner.id, JSON.stringify(source))
      return source
    })
  }

  researchSources(sessionId: string): readonly ResearchSource[] {
    return this.sessionDb.run(() => readResearchSources(this.db, sessionId))
  }

  listSessionGrants(sessionId: string): readonly SessionGrantView[] {
    return this.sessionDb.run(() =>
      this.db
        .prepare(
          'SELECT id, operation, scope_key, created_at FROM session_grants WHERE session_id = ? ORDER BY created_at ASC, rowid ASC',
        )
        .all(sessionId)
        .map(readSessionGrant),
    )
  }

  addSessionGrant(sessionId: string, operation: ApprovalOperation, scopeKey: string): SessionGrantView {
    if (!isGrantOperation(operation) || typeof scopeKey !== 'string' || !scopeKey.trim() || scopeKey.length > 4096)
      throw new DatabaseError('INVALID_REQUEST', 'Invalid session grant')
    return this.sessionDb.transaction(() => {
      const existing = this.db
        .prepare(
          'SELECT id, operation, scope_key, created_at FROM session_grants WHERE session_id = ? AND operation = ? AND scope_key = ?',
        )
        .get(sessionId, operation, scopeKey)
      if (existing) return readSessionGrant(existing)
      const grant: SessionGrantView = {
        id: `grant-${randomUUID()}`,
        operation,
        scopeKey,
        createdAt: new Date().toISOString(),
      }
      this.db
        .prepare('INSERT INTO session_grants (id, session_id, operation, scope_key, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(grant.id, sessionId, operation, scopeKey, grant.createdAt)
      return grant
    })
  }

  hasSessionGrant(sessionId: string, operation: ApprovalOperation, scopeKey: string): boolean {
    if (!isGrantOperation(operation) || typeof scopeKey !== 'string' || !scopeKey.trim()) return false
    return this.sessionDb.run(() => {
      const row = this.db
        .prepare('SELECT 1 FROM session_grants WHERE session_id = ? AND operation = ? AND scope_key = ? LIMIT 1')
        .get(sessionId, operation, scopeKey)
      return row !== undefined
    })
  }

  revokeSessionGrant(sessionId: string, grantId: string): boolean {
    return this.sessionDb.transaction(() => {
      const changed = this.db
        .prepare('DELETE FROM session_grants WHERE id = ? AND session_id = ?')
        .run(grantId, sessionId)
      return Number(changed.changes) > 0
    })
  }

  /** Queue one turn. Queued rows live outside `requests_one_active` and keep the user's draft payload. */
  enqueue(input: EnqueueRunInput): QueuedRunRecord {
    return this.sessionDb.transaction(() => {
      if (!requestIdPattern.test(input.requestId)) throw new DatabaseError('SESSION_CONFIG', 'Invalid request ID')
      if (countQueuedRequests(this.db, input.owner) >= maxQueuedRequestsPerChat)
        throw new DatabaseError('QUEUE_FULL', 'The chat queue is full')
      const queueOrder = nextQueueOrder(this.db, input.owner)
      const now = new Date().toISOString()
      const payload = {
        input: input.input,
        ...(input.attachmentIds === undefined ? {} : { attachmentIds: input.attachmentIds }),
        ...(input.markedRegions === undefined ? {} : { markedRegions: input.markedRegions }),
        ...(input.contextRefs === undefined ? {} : { contextRefs: input.contextRefs }),
        ...(input.publicResearch === undefined ? {} : { publicResearch: input.publicResearch }),
        ...(input.mode === undefined ? {} : { mode: input.mode }),
        ...(input.mcpServerIds === undefined ? {} : { mcpServerIds: input.mcpServerIds }),
        ...(input.retryOfRequestId === undefined ? {} : { retryOfRequestId: input.retryOfRequestId }),
        ...(input.deck === undefined ? {} : { deck: input.deck }),
        ...(input.continueDeck === true ? { continueDeck: true as const } : {}),
      }
      this.db
        .prepare(
          `INSERT INTO requests (id, owner_kind, owner_id, status, provider, model, runtime_id, reasoning_effort,
             history_start, started_at, queue_order, queued_payload)
           VALUES (?, ?, ?, 'queued', ?, ?, ?, ?, 0, ?, ?, ?)`,
        )
        .run(
          input.requestId,
          input.owner.kind,
          input.owner.id,
          input.selection.provider,
          input.selection.model,
          input.selection.runtimeId ?? null,
          input.selection.reasoningEffort ?? null,
          now,
          queueOrder,
          serializeQueuedPayload(payload),
        )
      this.hooks.afterEnqueue?.(input)
      this.bumpChatsVersion()
      return {
        requestId: input.requestId,
        owner: input.owner,
        selection: input.selection,
        input: payload.input,
        queueOrder,
        createdAt: now,
        payload,
      }
    })
  }

  listQueued(owner: RunOwner): readonly QueuedRunRecord[] {
    return this.sessionDb.run(() => listQueuedRequests(this.db, owner))
  }

  queuedCount(owner: RunOwner): number {
    return this.sessionDb.run(() => countQueuedRequests(this.db, owner))
  }

  updateQueued(owner: RunOwner, requestId: string, input: string): QueuedRunRecord {
    return this.sessionDb.transaction(() => {
      const row = queuedRow(this.db, requestId)
      if (!row || String(row.owner_kind) !== owner.kind || String(row.owner_id) !== owner.id)
        throw new DatabaseError('QUEUED_REQUEST_NOT_FOUND', 'Queued request does not exist')
      const record = readQueuedRecord(row)
      const payload = { ...record.payload, input }
      this.db
        .prepare('UPDATE requests SET queued_payload = ? WHERE id = ?')
        .run(serializeQueuedPayload(payload), requestId)
      this.bumpChatsVersion()
      return { ...record, input, payload }
    })
  }

  reorderQueued(owner: RunOwner, requestIds: readonly string[]): void {
    this.sessionDb.transaction(() => {
      const queued = listQueuedRequests(this.db, owner)
      const current = new Set(queued.map(item => item.requestId))
      if (
        requestIds.length !== current.size ||
        new Set(requestIds).size !== requestIds.length ||
        requestIds.some(requestId => !current.has(requestId))
      )
        throw new DatabaseError('INVALID_REQUEST', 'Queue order must contain every queued request of the chat')
      const update = this.db.prepare("UPDATE requests SET queue_order = ? WHERE id = ? AND status = 'queued'")
      requestIds.forEach((requestId, index) => update.run(index + 1, requestId))
      this.bumpChatsVersion()
    })
  }

  removeQueued(owner: RunOwner, requestId: string): RemovedQueuedRunRecord {
    return this.sessionDb.transaction(() => {
      const row = queuedRow(this.db, requestId)
      if (!row || String(row.owner_kind) !== owner.kind || String(row.owner_id) !== owner.id)
        throw new DatabaseError('QUEUED_REQUEST_NOT_FOUND', 'Queued request does not exist')
      const record = readQueuedRecord(row)
      const attachmentIds = this.db
        .prepare('SELECT id FROM attachments WHERE session_id = ? AND request_id = ? ORDER BY rowid')
        .all(owner.id, requestId)
        .map(row => String(row.id))
      this.db
        .prepare(
          'UPDATE attachments SET request_id = NULL, message_sequence = NULL WHERE session_id = ? AND request_id = ?',
        )
        .run(owner.id, requestId)
      this.db.prepare('DELETE FROM request_research WHERE request_id = ?').run(requestId)
      this.db.prepare('DELETE FROM request_approvals WHERE request_id = ?').run(requestId)
      this.db.prepare('DELETE FROM request_events WHERE request_id = ?').run(requestId)
      this.db.prepare("DELETE FROM requests WHERE id = ? AND status = 'queued'").run(requestId)
      this.bumpChatsVersion()
      return { ...record, attachmentIds }
    })
  }

  /** The queue head ID, read without parsing the stored payload so a corrupt row can still be failed. */
  headQueuedId(owner: RunOwner): string | undefined {
    return this.sessionDb.run(() => {
      const row = this.db
        .prepare(
          `SELECT id FROM requests WHERE owner_kind = ? AND owner_id = ? AND status = 'queued'
           ORDER BY queue_order ASC, rowid ASC LIMIT 1`,
        )
        .get(owner.kind, owner.id)
      return row ? String(row.id) : undefined
    })
  }

  /** Marks one queued turn failed so a queue drain cannot stall on a turn that cannot be admitted. */
  failQueued(owner: RunOwner, requestId: string, errorCode: string): FailedQueuedRunRecord {
    if (!requestCodePattern.test(errorCode)) throw new DatabaseError('REQUEST_EVENT', 'Invalid error code')
    return this.sessionDb.transaction(() => {
      const row = queuedRow(this.db, requestId)
      if (!row || String(row.owner_kind) !== owner.kind || String(row.owner_id) !== owner.id)
        throw new DatabaseError('QUEUED_REQUEST_NOT_FOUND', 'Queued request does not exist')
      const attachmentIds = this.db
        .prepare('SELECT id FROM attachments WHERE session_id = ? AND request_id = ? ORDER BY rowid')
        .all(owner.id, requestId)
        .map(item => String(item.id))
      this.db
        .prepare(
          'UPDATE attachments SET request_id = NULL, message_sequence = NULL WHERE session_id = ? AND request_id = ?',
        )
        .run(owner.id, requestId)
      const now = new Date().toISOString()
      // queued_payload stays intact: every reader reads it only for rows that still have status = 'queued'.
      const changed = this.db
        .prepare(
          `UPDATE requests SET status = 'failed', ended_at = ?, error_code = ?, queue_order = NULL
           WHERE id = ? AND status = 'queued'`,
        )
        .run(now, errorCode, requestId)
      if (Number(changed.changes) !== 1)
        throw new DatabaseError('QUEUED_REQUEST_NOT_FOUND', 'Queued request does not exist')
      this.insert(requestId, { kind: 'status', status: 'failed', errorCode }, now)
      this.bumpChatsVersion()
      return { requestId, attachmentIds }
    })
  }

  moveQueuedToFront(owner: RunOwner, requestId: string): QueuedRunRecord {
    return this.sessionDb.transaction(() => {
      const row = queuedRow(this.db, requestId)
      if (!row || String(row.owner_kind) !== owner.kind || String(row.owner_id) !== owner.id)
        throw new DatabaseError('QUEUED_REQUEST_NOT_FOUND', 'Queued request does not exist')
      const record = readQueuedRecord(row)
      const others = this.db
        .prepare(
          `SELECT MIN(queue_order) AS first FROM requests
           WHERE owner_kind = ? AND owner_id = ? AND status = 'queued' AND id != ?`,
        )
        .get(owner.kind, owner.id, requestId)
      const first = others?.first === null || others?.first === undefined ? undefined : Number(others.first)
      const queueOrder = first === undefined ? record.queueOrder : Math.min(record.queueOrder, first - 1)
      this.db.prepare('UPDATE requests SET queue_order = ? WHERE id = ?').run(queueOrder, requestId)
      this.bumpChatsVersion()
      return { ...record, queueOrder }
    })
  }

  /**
   * Atomically promotes the first queued turn into the active slot, writing its user message at admission time.
   * Returns undefined when the owner already has an active run or the queue is empty.
   */
  claimNextQueued(owner: RunOwner): QueuedRunRecord | undefined {
    return this.sessionDb.transaction(() => {
      if (activeRequestFor(this.db, owner)) return undefined
      const row = this.db
        .prepare(
          `SELECT * FROM requests WHERE owner_kind = ? AND owner_id = ? AND status = 'queued'
           ORDER BY queue_order ASC, rowid ASC LIMIT 1`,
        )
        .get(owner.kind, owner.id)
      if (!row) return undefined
      const record = readQueuedRecord(row)
      const input: EnqueueRunInput = {
        requestId: record.requestId,
        owner,
        selection: record.selection,
        ...record.payload,
      }
      const prepared = this.hooks.beforeQueuedAdmit?.(input) ?? { historyStart: 0 }
      const now = new Date().toISOString()
      const changed = this.db
        .prepare(
          `UPDATE requests SET status = 'active', history_start = ?, started_at = ?, queue_order = NULL,
             queued_payload = NULL, provider = ?, model = ?, runtime_id = ?, reasoning_effort = ?
           WHERE id = ? AND status = 'queued'`,
        )
        .run(
          prepared.historyStart,
          now,
          record.selection.provider,
          record.selection.model,
          record.selection.runtimeId ?? null,
          record.selection.reasoningEffort ?? null,
          record.requestId,
        )
      if (Number(changed.changes) !== 1) throw new DatabaseError('RUN_OWNER_BUSY', 'The queued request changed')
      this.db
        .prepare(
          `INSERT INTO request_research (request_id, selected, attempts) VALUES (?, ?, 0)
           ON CONFLICT (request_id) DO UPDATE SET selected = excluded.selected`,
        )
        .run(record.requestId, record.payload.publicResearch === true ? 1 : 0)
      this.hooks.afterQueuedAdmit?.(input, prepared.messageSequence)
      this.insert(record.requestId, { kind: 'status', status: 'active' }, now)
      if (!this.hooks.beforeQueuedAdmit) this.bumpChatsVersion()
      return record
    })
  }

  activeStatus(owner: RunOwner): 'active' | 'waiting_approval' | undefined {
    return this.sessionDb.run(() => {
      const active = activeRequestFor(this.db, owner)
      if (!active) return undefined
      const record = readRequest(this.db, active)
      if (record?.status === 'active' || record?.status === 'waiting_approval') return record.status
      return undefined
    })
  }

  private bumpChatsVersion(): void {
    const result = this.db
      .prepare("UPDATE change_versions SET version = version + 1 WHERE topic = 'chats' AND key = 'host'")
      .run()
    if (Number(result.changes) === 0) return
    const row = this.db.prepare("SELECT version FROM change_versions WHERE topic = 'chats' AND key = 'host'").get()
    const version = row ? Number(row.version) : 0
    this.sessionDb.afterCommit(() => this.hooks.onChatsChanged?.(version))
  }

  private settle(
    requestId: string,
    status: TerminalStatus,
    errorCode: string | undefined,
    meta?: RunFinishMeta,
    at = new Date().toISOString(),
  ): readonly RequestEvent[] | undefined {
    const request = requireRequest(this.db, requestId)
    if (request.status !== 'active' && request.status !== 'waiting_approval') return undefined

    const written: RequestEvent[] = [...this.approvals.cancelPending(requestId, at)]
    const settled: ActivityStatus =
      status === 'completed' ? 'completed' : status === 'stopped' || status === 'paused' ? 'stopped' : 'failed'
    const running = new Map<string, Extract<RequestEventBody, { kind: 'activity' }>>()

    for (const event of this.events(requestId)) {
      if (event.kind !== 'activity') continue
      if (event.status === 'running')
        running.set(event.id, {
          kind: 'activity',
          id: event.id,
          label: event.label,
          type: event.type,
          status: 'running',
        })
      else running.delete(event.id)
    }

    for (const activity of running.values()) written.push(this.insert(requestId, { ...activity, status: settled }, at))

    const refused = this.approvals.refusedTargets(requestId)
    if (refused.length)
      written.push(
        this.insert(
          requestId,
          {
            kind: 'text',
            part: 'host-refused-work',
            text: `Not done because you refused: ${refused.join('; ')}.`,
          },
          at,
        ),
      )

    const text = assembleRequestText(this.db, requestId)
    if (text.trim()) this.hooks.onSettle?.(request.owner, status, text)

    const errorDetail = meta?.errorDetail === undefined ? undefined : copyErrorDetail(meta.errorDetail)
    const usage = meta?.usage
    this.db
      .prepare(
        `UPDATE requests SET status = ?, ended_at = ?, error_code = ?, stop_reason = ?, error_detail = ?,
          model_calls = ?, input_tokens = ?, output_tokens = ?, context_window = ? WHERE id = ?`,
      )
      .run(
        status,
        at,
        errorCode ?? null,
        meta?.stopReason ?? null,
        errorDetail === undefined ? null : JSON.stringify(errorDetail),
        usage?.modelCalls ?? null,
        usage?.inputTokens ?? null,
        usage?.outputTokens ?? null,
        usage?.contextWindow ?? null,
        requestId,
      )

    written.push(
      this.insert(
        requestId,
        {
          kind: 'status',
          status,
          ...(errorCode ? { errorCode } : {}),
          ...(meta?.stopReason !== undefined ? { stopReason: meta.stopReason } : {}),
          ...(errorDetail !== undefined ? { errorDetail } : {}),
        },
        at,
      ),
    )
    this.bumpChatsVersion()
    return written
  }

  private insert(requestId: string, event: RequestEventBody, timestamp: string): RequestEvent {
    const row = this.db
      .prepare('SELECT COALESCE(MAX(sequence), 0) AS last FROM request_events WHERE request_id = ?')
      .get(requestId)
    if (!row) throw new DatabaseError('SESSION_STORAGE', 'Cannot read request event sequence')
    const sequence = Number(row.last) + 1
    this.db
      .prepare('INSERT INTO request_events (request_id, sequence, created_at, payload) VALUES (?, ?, ?, ?)')
      .run(requestId, sequence, timestamp, JSON.stringify(event))
    return { ...event, requestId, sequence, timestamp }
  }
}
