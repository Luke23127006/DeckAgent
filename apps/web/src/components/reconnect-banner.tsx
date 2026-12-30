import { RefreshCw, WifiOff } from 'lucide-react'
import type { ProviderRetryState, StreamConnectionStatus } from '../hooks/use-request-stream.ts'
import { reconnectText } from '../text.ts'
import { Button } from './ui/button.tsx'

export interface ReconnectBannerProps {
  readonly status: StreamConnectionStatus
  readonly attempt: number
  readonly maxAttempts?: number
  readonly onReconnect: () => void
  readonly providerRetry?: ProviderRetryState | undefined
}

/** Shows automatic reconnect progress, the manual reconnect action and the provider retry notice. */
export function ReconnectBanner(props: ReconnectBannerProps) {
  const { status, attempt, maxAttempts = 5, onReconnect, providerRetry } = props

  if (status === 'idle' && !providerRetry) return null

  const exhausted = status === 'exhausted'
  const reconnecting = status === 'reconnecting'
  const text = exhausted
    ? reconnectText.exhausted
    : reconnecting
      ? reconnectText.reconnecting(attempt, maxAttempts)
      : providerRetry
        ? reconnectText.providerRetry(providerRetry.attempt, providerRetry.maxRetries)
        : ''

  return (
    <div
      className="mx-3 mt-2 flex flex-wrap items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground shadow-lift"
      role="status"
      aria-live="polite"
      data-slot="reconnect-banner"
      data-status={status}
    >
      {exhausted ? (
        <WifiOff size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-destructive" />
      ) : (
        <RefreshCw
          size={16}
          strokeWidth={1.75}
          aria-hidden
          className="shrink-0 text-muted-foreground motion-safe:animate-spin"
        />
      )}
      <span>{text}</span>
      {exhausted && (
        <Button variant="default" size="compact" type="button" onClick={onReconnect}>
          {reconnectText.reconnect}
        </Button>
      )}
    </div>
  )
}
