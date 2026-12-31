import { Check, CircleHelp, CircleX, Copy, Download, KeyRound, RefreshCw, TriangleAlert } from 'lucide-react'
import { Button } from '../../../components/ui/button.tsx'
import { useToast } from '../../../contexts/toast-context.tsx'
import { useExportDiagnostics, useRuntimeCheck, useSystemInfo } from '../../../hooks/use-diagnostics.ts'
import { useSettings } from '../../../hooks/use-settings.ts'
import { diagnosticsSettingsText as text, failureFeedback, runtimesText } from '../../../text.ts'
import { runtimeCardState } from './runtimes-panel.tsx'

/** Bytes as a short KB or MB value. */
export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** The About & Diagnostics pane: app information, storage, runtime status and the support bundle export. */
export function DiagnosticsSettingsPane() {
  const info = useSystemInfo()
  const settings = useSettings()
  const check = useRuntimeCheck()
  const exportBundle = useExportDiagnostics()
  const toast = useToast()
  const data = info.data
  const runtime = check.data?.runtime ?? data?.runtime
  const runtimeList = check.data?.runtimes.length
    ? check.data.runtimes
    : settings.data?.runtimes && settings.data.runtimes.length > 0
      ? settings.data.runtimes
      : undefined

  async function copyPath() {
    if (!data) return
    try {
      if (typeof navigator === 'undefined' || typeof navigator.clipboard?.writeText !== 'function')
        throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(data.dataRoot)
      toast.push({ kind: 'success', title: text.copySuccess })
    } catch {
      toast.push({ kind: 'error', title: text.copyFailed })
    }
  }

  if (info.isPending)
    return (
      <div className="settings-scroll">
        <div className="settings-content">
          <p className="settings-message" role="status">
            {text.loading}
          </p>
        </div>
      </div>
    )

  if (!data)
    return (
      <div className="settings-scroll">
        <div className="settings-content">
          <div className="settings-message">
            <p role="alert">{text.loadFailed}</p>
            <Button type="button" variant="default" size="compact" onClick={() => void info.refetch()}>
              {text.retry}
            </Button>
          </div>
        </div>
      </div>
    )

  return (
    <div className="settings-scroll">
      <div className="settings-content max-w-2xl">
        <div className="settings-title">
          <h3>{text.heading}</h3>
        </div>
        <section className="settings-field" aria-labelledby="diagnostics-about-heading">
          <h4 className="settings-label" id="diagnostics-about-heading">
            {text.about}
          </h4>
          <dl className="m-0 grid grid-cols-[minmax(120px,auto)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{text.appVersion}</dt>
            <dd className="m-0 font-mono">{data.appVersion}</dd>
            <dt className="text-muted-foreground">{text.nodeVersion}</dt>
            <dd className="m-0 font-mono">{data.nodeVersion}</dd>
            <dt className="text-muted-foreground">{text.platform}</dt>
            <dd className="m-0 font-mono">{data.platform}</dd>
            <dt className="text-muted-foreground">{text.dataRoot}</dt>
            <dd className="m-0 flex min-w-0 flex-wrap items-center gap-2">
              <span className="font-mono break-all">{data.dataRoot}</span>
              <Button type="button" variant="default" size="compact" onClick={() => void copyPath()}>
                <Copy size={14} strokeWidth={1.75} aria-hidden />
                {text.copyPath}
              </Button>
            </dd>
          </dl>
        </section>
        <section className="settings-field" aria-labelledby="diagnostics-storage-heading">
          <h4 className="settings-label" id="diagnostics-storage-heading">
            {text.storage}
          </h4>
          <dl className="m-0 grid grid-cols-[minmax(120px,auto)_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
            {(['databases', 'attachments', 'decks', 'runtime', 'total'] as const).map(key => (
              <div key={key} className="contents">
                <dt className="text-muted-foreground">{text.storageLabels[key]}</dt>
                <dd className="m-0 font-mono tabular-nums">{formatStorageBytes(data.storageBytes[key])}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="settings-field" aria-labelledby="diagnostics-runtime-heading">
          <div className="settings-label-row">
            <h4 className="settings-label" id="diagnostics-runtime-heading">
              {text.runtime.heading}
            </h4>
            <Button
              type="button"
              variant="default"
              size="compact"
              disabled={check.isPending}
              onClick={() =>
                check.mutate(undefined, {
                  onError: () => {
                    toast.push({ kind: 'error', title: text.runtime.rescanFailed })
                  },
                })
              }
            >
              <RefreshCw size={14} strokeWidth={1.75} aria-hidden />
              {check.isPending ? text.runtime.rescanning : runtimeList ? runtimesText.rescanAll : text.runtime.rescan}
            </Button>
          </div>
          {runtimeList ? (
            <ul className="m-0 grid list-none gap-2 p-0" aria-label={runtimesText.listLabel}>
              {runtimeList.map(runtime => {
                const status = runtimeCardState(runtime)
                return (
                  <li key={runtime.id} data-diagnostics-runtime={runtime.id} className="settings-note grid gap-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{runtime.label}</span>
                      <span className="inline-flex items-center gap-1 text-xs" data-runtime-state={status.state}>
                        {status.state === 'ready' ? (
                          <Check size={14} strokeWidth={1.75} aria-hidden className="text-(--ok)" />
                        ) : status.state === 'sign-in' ? (
                          <KeyRound size={14} strokeWidth={1.75} aria-hidden className="text-destructive" />
                        ) : status.state === 'not-installed' ? (
                          <CircleX size={14} strokeWidth={1.75} aria-hidden className="text-destructive" />
                        ) : (
                          <CircleHelp size={14} strokeWidth={1.75} aria-hidden className="text-muted-foreground" />
                        )}
                        {status.label}
                      </span>
                    </div>
                    {runtime.detail?.executablePath && (
                      <p className="m-0 text-xs break-all">
                        <span className="text-muted-foreground">{text.runtime.executablePath}: </span>
                        <span className="font-mono">{runtime.detail.executablePath}</span>
                      </p>
                    )}
                    {runtime.detail?.version && (
                      <p className="m-0 text-xs">
                        <span className="text-muted-foreground">{text.runtime.version}: </span>
                        <span className="font-mono">{runtime.detail.version}</span>
                      </p>
                    )}
                    {runtime.authHint && <p className="m-0 text-xs text-muted-foreground">{runtime.authHint}</p>}
                    {runtime.detail?.fixHint && runtime.detail.fixHint !== runtime.authHint && (
                      <p className="m-0 text-xs text-muted-foreground">{runtime.detail.fixHint}</p>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            runtime && (
              <div
                className="settings-note grid gap-2"
                data-runtime-status={runtime.available ? 'available' : 'unavailable'}
              >
                <p className="m-0 flex items-center gap-2 font-medium">
                  {runtime.available ? (
                    <Check size={15} strokeWidth={1.75} aria-hidden className="shrink-0 text-(--ok)" />
                  ) : (
                    <TriangleAlert size={15} strokeWidth={1.75} aria-hidden className="shrink-0 text-destructive" />
                  )}
                  <span>{runtime.available ? text.runtime.available : text.runtime.unavailable}</span>
                </p>
                {!runtime.available && runtime.reason && (
                  <p className="m-0 text-xs text-muted-foreground">{failureFeedback(runtime.reason).label}</p>
                )}
                {runtime.detail?.executablePath && (
                  <p className="m-0 text-xs break-all">
                    <span className="text-muted-foreground">{text.runtime.executablePath}: </span>
                    <span className="font-mono">{runtime.detail.executablePath}</span>
                  </p>
                )}
                {runtime.detail?.version && (
                  <p className="m-0 text-xs">
                    <span className="text-muted-foreground">{text.runtime.version}: </span>
                    <span className="font-mono">{runtime.detail.version}</span>
                  </p>
                )}
                {runtime.detail?.searchedLocations && runtime.detail.searchedLocations.length > 0 && (
                  <div className="grid gap-1 text-xs">
                    <span className="text-muted-foreground">{text.runtime.searchedLocations}</span>
                    <ul className="m-0 grid gap-0.5 pl-4 font-mono">
                      {runtime.detail.searchedLocations.map(location => (
                        <li key={location} className="break-all">
                          {location}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {runtime.detail?.fixHint && (
                  <p className="m-0 text-xs">
                    <span className="text-muted-foreground">{text.runtime.fixHint}: </span>
                    {runtime.detail.fixHint}
                  </p>
                )}
              </div>
            )
          )}
        </section>
        <section className="settings-field">
          <div>
            <Button
              type="button"
              variant="primary"
              disabled={exportBundle.isPending}
              onClick={() => exportBundle.mutate()}
            >
              <Download size={14} strokeWidth={1.75} aria-hidden />
              {exportBundle.isPending ? text.export.busy : text.export.label}
            </Button>
          </div>
        </section>
      </div>
    </div>
  )
}
