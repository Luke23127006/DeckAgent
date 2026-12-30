import type {
  ApprovalView,
  RequestSnapshot,
  RequestStatus,
  RunUsageView,
  StoredActivity,
} from '@deckagent/host-contracts'
import { useCallback, useEffect, useEffectEvent, useState } from 'react'
import { ApiClientError } from '../api/client.ts'
import { isActive, watchRequest } from '../api/requests.ts'

const maxStreamAttempts = 5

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

/** The transport state of the one request stream. */
export type StreamConnectionStatus = 'idle' | 'reconnecting' | 'exhausted'

export interface StreamConnectionState {
  readonly status: StreamConnectionStatus
  readonly attempt: number
  readonly maxAttempts: number
}

/** The provider retry that the Host announced with a `PROVIDER_RETRYING` notice. */
export interface ProviderRetryState {
  readonly attempt: number
  readonly maxRetries: number
  readonly delayMs?: number
}

export interface RequestStreamController extends StreamConnectionState {
  readonly providerRetry: ProviderRetryState | undefined
  readonly usage: RunUsageView | undefined
  readonly reconnect: () => void
}

export interface RequestStreamHandlers {
  readonly snapshot: (target: RequestStreamTarget, value: RequestSnapshot, progress: RequestStreamProgress) => void
  readonly activity: (target: RequestStreamTarget, value: StoredActivity) => void
  readonly summarized: (target: RequestStreamTarget) => void
  readonly connectionLost: (target: RequestStreamTarget) => void
  /** The request ended. The saved records hold the result now. */
  readonly ended: (target: RequestStreamTarget) => void
  readonly connection?: (target: RequestStreamTarget, state: StreamConnectionState) => void
  readonly providerRetry?: (target: RequestStreamTarget, state: ProviderRetryState | undefined) => void
  readonly usage?: (target: RequestStreamTarget, usage: RunUsageView) => void
}

interface FollowObserver {
  connection(state: StreamConnectionState): void
  providerRetry(state: ProviderRetryState | undefined): void
  usage(usage: RunUsageView): void
}

function waitForRetry(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve()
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

function readProviderRetry(
  detail: Readonly<Record<string, string | number | boolean>> | undefined,
): ProviderRetryState | undefined {
  if (!detail) return undefined
  const rawAttempt = detail.attempt
  const rawMaxRetries = detail.maxRetries
  const attempt =
    typeof rawAttempt === 'number' ? rawAttempt : typeof rawAttempt === 'string' ? Number(rawAttempt) : NaN
  const maxRetries =
    typeof rawMaxRetries === 'number' ? rawMaxRetries : typeof rawMaxRetries === 'string' ? Number(rawMaxRetries) : NaN
  if (!Number.isFinite(attempt) || !Number.isFinite(maxRetries) || attempt < 0 || maxRetries < 0) return undefined
  const rawDelay = detail.delayMs
  const delayMs = typeof rawDelay === 'number' ? rawDelay : typeof rawDelay === 'string' ? Number(rawDelay) : undefined
  return {
    attempt: Math.floor(attempt),
    maxRetries: Math.floor(maxRetries),
    ...(delayMs !== undefined && Number.isFinite(delayMs) && delayMs >= 0 ? { delayMs } : {}),
  }
}

function sameConnection(a: StreamConnectionState, b: StreamConnectionState): boolean {
  return a.status === b.status && a.attempt === b.attempt && a.maxAttempts === b.maxAttempts
}

function sameProviderRetry(a: ProviderRetryState | undefined, b: ProviderRetryState | undefined): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return a.attempt === b.attempt && a.maxRetries === b.maxRetries && a.delayMs === b.delayMs
}

async function follow(
  target: RequestStreamTarget,
  handlers: RequestStreamHandlers,
  signal: AbortSignal,
  observer: FollowObserver,
  maxAttempts: number,
) {
  const parts = new Map<string, string>()
  const thinkingParts = new Map<string, string>()
  let thinkingActive = false
  let toolLoopWarning: ToolLoopWarning | undefined
  let state: RequestStatus = 'active'
  let errorCode: string | undefined
  let usage: RunUsageView | undefined
  let cursor = 0
  let failures = 0
  let pendingApproval: ApprovalView | null = null
  let reportedConnection: StreamConnectionState = { status: 'idle', attempt: 0, maxAttempts }
  let reportedProviderRetry: ProviderRetryState | undefined

  const reportConnection = (next: StreamConnectionState) => {
    if (sameConnection(reportedConnection, next)) return
    reportedConnection = next
    observer.connection(next)
  }

  const reportProviderRetry = (next: ProviderRetryState | undefined) => {
    if (sameProviderRetry(reportedProviderRetry, next)) return
    reportedProviderRetry = next
    observer.providerRetry(next)
  }

  while (!signal.aborted && isActive(state)) {
    try {
      for await (const event of watchRequest(target.requestId, signal, cursor)) {
        if (signal.aborted) return
        cursor = event.sequence
        failures = 0
        reportConnection({ status: 'idle', attempt: 0, maxAttempts })
        if (event.kind === 'thinking') {
          reportProviderRetry(undefined)
          if (isActive(state)) {
            thinkingParts.set(event.part, event.text)
            thinkingActive = true
          }
        } else if (event.kind === 'text') {
          reportProviderRetry(undefined)
          parts.set(event.part, event.text)
          if (event.text.trim() && isActive(state)) thinkingActive = false
        } else if (event.kind === 'activity') {
          reportProviderRetry(undefined)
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
            reportProviderRetry(undefined)
            pendingApproval = null
            thinkingActive = false
          }
        } else if (event.kind === 'approval')
          pendingApproval = event.approval.state === 'pending' ? event.approval : null
        else if (event.kind === 'notice' && event.code === 'CONVERSATION_SUMMARIZED') handlers.summarized(target)
        else if (event.kind === 'notice' && event.code === 'TOOL_LOOP_WARNING') {
          const warning = readToolLoopWarning(event.detail)
          if (warning) toolLoopWarning = warning
        } else if (event.kind === 'notice' && event.code === 'PROVIDER_RETRYING') {
          const next = readProviderRetry(event.detail)
          if (next) reportProviderRetry(next)
        } else if (event.kind === 'usage') {
          usage = event.usage
          observer.usage(usage)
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
            ...(usage === undefined ? {} : { usage }),
          },
          { thinkingText: joinParts(thinkingParts), thinkingActive, toolLoopWarning },
        )
      }
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof ApiClientError && (error.code === 'REQUEST_NOT_FOUND' || error.code === 'AUTH_REQUIRED'))
        return
      handlers.connectionLost(target)
      reportProviderRetry(undefined)
      failures++
      if (failures >= maxAttempts) {
        reportConnection({ status: 'exhausted', attempt: failures, maxAttempts })
        return
      }
      reportConnection({ status: 'reconnecting', attempt: failures, maxAttempts })
      await waitForRetry(Math.min(5000, 500 * failures), signal)
    }
  }

  if (!signal.aborted) handlers.ended(target)
}

function noopConnection(_target: RequestStreamTarget, _state: StreamConnectionState): void {}
function noopProviderRetry(_target: RequestStreamTarget, _state: ProviderRetryState | undefined): void {}
function noopUsage(_target: RequestStreamTarget, _usage: RunUsageView): void {}

interface ScopedValue<T> {
  readonly scope: string
  readonly value: T
}

/**
 * Follows one request through the saved events of the Host. The first connection replays from the start; a reconnect
 * continues after the last sequence, so no event is lost or counted twice (FR-068). Automatic retries stop after 5
 * failures; `reconnect()` restarts at once. The hook owns the reader and its `AbortController`, and stops the reader on
 * unmount or on a new target. A stop of the reader stops no request.
 */
export function useRequestStream(
  target: RequestStreamTarget | undefined,
  handlers: RequestStreamHandlers,
): RequestStreamController {
  const onSnapshot = useEffectEvent(handlers.snapshot)
  const onActivity = useEffectEvent(handlers.activity)
  const onSummarized = useEffectEvent(handlers.summarized)
  const onConnectionLost = useEffectEvent(handlers.connectionLost)
  const onEnded = useEffectEvent(handlers.ended)
  const onConnection = useEffectEvent(handlers.connection ?? noopConnection)
  const onProviderRetry = useEffectEvent(handlers.providerRetry ?? noopProviderRetry)
  const onUsage = useEffectEvent(handlers.usage ?? noopUsage)
  const [connectionRecord, setConnectionRecord] = useState<ScopedValue<StreamConnectionState> | undefined>(undefined)
  const [providerRetryRecord, setProviderRetryRecord] = useState<
    ScopedValue<ProviderRetryState | undefined> | undefined
  >(undefined)
  const [usageRecord, setUsageRecord] = useState<ScopedValue<RunUsageView> | undefined>(undefined)
  const [reconnectToken, setReconnectToken] = useState(0)
  const reconnect = useCallback(() => {
    setReconnectToken(value => value + 1)
  }, [])

  const requestId = target?.requestId
  const sessionId = target?.sessionId
  const generation = target?.generation
  const scope =
    requestId === undefined || sessionId === undefined || generation === undefined
      ? undefined
      : `${requestId}/${sessionId}/${generation}/${reconnectToken}`
  const connectionState: StreamConnectionState =
    scope !== undefined && connectionRecord?.scope === scope
      ? connectionRecord.value
      : { status: 'idle', attempt: 0, maxAttempts: maxStreamAttempts }
  const providerRetry =
    scope !== undefined && providerRetryRecord?.scope === scope ? providerRetryRecord.value : undefined
  const usage = scope !== undefined && usageRecord?.scope === scope ? usageRecord.value : undefined

  useEffect(() => {
    if (requestId === undefined || sessionId === undefined || generation === undefined || scope === undefined) return

    const control = new AbortController()
    const current = { requestId, sessionId, generation }
    const idle: StreamConnectionState = { status: 'idle', attempt: 0, maxAttempts: maxStreamAttempts }
    onConnection(current, idle)
    const proxy: RequestStreamHandlers = {
      snapshot: (t, value, progress) => onSnapshot(t, value, progress),
      activity: (t, value) => onActivity(t, value),
      summarized: t => onSummarized(t),
      connectionLost: t => onConnectionLost(t),
      ended: t => onEnded(t),
    }
    const observer: FollowObserver = {
      connection: state => {
        setConnectionRecord({ scope, value: state })
        onConnection(current, state)
      },
      providerRetry: state => {
        setProviderRetryRecord({ scope, value: state })
        onProviderRetry(current, state)
      },
      usage: value => {
        setUsageRecord({ scope, value })
        onUsage(current, value)
      },
    }
    void follow(current, proxy, control.signal, observer, maxStreamAttempts)

    return () => control.abort()
  }, [requestId, sessionId, generation, scope])

  return {
    ...connectionState,
    providerRetry,
    usage,
    reconnect,
  }
}
