import {
  decodeApprovalView,
  decodeQueueListResponse,
  decodeRequestSnapshot,
  requestEvent,
} from '@deckagent/host-contracts'
import type {
  AgentRequest,
  ApprovalDecision,
  ApprovalDecisionBody,
  QueueListResponse,
  QueuedRequestView,
  RequestEvent,
  RequestSnapshot,
  RequestStatus,
} from '@deckagent/host-contracts'
import { ApiClientError, apiFetch, apiJson, readApiError, readSseFrames } from './client.ts'

/** The maximum number of queued turns that a chat keeps. */
export const maxQueuedRequests = 10

/** Keys of the request and queue queries. Each key starts with `requests`. */
export const requestsKeys = {
  all: ['requests'] as const,
  queue: (sessionId: string) => ['requests', 'queue', sessionId] as const,
}

/** Whether a request still holds the one active slot of its chat. */
export function isActive(status: RequestStatus): boolean {
  return status === 'active' || status === 'waiting_approval'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function queuedPath(sessionId: string, part = ''): string {
  return `/api/sessions/${encodeURIComponent(sessionId)}/queue${part}`
}

function decodeQueuedRequest(sessionId: string): (value: unknown) => QueuedRequestView {
  return value => {
    const decoded = decodeQueueListResponse({ sessionId, items: [value] })
    const item = decoded.items[0]
    if (!item) throw new Error('INVALID_RESPONSE')
    return item
  }
}

function decodeQueueRemoved(value: unknown): { readonly deleted: true; readonly requestId: string } {
  if (!isRecord(value) || value.deleted !== true || typeof value.requestId !== 'string' || !value.requestId)
    throw new Error('INVALID_RESPONSE')
  return { deleted: true, requestId: value.requestId }
}

/** Reads the queued turns of one chat. */
export function listQueue(sessionId: string): Promise<QueueListResponse> {
  return apiJson(queuedPath(sessionId), decodeQueueListResponse)
}

/** Queues a turn for one chat. */
export function enqueueRequest(sessionId: string, request: AgentRequest): Promise<QueuedRequestView> {
  return apiJson(queuedPath(sessionId), decodeQueuedRequest(sessionId), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...request, sessionId }),
  })
}

/** Changes the input of a queued turn. */
export function updateQueuedRequest(sessionId: string, requestId: string, input: string): Promise<QueuedRequestView> {
  return apiJson(queuedPath(sessionId, `/${encodeURIComponent(requestId)}`), decodeQueuedRequest(sessionId), {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ input }),
  })
}

/** Saves the order of the queued turns of one chat. */
export function reorderQueue(sessionId: string, requestIds: readonly string[]): Promise<QueueListResponse> {
  return apiJson(queuedPath(sessionId, '/order'), decodeQueueListResponse, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ requestIds }),
  })
}

/** Removes one queued turn. */
export function removeQueuedRequest(
  sessionId: string,
  requestId: string,
): Promise<{ readonly deleted: true; readonly requestId: string }> {
  return apiJson(queuedPath(sessionId, `/${encodeURIComponent(requestId)}`), decodeQueueRemoved, { method: 'DELETE' })
}

/** Stops the active turn and starts the queued turn now. */
export function sendQueuedNow(sessionId: string, requestId: string): Promise<RequestSnapshot> {
  return apiJson(queuedPath(sessionId, `/${encodeURIComponent(requestId)}/send-now`), decodeRequestSnapshot, {
    method: 'POST',
  })
}

/** Starts a request with `POST /api/requests`. */
export function sendRequest(request: AgentRequest) {
  return apiJson('/api/requests', decodeRequestSnapshot, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request),
  })
}

/** Reads the saved state of one request. */
export function readRequest(requestId: string) {
  return apiJson(`/api/requests/${encodeURIComponent(requestId)}`, decodeRequestSnapshot)
}

/** Stops a request. The Host saves the stop at once (NFR-011). */
export function stopRequest(requestId: string) {
  return apiJson(`/api/requests/${encodeURIComponent(requestId)}/stop`, decodeRequestSnapshot, { method: 'POST' })
}

/** Continues a paused request for the next bounded step window. */
export function continueRequest(requestId: string): Promise<RequestSnapshot> {
  return apiJson(`/api/requests/${encodeURIComponent(requestId)}/continue`, decodeRequestSnapshot, {
    method: 'POST',
  })
}

/** Saves the decision for one step that waits for approval, with optional refusal guidance. */
export function decideApproval(
  requestId: string,
  approvalId: string,
  decisionOrBody: ApprovalDecisionBody | ApprovalDecision,
) {
  const body: ApprovalDecisionBody = typeof decisionOrBody === 'string' ? { decision: decisionOrBody } : decisionOrBody
  return apiJson(
    `/api/requests/${encodeURIComponent(requestId)}/approvals/${encodeURIComponent(approvalId)}/decision`,
    decodeApprovalView,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
  )
}

/**
 * Streams the saved events after `after`, then the live events, until the request ends. A dropped connection throws
 * `CONNECTION_LOST`. A call with the last sequence continues with no gap and no repeat (FR-068).
 */
export async function* watchRequest(requestId: string, signal: AbortSignal, after = 0): AsyncGenerator<RequestEvent> {
  const response = await apiFetch(`/api/requests/${encodeURIComponent(requestId)}/events`, {
    headers: after ? { 'last-event-id': String(after) } : {},
    signal,
  })
  if (!response.ok) throw await readApiError(response)
  const frames = readSseFrames(response, {
    maxBufferBytes: 4 * 1024 * 1024,
    lostError: 'CONNECTION_LOST',
    invalidError: 'INVALID_RESPONSE',
    eventName: 'request',
  })
  let last = after
  for await (const data of frames) {
    let event: RequestEvent
    try {
      event = requestEvent(JSON.parse(data))
    } catch {
      throw new ApiClientError('INVALID_RESPONSE', response.status)
    }
    if (event.requestId !== requestId) throw new ApiClientError('INVALID_RESPONSE', response.status)
    if (event.sequence <= last) continue
    last = event.sequence
    yield event
    if (event.kind === 'status' && !isActive(event.status)) return
  }
}
