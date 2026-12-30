import type {
  ApprovalView,
  HistoryMessage,
  RequestSnapshot,
  RequestStatus,
  StoredActivity,
  StoredRequest,
} from '@deckagent/host-contracts'
import { useEffect, useRef, useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import type { ToolLoopWarning } from '../hooks/use-request-stream.ts'
import { failureFeedback, failureOffersSettings, formatDuration, requestText } from '../text.ts'
import { MessageContent } from './message-content.tsx'
import { ThinkingBlock } from './thinking-block.tsx'
import { ToolRow } from './tool-row.tsx'

/** Whether a request still holds the one active slot of its chat. */
export function activeStatus(status: RequestStatus): boolean {
  return status === 'active' || status === 'waiting_approval'
}

/** What the request row says. Stopped is not failure (FR-018); not finished says why when it is known (FR-019). */
export function requestFeedback(
  state: RequestStatus,
  errorCode: string | undefined,
  records: readonly StoredActivity[],
  disconnected: boolean,
): { readonly label: string; readonly detail: string; readonly toolErrors: boolean } {
  const toolErrors = records.some(entry => entry.type === 'tool' && entry.status === 'failed')

  if (state === 'active' || state === 'waiting_approval') {
    const current = records.findLast(entry => entry.status === 'running')
    const label = disconnected
      ? requestText.disconnected
      : state === 'waiting_approval'
        ? requestText.waitingApproval
        : current?.type === 'model'
          ? requestText.waitingModel
          : requestText.working
    return {
      label,
      detail: disconnected ? requestText.disconnectedDetail : requestText.activeDetail,
      toolErrors,
    }
  }

  if (state === 'completed')
    return {
      label: `${requestText.done}${toolErrors ? requestText.doneWithToolErrors : ''}`,
      detail: toolErrors ? requestText.doneToolErrorsDetail : requestText.doneDetail,
      toolErrors,
    }
  if (state === 'stopped') return { label: requestText.stopped, detail: requestText.stoppedDetail, toolErrors }

  const failure = failureFeedback(errorCode)
  return {
    label: `${requestText.notFinished}${failure.label}`,
    detail: `${failure.detail}${requestText.notFinishedSuffix}`,
    toolErrors,
  }
}

export interface RequestRowActions {
  readonly retry: (text: string) => void
  readonly settings: () => void
  readonly draft: () => string
  readonly approve: (requestId: string, approvalId: string, decision: 'allow-once' | 'refuse') => Promise<void>
}

function ApprovalCard(props: { readonly pending: ApprovalView; readonly actions: RequestRowActions }) {
  const { pending, actions } = props
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const decide = async (decision: 'allow-once' | 'refuse') => {
    setBusy(true)
    setFeedback(requestText.approvalSaving)
    try {
      await actions.approve(pending.requestId, pending.approvalId, decision)
    } catch {
      setFeedback(requestText.approvalFailed)
      setBusy(false)
    }
  }
  return (
    <section className="step-approval" aria-label={requestText.approvalLabel} data-approval-id={pending.approvalId}>
      <strong>{requestText.approvalTitle}</strong>
      <p>{requestText.approvalStep}</p>
      <p className="approval-target">{pending.target}</p>
      <p>{pending.reason}</p>
      <button type="button" disabled={busy} onClick={() => void decide('allow-once')}>
        {requestText.allowOnce}
      </button>
      <button type="button" disabled={busy} onClick={() => void decide('refuse')}>
        {requestText.refuse}
      </button>
      <p role="status">{feedback}</p>
    </section>
  )
}

function RetryActions(props: {
  readonly state: RequestStatus
  readonly errorCode: string | undefined
  readonly original: HistoryMessage | undefined
  readonly actions: RequestRowActions
}) {
  const { state, errorCode, original, actions } = props
  const [note, setNote] = useState('')
  const asked = useRef<string | undefined>(undefined)

  const failed = state === 'failed' || state === 'interrupted'
  const settings = failed && failureOffersSettings(errorCode)
  const text = failed && original?.role === 'user' && original.content ? original.content : undefined
  if (!settings && text === undefined) return <div className="request-actions" hidden />

  return (
    <div className="request-actions">
      {settings && (
        <button type="button" onClick={() => actions.settings()}>
          {requestText.openSettings}
        </button>
      )}
      {text !== undefined && (
        <button
          type="button"
          onClick={() => {
            // A draft in the composer is never replaced by one click: the first click asks, the second replaces.
            const draft = actions.draft().trim()
            if (draft && draft !== text.trim() && asked.current !== draft) {
              asked.current = draft
              setNote(requestText.retryAsk)
              return
            }
            asked.current = undefined
            actions.retry(text)
            setNote(requestText.retryDone)
          }}
        >
          {requestText.retry}
        </button>
      )}
      <p className="request-action-note" role="status">
        {note}
      </p>
    </div>
  )
}

function timestampMs(value: string | undefined): number | undefined {
  if (!value) return undefined
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : undefined
}

/**
 * One request record: its state and elapsed time, its thinking stream, its activities, its approval step and its next
 * step. The `details` element keeps the expansion of the user between updates.
 */
export function RequestRow(props: {
  readonly id: string
  readonly number: number
  readonly state: RequestStatus
  readonly live: RequestSnapshot | undefined
  readonly stored: StoredRequest | undefined
  readonly records: readonly StoredActivity[]
  readonly disconnected: boolean
  readonly original: HistoryMessage | undefined
  readonly newest: boolean
  readonly actions: RequestRowActions
  readonly thinkingText?: string
  readonly thinkingActive?: boolean
  readonly hasFinalText?: boolean
  readonly toolLoopWarning?: ToolLoopWarning | undefined
}) {
  const {
    id,
    state,
    live,
    stored,
    records,
    actions,
    thinkingText = '',
    thinkingActive = false,
    hasFinalText = false,
    toolLoopWarning,
  } = props
  const [mountedAt] = useState(() => Date.now())
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [userOpen, setUserOpen] = useState<boolean | undefined>(undefined)
  const active = activeStatus(state)
  const newestFailed = props.newest && (state === 'failed' || state === 'interrupted')
  const open = userOpen ?? (active ? !hasFinalText : newestFailed)

  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active])

  const errorCode = live && !activeStatus(live.status) ? live.errorCode : (stored?.errorCode ?? live?.errorCode)
  const feedback = requestFeedback(state, errorCode, records, props.disconnected)
  const diagnostic = state === 'stopped' || state === 'completed' ? undefined : failureFeedback(errorCode).code
  const pending = active && live?.pendingApproval?.state === 'pending' ? live.pendingApproval : undefined
  let earliestActivity: number | undefined
  let latestActivity: number | undefined

  for (const record of records) {
    const started = timestampMs(record.startedAt)
    if (started !== undefined && (earliestActivity === undefined || started < earliestActivity))
      earliestActivity = started
    const ended = timestampMs(record.endedAt)
    if (ended !== undefined && (latestActivity === undefined || ended > latestActivity)) latestActivity = ended
  }

  const storedStart = timestampMs(stored?.startedAt)
  const startMs = active ? (storedStart ?? earliestActivity ?? mountedAt) : (storedStart ?? earliestActivity)
  const endMs = active ? nowMs : (timestampMs(stored?.endedAt) ?? latestActivity)
  const elapsedMs =
    startMs === undefined
      ? undefined
      : active
        ? Math.max(0, nowMs - startMs)
        : endMs === undefined
          ? undefined
          : Math.max(0, endMs - startMs)
  const duration = elapsedMs === undefined ? undefined : formatDuration(elapsedMs)
  const headerLabel = duration === undefined ? feedback.label : requestText.withDuration(feedback.label, duration)
  const showThinking = thinkingActive || thinkingText.length > 0
  const hasExecution = showThinking || records.length > 0
  const warningText = toolLoopWarning
    ? requestText.toolLoopWarning(toolLoopWarning.tool, toolLoopWarning.count)
    : undefined

  const number = String(props.number)
  return (
    <details
      open={open}
      className="request-record"
      data-request-id={id}
      data-status={state}
      data-open={open ? 'true' : 'false'}
      data-tool-errors={String(feedback.toolErrors)}
      data-public-research={String(stored?.publicResearch === true)}
      title={stored?.publicResearch ? requestText.publicResearch : ''}
    >
      <summary aria-expanded={open} onClick={() => setUserOpen(!open)}>
        <span className="request-rev" role="img" aria-label={requestText.number(number)}>
          {number}
        </span>
        <span className="request-state" role="status">
          {headerLabel}
        </span>
        <span className="activity-count">{requestText.activities(records.length)}</span>
        {warningText && (
          <span
            role="alert"
            data-notice="TOOL_LOOP_WARNING"
            className="col-span-full flex items-center gap-1.5 rounded-sm bg-muted px-2 py-1 text-xs text-foreground"
          >
            <TriangleAlert size={14} strokeWidth={1.75} aria-hidden className="shrink-0 text-destructive" />
            <span>{warningText}</span>
          </span>
        )}
      </summary>
      <p className="request-feedback">
        {(state === 'failed' || state === 'interrupted') && (
          <TriangleAlert size={14} strokeWidth={1.75} aria-hidden className="mr-1.5 inline align-text-bottom" />
        )}
        {feedback.detail}
      </p>
      {pending ? (
        <ApprovalCard key={pending.approvalId} pending={pending} actions={actions} />
      ) : (
        <section className="step-approval" aria-label={requestText.approvalLabel} hidden />
      )}
      <RetryActions
        key={`${state}|${errorCode ?? ''}|${stored?.historyStart ?? ''}`}
        state={state}
        errorCode={errorCode}
        original={props.original}
        actions={actions}
      />
      <p className="request-model" hidden={!stored}>
        {stored ? requestText.model(stored.selection.provider, stored.selection.model) : ''}
      </p>
      <details className="request-diagnostic" hidden={!diagnostic}>
        <summary>{requestText.diagnostic}</summary>
        <p>{diagnostic ? requestText.errorCode(diagnostic) : ''}</p>
      </details>
      <p hidden={hasExecution}>{requestText.noActivity}</p>
      <div className="activity-list" hidden={!hasExecution}>
        {showThinking && <ThinkingBlock text={thinkingText} streaming={thinkingActive} elapsedMs={elapsedMs ?? 0} />}
        {records.map(entry => (
          <ToolRow key={entry.id} activity={entry} nowMs={nowMs} />
        ))}
      </div>
    </details>
  )
}

/** The reply of a running request as it arrives. Once the request ends, the saved conversation shows it. */
export function LiveReply(props: { readonly text: string }) {
  return (
    <div className="request-live-reply" aria-live="polite">
      <MessageContent text={props.text} />
    </div>
  )
}
