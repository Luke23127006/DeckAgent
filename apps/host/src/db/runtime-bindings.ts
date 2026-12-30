import type { DatabaseSync } from 'node:sqlite'
import { runOwnerKey } from '../runs/ports.ts'
import { DatabaseError } from './records.ts'
import type { ModelSelection, RuntimeBinding } from './records.ts'
import { isReasoningEffort } from './request-validation.ts'
import { requireRequest } from './request-queries.ts'

function readSelection(row: Record<string, unknown>): ModelSelection {
  const rawEffort = row.reasoning_effort
  if (rawEffort !== null && rawEffort !== undefined && !isReasoningEffort(rawEffort))
    throw new DatabaseError('SESSION_CORRUPT', 'Stored runtime binding has an unknown reasoning effort')
  return {
    ...(row.runtime_id === null || row.runtime_id === undefined ? {} : { runtimeId: String(row.runtime_id) }),
    provider: String(row.provider),
    model: String(row.model),
    ...(rawEffort === null || rawEffort === undefined ? {} : { reasoningEffort: rawEffort }),
  }
}

export function readRuntimeBinding(db: DatabaseSync, ownerKey: string): RuntimeBinding | undefined {
  const row = db.prepare('SELECT * FROM runtime_bindings WHERE owner_key = ?').get(ownerKey)
  if (!row) return undefined
  return {
    ownerKey,
    nativeSessionId: String(row.native_session_id),
    selection: readSelection(row),
    context: String(row.context),
    lastRequestId: String(row.last_request_id),
  }
}

export function saveRuntimeBinding(db: DatabaseSync, binding: RuntimeBinding): void {
  const request = requireRequest(db, binding.lastRequestId)
  if (
    runOwnerKey(request.owner) !== binding.ownerKey ||
    (request.status !== 'completed' && request.status !== 'paused')
  )
    throw new DatabaseError(
      'SESSION_CONFLICT',
      'A native session binds only to a completed or paused request of the same owner',
    )
  if (!/^[\w.-]{1,200}$/.test(binding.nativeSessionId))
    throw new DatabaseError('SESSION_CONFIG', 'Invalid native session ID')
  db.prepare(`INSERT INTO runtime_bindings (owner_key, native_session_id, provider, model, runtime_id, reasoning_effort, context, last_request_id, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (owner_key) DO UPDATE SET native_session_id = excluded.native_session_id,
        provider = excluded.provider, model = excluded.model, runtime_id = excluded.runtime_id,
        reasoning_effort = excluded.reasoning_effort, context = excluded.context, last_request_id = excluded.last_request_id,
        updated_at = excluded.updated_at`).run(
    binding.ownerKey,
    binding.nativeSessionId,
    binding.selection.provider,
    binding.selection.model,
    binding.selection.runtimeId ?? null,
    binding.selection.reasoningEffort ?? null,
    binding.context,
    binding.lastRequestId,
    new Date().toISOString(),
  )
}

export function deleteRuntimeBinding(db: DatabaseSync, ownerKey: string): void {
  db.prepare('DELETE FROM runtime_bindings WHERE owner_key = ?').run(ownerKey)
}
