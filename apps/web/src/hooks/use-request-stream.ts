import type { ApprovalView, RequestSnapshot, RequestStatus, StoredActivity } from '@deckagent/host-contracts'
import { useEffect, useEffectEvent } from 'react'
import { ApiClientError } from '../api/client.ts'
import { isActive, watchRequest } from '../api/requests.ts'

/** The request that the stream follows. A new `generation` starts a new reader. */
export interface RequestStreamTarget {
  readonly requestId: string
  readonly sessionId: string
  readonly generation: number
}

/** The repeating failed tool call that the Host warned about. */
export interface ToolLoopWarning {
  readonly tool: string
  readonly count: number
}

/** The live extras that the stream keeps beside the saved request snapshot. */
export interface RequestStreamProgress {
  readonly thinkingText: string
  readonly thinkingActive: boolean
  readonly toolLoopWarning: ToolLoopWarning | undefined
}

export interface RequestStreamHandlers {
  readonly snapshot: (target: RequestStreamTarget, value: RequestSnapshot, progress: RequestStreamProgress) => void
  readonly activity: (target: RequestStreamTarget, value: StoredActivity) => void
  readonly summarized: (target: RequestStreamTarget) => void
  readonly connectionLost: (target: RequestStreamTarget) => void
  /** The request ended. The saved records hold the result now. */
  readonly ended: (target: RequestStreamTarget) => void
}

function waitForRetry(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    const timer = setTimeout(done, ms)
    function done() {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    signal.addEventListener('abort', done, { once: true })
  })
}

function joinParts(parts: ReadonlyMap<string, string>): string {
  return [...parts.values()].filter(text => text.trim()).join('\n\n')
}

function readToolLoopWarning(
  detail: Readonly<Record<string, string | number | boolean>> | undefined,
): ToolLoopWarning | undefined {
  if (!detail) return undefined
  const tool = detail.tool
  const rawCount = detail.count
  const count = typeof rawCount === 'number' ? rawCount : typeof rawCount === 'string' ? Number(rawCount) : NaN
  if (typeof tool !== 'string' || !tool.trim() || !Number.isFinite(count)) return undefined
  return { tool, count }
}

async function follow(target: RequestStreamTarget, handlers: RequestStreamHandlers, signal: AbortSignal) {
  const parts = new Map<string, string>()
  const thinkingParts = new Map<string, string>()
  let thinkingActive = false
  let toolLoopWarning: ToolLoopWarning | undefined
  let state: RequestStatus = 'active'
  let errorCode: string | undefined
  let cursor = 0
  let failures = 0
  let pendingApproval: ApprovalView | null = null

  while (!signal.aborted && isActive(state)) {
    try {
      for await (const event of watchRequest(target.requestId, signal, cursor)) {
        if (signal.aborted) return
        cursor = event.sequence
        failures = 0
        if (event.kind === 'thinking') {
          if (isActive(state)) {
            thinkingParts.set(event.part, event.text)
            thinkingActive = true
          }
        } else if (event.kind === 'text') {
          parts.set(event.part, event.text)
          if (event.text.trim() && isActive(state)) thinkingActive = false
        } else if (event.kind === 'activity') {
          handlers.activity(target, {
            requestId: target.requestId,
            sequence: event.sequence,
            id: event.id,
            label: event.label,
            type: event.type,
            status: event.status,
            ...(event.startedAt === undefined ? {} : { startedAt: event.startedAt }),
            ...(event.endedAt === undefined ? {} : { endedAt: event.endedAt }),
            ...(event.summary === undefined ? {} : { summary: event.summary }),
            ...(event.inputPreview === undefined ? {} : { inputPreview: event.inputPreview }),
            ...(event.outputPreview === undefined ? {} : { outputPreview: event.outputPreview }),
            ...(event.errorDetail === undefined ? {} : { errorDetail: event.errorDetail }),
          })
        } else if (event.kind === 'status') {
          state = event.status
          errorCode = event.errorCode
          if (!isActive(state)) {
            pendingApproval = null
            thinkingActive = false
          }
        } else if (event.kind === 'approval')
          pendingApproval = event.approval.state === 'pending' ? event.approval : null
        else if (event.kind === 'notice' && event.code === 'CONVERSATION_SUMMARIZED') handlers.summarized(target)
        else if (event.kind === 'notice' && event.code === 'TOOL_LOOP_WARNING') {
          const warning = readToolLoopWarning(event.detail)
          if (warning) toolLoopWarning = warning
        }
        handlers.snapshot(
          target,
          {
            requestId: target.requestId,
            sessionId: target.sessionId,
            status: state,
            text: joinParts(parts),
            sequence: cursor,
            pendingApproval,
            ...(errorCode ? { errorCode } : {}),
          },
          { thinkingText: joinParts(thinkingParts), thinkingActive, toolLoopWarning },
        )
      }
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof ApiClientError && (error.code === 'REQUEST_NOT_FOUND' || error.code === 'AUTH_REQUIRED'))
        return
      handlers.connectionLost(target)
      failures++
      await waitForRetry(Math.min(5000, 500 * failures), signal)
    }
  }

  if (!signal.aborted) handlers.ended(target)
}

/**
 * Follows one request through the saved events of the Host. The first connection replays from the start; a reconnect
 * continues after the last sequence, so no event is lost or counted twice (FR-068). The hook owns the reader and its
 * `AbortController`, and stops the reader on unmount or on a new target. A stop of the reader stops no request.
 */
export function useRequestStream(target: RequestStreamTarget | undefined, handlers: RequestStreamHandlers): void {
  const onSnapshot = useEffectEvent(handlers.snapshot)
  const onActivity = useEffectEvent(handlers.activity)
  const onSummarized = useEffectEvent(handlers.summarized)
  const onConnectionLost = useEffectEvent(handlers.connectionLost)
  const onEnded = useEffectEvent(handlers.ended)

  const requestId = target?.requestId
  const sessionId = target?.sessionId
  const generation = target?.generation

  useEffect(() => {
    if (requestId === undefined || sessionId === undefined || generation === undefined) return

    const control = new AbortController()
    const current = { requestId, sessionId, generation }
    const proxy: RequestStreamHandlers = {
      snapshot: (t, value, progress) => onSnapshot(t, value, progress),
      activity: (t, value) => onActivity(t, value),
      summarized: t => onSummarized(t),
      connectionLost: t => onConnectionLost(t),
      ended: t => onEnded(t),
    }
    void follow(current, proxy, control.signal)

    return () => control.abort()
  }, [requestId, sessionId, generation])
}
