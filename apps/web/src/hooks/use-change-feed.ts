import type { QueryClient } from '@tanstack/react-query'
import { useQueryClient } from '@tanstack/react-query'
import type { ChangeNotice } from '@deckagent/host-contracts'
import { useCallback, useEffect, useRef, useState } from 'react'
import { queryKeyPrefixesForNotice, watchChatChanges, watchHostChanges } from '../api/changes.ts'
import { ApiClientError } from '../api/client.ts'

export interface ChangeFeedOptions {
  readonly sessionId?: string
  readonly enabled?: boolean
  readonly retryBaseMs?: number
  readonly retryMaxMs?: number
}

export type ChangeFeedConnectionState = 'connected' | 'reconnecting' | 'auth-required'

export interface ChangeFeedState {
  readonly connectionState: ChangeFeedConnectionState
  readonly attempt: number
  /** Starts a new connection attempt at once. */
  readonly reconnect: () => void
}

type ConnectionListener = (state: ChangeFeedConnectionState, attempt: number) => void

function waitForRetry(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    if (signal.aborted) {
      resolve()
      return
    }
    function done() {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', done, { once: true })
  })
}

async function followStream(
  stream: (signal: AbortSignal) => AsyncGenerator<ChangeNotice>,
  queryClient: QueryClient,
  signal: AbortSignal,
  retryBaseMs: number,
  retryMaxMs: number,
  onConnection?: ConnectionListener,
): Promise<void> {
  let retry = retryBaseMs
  let attempt = 0
  while (!signal.aborted) {
    try {
      for await (const notice of stream(signal)) {
        if (signal.aborted) return
        retry = retryBaseMs
        attempt = 0
        onConnection?.('connected', 0)
        for (const queryKey of queryKeyPrefixesForNotice(notice)) {
          void queryClient.invalidateQueries({ queryKey })
        }
      }
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof ApiClientError && error.code === 'AUTH_REQUIRED') {
        onConnection?.('auth-required', 0)
        return
      }
    }
    if (signal.aborted) return
    attempt += 1
    onConnection?.('reconnecting', attempt)
    await waitForRetry(retry, signal)
    if (signal.aborted) return
    retry = Math.min(retry * 2, retryMaxMs)
  }
}

/**
 * Invalidates the TanStack Query prefixes of each Host change notice. The hook writes no cache data. It reports the
 * connection state of the Host feed, the retry counter and a manual reconnect for the shell banner.
 */
export function useChangeFeed(options: ChangeFeedOptions = {}): ChangeFeedState {
  const { sessionId, enabled = true, retryBaseMs = 500, retryMaxMs = 10_000 } = options
  const queryClient = useQueryClient()
  const [connectionState, setConnectionState] = useState<ChangeFeedConnectionState>('connected')
  const [attempt, setAttempt] = useState(0)
  const restart = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!enabled) return
    let control = new AbortController()
    const onConnection: ConnectionListener = (state, nextAttempt) => {
      if (control.signal.aborted) return
      setConnectionState(state)
      setAttempt(nextAttempt)
    }
    const start = () => {
      control.abort()
      control = new AbortController()
      void followStream(watchHostChanges, queryClient, control.signal, retryBaseMs, retryMaxMs, onConnection)
    }
    start()
    restart.current = () => {
      setAttempt(0)
      setConnectionState('reconnecting')
      start()
    }
    return () => {
      control.abort()
      restart.current = null
    }
  }, [enabled, queryClient, retryBaseMs, retryMaxMs])

  useEffect(() => {
    if (!enabled || !sessionId) return
    const control = new AbortController()
    void followStream(
      signal => watchChatChanges(sessionId, signal),
      queryClient,
      control.signal,
      retryBaseMs,
      retryMaxMs,
    )
    return () => control.abort()
  }, [enabled, sessionId, queryClient, retryBaseMs, retryMaxMs])

  const reconnect = useCallback(() => {
    restart.current?.()
  }, [])

  return { connectionState, attempt, reconnect }
}
