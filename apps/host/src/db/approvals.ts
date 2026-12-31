import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { approvalDecisions, approvalOperations } from '@deckagent/host-contracts'
import type { ApprovalDecisionBody } from '@deckagent/host-contracts'
import { DatabaseError } from './records.ts'
import type {
  ApprovalDecision,
  ApprovalMetadata,
  ApprovalOperation,
  ApprovalView,
  RequestEvent,
  RequestEventBody,
} from './records.ts'

interface Access {
  transaction<T>(operation: () => T): T
  run<T>(operation: () => T): T
  assertActive(requestId: string): void
  insert(requestId: string, event: RequestEventBody, timestamp?: string): RequestEvent
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isApprovalOperation(value: unknown): value is ApprovalOperation {
  return typeof value === 'string' && approvalOperations.some(operation => operation === value)
}

function isApprovalDecision(value: unknown): value is ApprovalDecision {
  return typeof value === 'string' && approvalDecisions.some(decision => decision === value)
}

function isDecisionScope(value: unknown): value is Exclude<ApprovalDecision, 'refuse'> {
  return value === 'allow-once' || value === 'allow-chat' || value === 'allow-workspace' || value === 'link-folder'
}

function isApprovalMetadata(value: unknown): value is ApprovalMetadata {
  if (!isRecord(value)) return false
  if (
    !Object.keys(value).every(key =>
      ['folderPath', 'serverId', 'toolName', 'readOnlyHint', 'url', 'host'].includes(key),
    )
  )
    return false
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

function pickApprovalMetadata(value: ApprovalMetadata): ApprovalMetadata {
  return {
    ...(value.folderPath === undefined ? {} : { folderPath: value.folderPath }),
    ...(value.serverId === undefined ? {} : { serverId: value.serverId }),
    ...(value.toolName === undefined ? {} : { toolName: value.toolName }),
    ...(value.readOnlyHint === undefined ? {} : { readOnlyHint: value.readOnlyHint }),
    ...(value.url === undefined ? {} : { url: value.url }),
    ...(value.host === undefined ? {} : { host: value.host }),
  }
}

function parseStoredMetadata(value: unknown): ApprovalMetadata | undefined {
  if (value === null || value === undefined) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(String(value))
  } catch {
    throw new DatabaseError('SESSION_CORRUPT', 'Stored approval metadata is unreadable')
  }
  if (!isApprovalMetadata(parsed)) throw new DatabaseError('SESSION_CORRUPT', 'Stored approval metadata is invalid')
  return pickApprovalMetadata(parsed)
}

export class ApprovalLog {
  constructor(
    private readonly db: DatabaseSync,
    private readonly access: Access,
  ) {}

  create(
    requestId: string,
    step: {
      readonly key: string
      readonly operation: ApprovalOperation
      readonly target: string
      readonly reason: string
      readonly metadata?: ApprovalMetadata
    },
  ) {
    return this.access.transaction(() => {
      this.access.assertActive(requestId)
      if (
        !/^[a-f0-9]{64}$/.test(step.key) ||
        !isApprovalOperation(step.operation) ||
        typeof step.target !== 'string' ||
        !step.target.trim() ||
        step.target.length > 4096 ||
        typeof step.reason !== 'string' ||
        !step.reason.trim() ||
        step.reason.length > 500 ||
        (step.metadata !== undefined && !isApprovalMetadata(step.metadata))
      )
        throw new DatabaseError('INVALID_REQUEST', 'Invalid approval step')

      const refused = this.db
        .prepare("SELECT id FROM request_approvals WHERE request_id = ? AND step_key = ? AND state = 'refused' LIMIT 1")
        .get(requestId, step.key)
      if (refused) return { approval: this.get(requestId, String(refused.id)), events: [] }
      if (this.pending(requestId))
        throw new DatabaseError('APPROVAL_CONFLICT', 'A step is already waiting for approval')

      const id = `approval-${randomUUID()}`
      const metadata = step.metadata === undefined ? null : JSON.stringify(pickApprovalMetadata(step.metadata))

      this.db
        .prepare(
          "INSERT INTO request_approvals (id, request_id, step_key, operation, target, reason, state, metadata) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)",
        )
        .run(id, requestId, step.key, step.operation, step.target, step.reason, metadata)

      this.db.prepare("UPDATE requests SET status = 'waiting_approval' WHERE id = ?").run(requestId)
      const approval = this.get(requestId, id)
      return {
        approval,
        events: [
          this.access.insert(requestId, { kind: 'status', status: 'waiting_approval' }),
          this.access.insert(requestId, { kind: 'approval', approval }),
        ],
      }
    })
  }

  decide(requestId: string, approvalId: string, decisionOrBody: ApprovalDecisionBody | 'allow-once' | 'refuse') {
    return this.access.transaction(() => {
      const approval = this.get(requestId, approvalId)
      this.access.assertActive(requestId)

      const body: unknown = typeof decisionOrBody === 'string' ? { decision: decisionOrBody } : decisionOrBody
      if (!isRecord(body) || !isApprovalDecision(body.decision))
        throw new DatabaseError('INVALID_REQUEST', 'Invalid approval decision')

      let guidance: string | undefined
      if (body.guidance !== undefined) {
        if (body.decision !== 'refuse' || typeof body.guidance !== 'string')
          throw new DatabaseError('INVALID_REQUEST', 'Invalid approval guidance')
        const trimmed = body.guidance.trim()
        if (trimmed.length > 500) throw new DatabaseError('INVALID_REQUEST', 'Invalid approval guidance')
        if (trimmed.length > 0) guidance = trimmed
      }

      const state = body.decision === 'refuse' ? 'refused' : 'allowed'
      if (approval.state === state) return this.decisionResult(requestId, approvalId, approval, [])
      if (approval.state !== 'pending') throw new DatabaseError('APPROVAL_CONFLICT', 'The step already has a decision')

      const decisionScope = body.decision === 'refuse' ? null : body.decision
      this.db
        .prepare('UPDATE request_approvals SET state = ?, decision_scope = ?, guidance = ? WHERE id = ?')
        .run(state, decisionScope, guidance ?? null, approvalId)
      this.db.prepare("UPDATE requests SET status = 'active' WHERE id = ?").run(requestId)
      const saved = this.get(requestId, approvalId)

      return this.decisionResult(requestId, approvalId, saved, [
        this.access.insert(requestId, { kind: 'approval', approval: saved }),
        this.access.insert(requestId, { kind: 'status', status: 'active' }),
      ])
    })
  }

  pending(requestId: string): ApprovalView | undefined {
    return this.access.run(() => {
      const row = this.db
        .prepare("SELECT id FROM request_approvals WHERE request_id = ? AND state = 'pending'")
        .get(requestId)
      return row ? this.get(requestId, String(row.id)) : undefined
    })
  }

  /** Called inside the request terminal transaction, never as an independent permission grant. */
  cancelPending(requestId: string, timestamp?: string): readonly RequestEvent[] {
    const item = this.pending(requestId)
    if (!item) return []
    this.db.prepare("UPDATE request_approvals SET state = 'cancelled' WHERE id = ?").run(item.approvalId)
    return [
      this.access.insert(requestId, { kind: 'approval', approval: this.get(requestId, item.approvalId) }, timestamp),
    ]
  }

  refusedTargets(requestId: string): readonly string[] {
    return this.db
      .prepare("SELECT DISTINCT target FROM request_approvals WHERE request_id = ? AND state = 'refused'")
      .all(requestId)
      .map(row => String(row.target))
  }

  private decisionResult(
    requestId: string,
    approvalId: string,
    approval: ApprovalView,
    events: readonly RequestEvent[],
  ) {
    const row = this.db
      .prepare('SELECT step_key, operation, metadata FROM request_approvals WHERE id = ? AND request_id = ?')
      .get(approvalId, requestId)
    if (!row) throw new DatabaseError('APPROVAL_NOT_FOUND', 'Approval is unavailable in this request')
    const operation = row.operation
    if (!isApprovalOperation(operation)) throw new DatabaseError('SESSION_CORRUPT', 'Approval operation is unreadable')
    const metadata = parseStoredMetadata(row.metadata)
    return {
      approval,
      stepKey: String(row.step_key),
      operation,
      ...(metadata === undefined ? {} : { metadata }),
      events,
    }
  }

  private get(requestId: string, approvalId: string): ApprovalView {
    const row = this.db
      .prepare('SELECT * FROM request_approvals WHERE id = ? AND request_id = ?')
      .get(approvalId, requestId)
    if (!row) throw new DatabaseError('APPROVAL_NOT_FOUND', 'Approval is unavailable in this request')
    const state = row.state
    if (state !== 'pending' && state !== 'allowed' && state !== 'refused' && state !== 'cancelled')
      throw new DatabaseError('SESSION_CORRUPT', 'Approval state is unreadable')
    const operation = row.operation
    if (!isApprovalOperation(operation)) throw new DatabaseError('SESSION_CORRUPT', 'Approval operation is unreadable')
    const decisionScope = row.decision_scope
    if (decisionScope !== null && decisionScope !== undefined && !isDecisionScope(decisionScope))
      throw new DatabaseError('SESSION_CORRUPT', 'Approval decision scope is unreadable')
    const metadata = parseStoredMetadata(row.metadata)
    const guidance = row.guidance === null || row.guidance === undefined ? undefined : String(row.guidance)
    if (guidance !== undefined && guidance.length > 500)
      throw new DatabaseError('SESSION_CORRUPT', 'Approval guidance is unreadable')
    return {
      approvalId,
      requestId,
      operation,
      target: String(row.target),
      reason: String(row.reason),
      state,
      ...(metadata === undefined ? {} : { metadata }),
      ...(decisionScope === null || decisionScope === undefined ? {} : { decisionScope }),
      ...(guidance === undefined ? {} : { guidance }),
    }
  }
}
