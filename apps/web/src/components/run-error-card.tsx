import type { RunErrorDetail, RunStopReason } from '@deckagent/host-contracts'
import { AlertOctagon, ChevronRight, Copy, PauseCircle } from 'lucide-react'
import { useId, useState } from 'react'
import { failureFeedback, runErrorText, runPausedText } from '../text.ts'
import { Button } from './ui/button.tsx'
import { cn } from './ui/cn.ts'

const settingsFailureCodes = new Set(['PROVIDER_AUTH', 'PROVIDER_QUOTA', 'PROVIDER_MODEL_UNAVAILABLE'])

/** Removes credential-looking values from the stderr tail before the card shows or copies it. */
function redactDiagnosticText(text: string): string {
  return text
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{8,}\b/g, '[redacted]')
    .replace(/\b((?:api[_-]?key|token|secret|password|authorization)\s*[:=]\s*)[^\s,;]+/gi, '$1[redacted]')
}

function diagnosticSummary(
  requestId: string,
  errorCode: string | undefined,
  errorDetail: RunErrorDetail | undefined,
): string {
  const lines: string[] = []
  if (errorCode) lines.push(runErrorText.errorCode(errorCode))
  if (errorDetail?.httpStatus !== undefined) lines.push(runErrorText.httpStatus(errorDetail.httpStatus))
  if (errorDetail?.errorType) lines.push(runErrorText.errorType(errorDetail.errorType))
  lines.push(runErrorText.requestId(requestId))
  if (errorDetail?.stderrTail !== undefined)
    lines.push(`${runErrorText.stderrTail}:\n${redactDiagnosticText(errorDetail.stderrTail)}`)
  return lines.join('\n')
}

export interface RunErrorCardProps {
  readonly requestId: string
  readonly errorCode?: string | undefined
  readonly errorDetail?: RunErrorDetail | undefined
  readonly interrupted?: boolean
  readonly busy?: boolean
  readonly onRetryNow?: (() => void) | undefined
  readonly onOpenSettings: () => void
  readonly onEditPrompt: () => void
}

/** The actionable failure card of a failed or interrupted request, shown outside the collapsed execution row. */
export function RunErrorCard(props: RunErrorCardProps) {
  const { requestId, errorCode, errorDetail, interrupted = false, busy = false } = props
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false)
  const diagnosticsId = useId()
  const failure = interrupted
    ? { label: runErrorText.interruptedTitle, detail: runErrorText.interruptedDetail }
    : failureFeedback(errorCode)
  const offersSettings = errorCode !== undefined && settingsFailureCodes.has(errorCode)
  const summary = diagnosticSummary(requestId, errorCode, errorDetail)
  const stderrTail = errorDetail?.stderrTail
  const redactedStderr = stderrTail === undefined ? undefined : redactDiagnosticText(stderrTail)

  const copyDetails = () => {
    const clipboard = navigator.clipboard
    if (!clipboard) return
    void clipboard.writeText(summary).catch(() => {})
  }

  return (
    <section
      className="mt-1.5 flex flex-col gap-2 rounded-md border border-border bg-card px-3 py-2.5 text-sm text-foreground shadow-lift"
      aria-label={failure.label}
      data-slot="run-error-card"
      data-request-id={requestId}
    >
      <div className="flex items-start gap-2">
        <AlertOctagon size={16} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0 text-destructive" />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">{failure.label}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{failure.detail}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {props.onRetryNow && (
          <Button variant="primary" size="compact" type="button" disabled={busy} onClick={props.onRetryNow}>
            {runErrorText.retryNow}
          </Button>
        )}
        {offersSettings ? (
          <Button variant="default" size="compact" type="button" onClick={props.onOpenSettings}>
            {runErrorText.openSettings}
          </Button>
        ) : (
          <Button variant="default" size="compact" type="button" onClick={props.onEditPrompt}>
            {runErrorText.editPrompt}
          </Button>
        )}
        <Button
          variant="ghost"
          size="compact"
          type="button"
          aria-expanded={diagnosticsOpen}
          aria-controls={diagnosticsId}
          onClick={() => setDiagnosticsOpen(!diagnosticsOpen)}
          className="gap-1 px-1.5 font-normal text-muted-foreground"
        >
          <ChevronRight
            size={14}
            strokeWidth={1.75}
            aria-hidden
            className={cn('shrink-0 transition-transform', diagnosticsOpen && 'rotate-90')}
          />
          {runErrorText.diagnostics}
        </Button>
      </div>
      {diagnosticsOpen && (
        <div
          id={diagnosticsId}
          className="flex flex-col gap-1.5 rounded-sm bg-muted px-2.5 py-2 text-xs text-muted-foreground"
        >
          {errorCode && <p className="font-mono break-words">{runErrorText.errorCode(errorCode)}</p>}
          {errorDetail?.httpStatus !== undefined && (
            <p className="font-mono">{runErrorText.httpStatus(errorDetail.httpStatus)}</p>
          )}
          {errorDetail?.errorType && (
            <p className="font-mono break-words">{runErrorText.errorType(errorDetail.errorType)}</p>
          )}
          <p className="font-mono break-words">{runErrorText.requestId(requestId)}</p>
          {redactedStderr !== undefined && (
            <div className="flex flex-col gap-1">
              <p className="font-medium">{runErrorText.stderrTail}</p>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-xs text-foreground">
                {redactedStderr}
              </pre>
            </div>
          )}
          <div>
            <Button variant="default" size="compact" type="button" onClick={copyDetails}>
              <Copy size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
              {runErrorText.copyDetails}
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}

export interface RunPausedCardProps {
  readonly requestId: string
  readonly stopReason?: RunStopReason | undefined
  readonly busy?: boolean
  readonly onContinue?: ((requestId: string) => void) | undefined
  readonly onOpenSettings: () => void
}

/** The actionable card of a request that paused at a safety limit, shown outside the collapsed execution row. */
export function RunPausedCard(props: RunPausedCardProps) {
  const { requestId, stopReason, busy = false, onContinue } = props
  const budget = stopReason === 'budget-exceeded'
  const title = budget ? runPausedText.budgetTitle : runPausedText.stepLimitTitle
  const detail = budget ? runPausedText.budgetDetail : runPausedText.stepLimitDetail

  return (
    <section
      className="mt-1.5 flex flex-col gap-2 rounded-md border border-border bg-card px-3 py-2.5 text-sm text-foreground shadow-lift"
      aria-label={title}
      data-slot="run-paused-card"
      data-request-id={requestId}
      data-stop-reason={stopReason ?? ''}
    >
      <div className="flex items-start gap-2">
        <PauseCircle size={16} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {onContinue && (
          <Button
            variant="primary"
            size="compact"
            type="button"
            disabled={busy}
            onClick={() => onContinue?.(requestId)}
          >
            {budget ? runPausedText.continue : runPausedText.continueSteps}
          </Button>
        )}
        {budget && (
          <Button variant="default" size="compact" type="button" onClick={props.onOpenSettings}>
            {runPausedText.openSettings}
          </Button>
        )}
      </div>
    </section>
  )
}
