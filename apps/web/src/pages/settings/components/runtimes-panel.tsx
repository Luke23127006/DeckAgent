import type { RuntimeStatusView } from '@deckagent/host-contracts'
import { Check, CircleHelp, CircleX, KeyRound, RefreshCw } from 'lucide-react'
import { Button } from '../../../components/ui/button.tsx'
import { useRuntimeCheck } from '../../../hooks/use-diagnostics.ts'
import { runtimesText as text } from '../../../text.ts'

export type RuntimeCardState = 'ready' | 'sign-in' | 'not-installed' | 'unknown'

/** The status mark and label of one runtime card. Every color travels with an icon and a text label. */
export function runtimeCardState(runtime: RuntimeStatusView): {
  readonly state: RuntimeCardState
  readonly label: string
} {
  if (runtime.authStatus === 'missing') return { state: 'sign-in', label: text.statuses.signInRequired }
  if (!runtime.available) return { state: 'not-installed', label: text.statuses.notInstalled }
  if (runtime.authStatus === 'unknown') return { state: 'unknown', label: text.statuses.unknown }
  return { state: 'ready', label: text.statuses.ready }
}

function RuntimeStateMark({ runtime }: { readonly runtime: RuntimeStatusView }) {
  const status = runtimeCardState(runtime)
  if (status.state === 'ready')
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium text-(--ok)"
        data-runtime-state={status.state}
      >
        <Check size={13} strokeWidth={1.75} aria-hidden />
        {status.label}
      </span>
    )
  if (status.state === 'sign-in')
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium text-destructive"
        data-runtime-state={status.state}
      >
        <KeyRound size={13} strokeWidth={1.75} aria-hidden />
        {status.label}
      </span>
    )
  if (status.state === 'not-installed')
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium text-destructive"
        data-runtime-state={status.state}
      >
        <CircleX size={13} strokeWidth={1.75} aria-hidden />
        {status.label}
      </span>
    )
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground"
      data-runtime-state={status.state}
    >
      <CircleHelp size={13} strokeWidth={1.75} aria-hidden />
      {status.label}
    </span>
  )
}

/**
 * The runtime cards of Models & Runtimes: one card for each runtime with its status mark, detected version and path,
 * actionable hint and a Rescan action for that runtime.
 */
export function RuntimesPanel({ runtimes }: { readonly runtimes: readonly RuntimeStatusView[] | undefined }) {
  const check = useRuntimeCheck()
  if (!runtimes || runtimes.length === 0) return null

  return (
    <section className="grid gap-2" aria-label={text.listLabel}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="m-0 text-sm font-semibold">{text.heading}</h3>
      </div>
      {check.isError && (
        <p className="settings-error" role="alert">
          <CircleX size={14} strokeWidth={1.75} aria-hidden />
          {text.rescanFailed}
        </p>
      )}
      <ul className="m-0 grid list-none gap-2 p-0 md:grid-cols-3">
        {runtimes.map(runtime => (
          <li
            key={runtime.id}
            data-runtime-card={runtime.id}
            className="grid content-start gap-1.5 rounded-md border border-border bg-card p-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span className="text-sm font-semibold">{runtime.label}</span>
                {runtime.kind === 'cli-subscription' && (
                  <span className="rounded-full border border-border bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                    {text.subscription}
                  </span>
                )}
              </div>
              <RuntimeStateMark runtime={runtime} />
            </div>
            {runtime.detail?.version && (
              <p className="m-0 text-xs text-muted-foreground">
                <span>{text.version}: </span>
                <span className="font-mono">{runtime.detail.version}</span>
              </p>
            )}
            {runtime.detail?.executablePath && (
              <p className="m-0 text-xs break-all text-muted-foreground">
                <span>{text.executablePath}: </span>
                <span className="font-mono">{runtime.detail.executablePath}</span>
              </p>
            )}
            {runtime.authHint && <p className="m-0 text-xs text-muted-foreground">{runtime.authHint}</p>}
            {runtime.detail?.fixHint && runtime.detail.fixHint !== runtime.authHint && (
              <p className="m-0 text-xs text-muted-foreground">{runtime.detail.fixHint}</p>
            )}
            <div>
              <Button
                type="button"
                variant="default"
                size="compact"
                disabled={check.isPending}
                data-runtime-rescan={runtime.id}
                onClick={() => check.mutate(runtime.id)}
              >
                <RefreshCw size={12} strokeWidth={1.75} aria-hidden />
                {text.rescan}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
