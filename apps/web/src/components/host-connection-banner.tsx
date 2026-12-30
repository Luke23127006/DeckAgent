import { RefreshCw, TriangleAlert } from 'lucide-react'
import type { ChangeFeedConnectionState } from '../hooks/use-change-feed.ts'
import { shellText } from '../text.ts'
import { Button } from './ui/button.tsx'

export interface HostConnectionBannerProps {
  readonly connectionState: ChangeFeedConnectionState
  readonly attempt: number
  readonly onReconnect: () => void
}

/** Shows a quiet strip when the Host change feed reconnects, or a clear prompt when the token is no longer valid. */
export function HostConnectionBanner(props: HostConnectionBannerProps) {
  if (props.connectionState === 'connected') return null

  const authRequired = props.connectionState === 'auth-required'
  return (
    <div
      data-slot="host-connection-banner"
      data-state={props.connectionState}
      role={authRequired ? 'alert' : 'status'}
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-40 flex flex-wrap items-center justify-center gap-2 border-b border-border bg-card px-3 py-1.5 text-sm text-card-foreground shadow-lift"
    >
      {authRequired ? (
        <>
          <TriangleAlert size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-destructive" />
          <span className="font-medium">{shellText.connection.authTitle}</span>
          <span className="text-muted-foreground">{shellText.connection.authDetail}</span>
        </>
      ) : (
        <>
          <RefreshCw
            size={16}
            strokeWidth={1.75}
            aria-hidden
            className="shrink-0 text-muted-foreground motion-safe:animate-spin"
          />
          <span>{shellText.connection.reconnecting(props.attempt)}</span>
          <Button type="button" variant="default" size="compact" onClick={props.onReconnect}>
            {shellText.connection.reconnect}
          </Button>
        </>
      )}
    </div>
  )
}
