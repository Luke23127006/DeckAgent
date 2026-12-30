import type { RunError } from '../ports.ts'

export interface RetryContext {
  readonly error: RunError
  readonly attempt: number
  readonly maxRetries?: number
  readonly hadUserVisibleOutput: boolean
  readonly hadToolCall: boolean
  readonly hadApproval: boolean
  readonly random?: () => number
}

const defaultMaxRetries = 2

const baseDelayMs = 1000

export type RetryDecision = { readonly retry: true; readonly delayMs: number } | { readonly retry: false }

export function decideSafeRetry(context: RetryContext): RetryDecision {
  const maxRetries = context.maxRetries ?? defaultMaxRetries
  if (!context.error.retryable) return { retry: false }
  if (context.attempt >= maxRetries) return { retry: false }
  if (context.hadUserVisibleOutput) return { retry: false }
  if (context.hadToolCall) return { retry: false }
  if (context.hadApproval) return { retry: false }

  const random = context.random ?? Math.random
  const sample = random()
  const value = Number.isFinite(sample) ? Math.min(1, Math.max(0, sample)) : 0
  const cap = baseDelayMs * 2 ** context.attempt
  const delayMs = Math.round(cap / 2 + (cap / 2) * value)
  return { retry: true, delayMs }
}

/** Waits for `ms` unless `signal` aborts first. Returns false when aborted and true after the timer fires. */
export function abortableDelay(ms: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false)

  return new Promise(resolve => {
    let settled = false
    const finish = (value: boolean) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      resolve(value)
    }
    const onAbort = () => finish(false)
    const timer = setTimeout(() => finish(true), Math.max(0, ms))
    signal.addEventListener('abort', onAbort, { once: true })
  })
}
