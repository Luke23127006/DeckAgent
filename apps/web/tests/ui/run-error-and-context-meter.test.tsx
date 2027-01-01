// What this file checks: RunErrorCard, RunPausedCard, ReconnectBanner, ContextMeter, the bounded 5-attempt stream
// reconnect with manual reconnect, PROVIDER_RETRYING notice and live usage events, and the continue and compact HTTP
// calls of the Browser client.
// Environment: Vitest with jsdom and Testing Library. MSW replaces only the Host HTTP boundary. The bounded reconnect
// test uses fake timers so the 500..2000 ms backoff runs without real waiting.
// How to run: corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/ui/run-error-and-context-meter.test.tsx
// Expected result: all tests pass. Expected labels come from the Wave 1 Task 08 contract: "Retry now",
// "Open model settings", "Copy details", "Diagnostics", "Continue (+8 steps)", "Paused at the run safety budget",
// "Reconnecting (2/5)...", "Connection lost", "Reconnect", "Provider busy — retrying (1/2)...", "83%",
// "165K in · 2.4K out", "1.2K in", "Compact conversation".
// Fault tried: the stream retry loop was unbounded, so the 5-failure test kept making requests after "Connection lost";
// ContextMeter drew a percentage when contextWindow was missing, so the test showed "NaN%". Both tests failed before the
// fixes.
import '@testing-library/jest-dom/vitest'
import type { RequestEvent, RequestSnapshot, StoredRequest, WebSession } from '@deckagent/host-contracts'
import { QueryClient } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { chatsKeys, compactChat } from '../../src/api/chats.ts'
import { configureApiClient } from '../../src/api/client.ts'
import { continueRequest } from '../../src/api/requests.ts'
import { ContextMeter } from '../../src/components/context-meter.tsx'
import { ReconnectBanner } from '../../src/components/reconnect-banner.tsx'
import { RequestRow } from '../../src/components/request-row.tsx'
import { RunErrorCard, RunPausedCard } from '../../src/components/run-error-card.tsx'
import { Conversation } from '../../src/hooks/use-conversation.ts'
import type { ConversationDeck } from '../../src/hooks/use-conversation.ts'
import { useRequestStream } from '../../src/hooks/use-request-stream.ts'

const origin = 'http://127.0.0.1:4321'
const server = setupServer()

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))

afterEach(() => {
  cleanup()
  server.resetHandlers()
  vi.restoreAllMocks()
  vi.useRealTimers()
  Reflect.deleteProperty(window.navigator, 'clipboard')
})

afterAll(() => server.close())

function snapshot(fields: Partial<RequestSnapshot> = {}): RequestSnapshot {
  return {
    requestId: 'req-1',
    sessionId: 'chat-1',
    status: 'failed',
    text: '',
    sequence: 1,
    ...fields,
  }
}

function storedRequest(fields: Partial<StoredRequest> = {}): StoredRequest {
  return {
    requestId: 'req-1',
    sessionId: 'chat-1',
    status: 'failed',
    selection: { provider: 'openai', model: 'gpt-5' },
    historyStart: 0,
    startedAt: '2026-12-30T12:00:00.000Z',
    lastSequence: 1,
    ...fields,
  }
}

const baseActions = {
  retry: () => {},
  settings: () => {},
  draft: () => '',
  approve: async () => {},
}

/** A minimal navigator.clipboard fake for the "Copy details" button. */
function stubClipboard() {
  const writeText = vi.fn(async (_text: string) => {})
  Object.defineProperty(window.navigator, 'clipboard', { value: { writeText }, configurable: true })
  return writeText
}

describe('RunErrorCard', () => {
  it('shows the failure outside the collapsed row, expands redacted diagnostics, copies only diagnostics and opens settings', async () => {
    const user = userEvent.setup()
    const writeText = stubClipboard()
    const onRetryNow = vi.fn()
    const onOpenSettings = vi.fn()
    const onEditPrompt = vi.fn()
    render(
      <RunErrorCard
        requestId="req-1"
        errorCode="PROVIDER_AUTH"
        errorDetail={{
          httpStatus: 401,
          errorType: 'ProviderAuthError',
          stderrTail: 'Authorization: Bearer sk-secret123\n401 Unauthorized',
        }}
        onRetryNow={onRetryNow}
        onOpenSettings={onOpenSettings}
        onEditPrompt={onEditPrompt}
      />,
    )

    expect(screen.getByRole('button', { name: 'Retry now' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open model settings' })).toBeInTheDocument()
    expect(screen.getByText('The model provider refused the key or the model')).toBeInTheDocument()
    expect(screen.queryByText(/401 Unauthorized/)).not.toBeInTheDocument()

    const diagnostics = screen.getByRole('button', { name: 'Diagnostics' })
    expect(diagnostics).toHaveAttribute('aria-expanded', 'false')
    await user.click(diagnostics)
    expect(diagnostics).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('HTTP status: 401')).toBeInTheDocument()
    expect(screen.getByText(/401 Unauthorized/)).toBeInTheDocument()
    expect(screen.queryByText(/sk-secret123/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Copy details' }))
    expect(writeText).toHaveBeenCalledTimes(1)
    const copied = writeText.mock.calls[0]?.[0] ?? ''
    expect(copied).toContain('PROVIDER_AUTH')
    expect(copied).toContain('401')
    expect(copied).toContain('ProviderAuthError')
    expect(copied).toContain('req-1')
    expect(copied).toContain('401 Unauthorized')
    expect(copied).not.toContain('sk-secret123')
    expect(copied).not.toContain('Make a deck')
  })

  it('shows the interrupted copy and Edit prompt without an error code', () => {
    render(
      <RunErrorCard
        requestId="req-1"
        interrupted
        onRetryNow={() => {}}
        onOpenSettings={() => {}}
        onEditPrompt={() => {}}
      />,
    )
    expect(screen.getByText('The answer is not complete')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit prompt' })).toBeInTheDocument()
  })

  it('renders the failure card outside a closed failed request row', () => {
    const onRetryNow = vi.fn()
    render(
      <RequestRow
        id="req-9"
        number={1}
        state="failed"
        live={snapshot({ requestId: 'req-9', status: 'failed', errorCode: 'REQUEST_FAILED' })}
        stored={storedRequest({ requestId: 'req-9', errorCode: 'REQUEST_FAILED' })}
        records={[]}
        disconnected={false}
        original={{ role: 'user', content: 'Make a deck' }}
        newest={false}
        actions={{ ...baseActions, retryNow: onRetryNow }}
      />,
    )
    const details = document.querySelector('details')
    expect(details).toHaveAttribute('data-open', 'false')
    expect(screen.getByRole('button', { name: 'Retry now' })).toBeInTheDocument()
  })

  it('retries in one click and disables Retry now while a request is active, and offers Edit prompt otherwise', async () => {
    const user = userEvent.setup()
    const onRetryNow = vi.fn()
    const onOpenSettings = vi.fn()
    const onEditPrompt = vi.fn()
    const view = render(
      <RunErrorCard
        requestId="req-1"
        errorCode="REQUEST_FAILED"
        onRetryNow={onRetryNow}
        onOpenSettings={onOpenSettings}
        onEditPrompt={onEditPrompt}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Retry now' }))
    expect(onRetryNow).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Open model settings' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Edit prompt' }))
    expect(onEditPrompt).toHaveBeenCalledTimes(1)

    view.rerender(
      <RunErrorCard
        requestId="req-1"
        errorCode="REQUEST_FAILED"
        busy
        onRetryNow={onRetryNow}
        onOpenSettings={onOpenSettings}
        onEditPrompt={onEditPrompt}
      />,
    )
    expect(screen.getByRole('button', { name: 'Retry now' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Retry now' }))
    expect(onRetryNow).toHaveBeenCalledTimes(1)
  })
})

describe('RunPausedCard', () => {
  it('continues a step-limit pause with the +8 steps action and disables it while busy', async () => {
    const user = userEvent.setup()
    const onContinue = vi.fn()
    const onOpenSettings = vi.fn()
    const view = render(
      <RunPausedCard
        requestId="req-1"
        stopReason="step-limit"
        busy
        onContinue={onContinue}
        onOpenSettings={onOpenSettings}
      />,
    )
    expect(screen.getByText('Paused after reaching the step limit')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue (+8 steps)' })).toBeDisabled()
    view.rerender(
      <RunPausedCard
        requestId="req-1"
        stopReason="step-limit"
        onContinue={onContinue}
        onOpenSettings={onOpenSettings}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Continue (+8 steps)' }))
    expect(onContinue).toHaveBeenCalledWith('req-1')
  })

  it('shows budget copy and both Continue and Open model settings, and renders outside a closed paused row', async () => {
    const user = userEvent.setup()
    const onContinue = vi.fn()
    const onOpenSettings = vi.fn()
    render(
      <>
        <RequestRow
          id="req-1"
          number={1}
          state="paused"
          live={snapshot({ status: 'paused', stopReason: 'budget-exceeded' })}
          stored={storedRequest({ status: 'paused', stopReason: 'budget-exceeded' })}
          records={[]}
          disconnected={false}
          original={{ role: 'user', content: 'Make a deck' }}
          newest={false}
          actions={{ ...baseActions, continueRequest: onContinue, settings: onOpenSettings }}
        />
        <RunPausedCard
          requestId="req-1"
          stopReason="budget-exceeded"
          onContinue={onContinue}
          onOpenSettings={onOpenSettings}
        />
      </>,
    )
    expect(document.querySelector('details')).toHaveAttribute('data-open', 'false')
    expect(screen.getAllByText('Paused at the run safety budget').length).toBeGreaterThan(0)
    expect(screen.getAllByRole('button', { name: 'Continue' }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('button', { name: 'Open model settings' }).length).toBeGreaterThan(0)
    const row = document.querySelector('details[data-status="paused"]')
    expect(row?.querySelector('.request-state')).toHaveTextContent('Paused at the run safety budget')
    expect(row?.querySelector('.request-feedback')).toHaveTextContent('DeckAgent stopped at the run safety budget.')
    await user.click(screen.getAllByRole('button', { name: 'Continue' })[0])
    expect(onContinue).toHaveBeenCalledWith('req-1')
  })

  it('hides Retry now and Continue on superseded older rows while keeping Edit prompt', () => {
    render(
      <>
        <RequestRow
          id="req-old-failed"
          number={1}
          state="failed"
          live={snapshot({ requestId: 'req-old-failed', status: 'failed', errorCode: 'REQUEST_FAILED' })}
          stored={storedRequest({ requestId: 'req-old-failed', errorCode: 'REQUEST_FAILED' })}
          records={[]}
          disconnected={false}
          original={{ role: 'user', content: 'Old failed turn' }}
          newest={false}
          isLatestRequest={false}
          actions={{ ...baseActions, retryNow: () => {} }}
        />
        <RequestRow
          id="req-old-paused"
          number={2}
          state="paused"
          live={snapshot({ requestId: 'req-old-paused', status: 'paused', stopReason: 'budget-exceeded' })}
          stored={storedRequest({ requestId: 'req-old-paused', status: 'paused', stopReason: 'budget-exceeded' })}
          records={[]}
          disconnected={false}
          original={{ role: 'user', content: 'Old paused turn' }}
          newest={false}
          isLatestRequest={false}
          actions={{ ...baseActions, continueRequest: () => {} }}
        />
      </>,
    )
    expect(screen.queryByRole('button', { name: 'Retry now' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Continue/ })).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Edit prompt' }).length).toBeGreaterThan(0)
  })

  it('shows step-limit paused copy in the request row without failure copy', () => {
    render(
      <RequestRow
        id="req-step"
        number={1}
        state="paused"
        live={snapshot({ requestId: 'req-step', status: 'paused', stopReason: 'step-limit' })}
        stored={storedRequest({ requestId: 'req-step', status: 'paused', stopReason: 'step-limit' })}
        records={[]}
        disconnected={false}
        original={{ role: 'user', content: 'Make a deck' }}
        newest={false}
        actions={baseActions}
      />,
    )
    const row = document.querySelector('details[data-status="paused"]')
    expect(row?.querySelector('.request-state')).toHaveTextContent('Paused after reaching the step limit')
    expect(row?.querySelector('.request-feedback')).toHaveTextContent(
      'DeckAgent stopped at the step limit to keep this run bounded.',
    )
    expect(screen.queryByText(/Not complete -/)).toBeNull()
  })
})

describe('ReconnectBanner', () => {
  it('shows reconnect progress, hides when healthy and shows the manual action only when exhausted', () => {
    const onReconnect = vi.fn()
    const view = render(<ReconnectBanner status="reconnecting" attempt={2} onReconnect={onReconnect} />)
    expect(screen.getByText('Reconnecting (2/5)...')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reconnect' })).not.toBeInTheDocument()

    view.rerender(<ReconnectBanner status="idle" attempt={0} onReconnect={onReconnect} />)
    expect(view.container).toBeEmptyDOMElement()

    view.rerender(
      <ReconnectBanner
        status="exhausted"
        attempt={5}
        onReconnect={onReconnect}
        providerRetry={{ attempt: 1, maxRetries: 2 }}
      />,
    )
    expect(screen.getByText('Connection lost')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }))
    expect(onReconnect).toHaveBeenCalledTimes(1)

    view.rerender(
      <ReconnectBanner
        status="idle"
        attempt={0}
        onReconnect={onReconnect}
        providerRetry={{ attempt: 1, maxRetries: 2 }}
      />,
    )
    expect(screen.getByText('Provider busy — retrying (1/2)...')).toBeInTheDocument()
  })
})

describe('useRequestStream reconnect and notices', () => {
  it('stops after 5 failures, shows Connection lost, and manual Reconnect restarts the stream', async () => {
    vi.useFakeTimers()
    configureApiClient({ origin, token: 'stream-token' })
    let attempts = 0
    let healthy = false
    const encoder = new TextEncoder()
    server.use(
      http.get(`${origin}/api/requests/req-1/events`, () => {
        attempts += 1
        if (!healthy) return new HttpResponse(null, { status: 500 })
        const stream = new ReadableStream({
          start(controller) {
            const event: RequestEvent = {
              requestId: 'req-1',
              sequence: 1,
              timestamp: '2026-12-30T12:00:00.000Z',
              kind: 'status',
              status: 'active',
            }
            controller.enqueue(encoder.encode(`event: request\ndata: ${JSON.stringify(event)}\n\n`))
          },
        })
        return new HttpResponse(stream, { headers: { 'content-type': 'text/event-stream' } })
      }),
    )

    function Harness() {
      const stream = useRequestStream(
        { requestId: 'req-1', sessionId: 'chat-1', generation: 1 },
        {
          snapshot: () => {},
          activity: () => {},
          summarized: () => {},
          connectionLost: () => {},
          ended: () => {},
        },
      )
      return (
        <>
          <ReconnectBanner
            status={stream.status}
            attempt={stream.attempt}
            maxAttempts={stream.maxAttempts}
            providerRetry={stream.providerRetry}
            onReconnect={stream.reconnect}
          />
          <p data-testid="attempt">{stream.attempt}</p>
        </>
      )
    }

    render(<Harness />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(attempts).toBe(1)
    for (const delay of [500, 1000, 1500, 2000]) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(delay)
      })
    }
    expect(attempts).toBe(5)
    expect(screen.getByText('Connection lost')).toBeInTheDocument()
    expect(screen.getByTestId('attempt')).toHaveTextContent('5')
    expect(screen.queryByText('Reconnecting (2/5)...')).not.toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000)
    })
    expect(attempts).toBe(5)

    healthy = true
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(attempts).toBe(6)
    expect(screen.getByTestId('attempt')).toHaveTextContent('0')
    expect(screen.queryByText('Connection lost')).not.toBeInTheDocument()
  })

  it('shows provider retry copy on PROVIDER_RETRYING and clears it when text arrives', async () => {
    configureApiClient({ origin, token: 'stream-token' })
    const encoder = new TextEncoder()
    let controller: ReadableStreamDefaultController<Uint8Array> | undefined
    server.use(
      http.get(`${origin}/api/requests/req-1/events`, () => {
        const stream = new ReadableStream<Uint8Array>({
          start(value) {
            controller = value
            const notice: RequestEvent = {
              requestId: 'req-1',
              sequence: 1,
              timestamp: '2026-12-30T12:00:00.000Z',
              kind: 'notice',
              code: 'PROVIDER_RETRYING',
              detail: { attempt: 1, maxRetries: 2, delayMs: 1000 },
            }
            value.enqueue(encoder.encode(`event: request\ndata: ${JSON.stringify(notice)}\n\n`))
          },
        })
        return new HttpResponse(stream, { headers: { 'content-type': 'text/event-stream' } })
      }),
    )

    function Harness() {
      const stream = useRequestStream(
        { requestId: 'req-1', sessionId: 'chat-1', generation: 1 },
        {
          snapshot: () => {},
          activity: () => {},
          summarized: () => {},
          connectionLost: () => {},
          ended: () => {},
        },
      )
      return (
        <ReconnectBanner
          status={stream.status}
          attempt={stream.attempt}
          maxAttempts={stream.maxAttempts}
          providerRetry={stream.providerRetry}
          onReconnect={stream.reconnect}
        />
      )
    }

    render(<Harness />)
    expect(await screen.findByText('Provider busy — retrying (1/2)...')).toBeInTheDocument()
    act(() => {
      const text: RequestEvent = {
        requestId: 'req-1',
        sequence: 2,
        timestamp: '2026-12-30T12:00:01.000Z',
        kind: 'text',
        part: 'answer',
        text: 'Hello',
      }
      controller?.enqueue(encoder.encode(`event: request\ndata: ${JSON.stringify(text)}\n\n`))
    })
    await waitFor(() => expect(screen.queryByText('Provider busy — retrying (1/2)...')).not.toBeInTheDocument())

    act(() => {
      const notice: RequestEvent = {
        requestId: 'req-1',
        sequence: 3,
        timestamp: '2026-12-30T12:00:02.000Z',
        kind: 'notice',
        code: 'PROVIDER_RETRYING',
        detail: { attempt: 2, maxRetries: 2 },
      }
      controller?.enqueue(encoder.encode(`event: request\ndata: ${JSON.stringify(notice)}\n\n`))
    })
    expect(await screen.findByText('Provider busy — retrying (2/2)...')).toBeInTheDocument()

    act(() => {
      const status: RequestEvent = {
        requestId: 'req-1',
        sequence: 4,
        timestamp: '2026-12-30T12:00:03.000Z',
        kind: 'status',
        status: 'completed',
      }
      controller?.enqueue(encoder.encode(`event: request\ndata: ${JSON.stringify(status)}\n\n`))
    })
    await waitFor(() => expect(screen.queryByText('Provider busy — retrying (2/2)...')).not.toBeInTheDocument())
  })

  it('tracks usage events and keeps the latest usage', async () => {
    configureApiClient({ origin, token: 'stream-token' })
    const encoder = new TextEncoder()
    const streamController = { current: undefined as ReadableStreamDefaultController<Uint8Array> | undefined }
    server.use(
      http.get(`${origin}/api/requests/req-1/events`, () => {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            streamController.current = controller
          },
        })
        return new HttpResponse(stream, { headers: { 'content-type': 'text/event-stream' } })
      }),
    )
    const usages: (readonly [number, number] | undefined)[] = []

    function Harness() {
      const stream = useRequestStream(
        { requestId: 'req-1', sessionId: 'chat-1', generation: 1 },
        {
          snapshot: () => {},
          activity: () => {},
          summarized: () => {},
          connectionLost: () => {},
          ended: () => {},
          usage: (_target, usage) => {
            usages.push(
              usage.inputTokens === undefined || usage.outputTokens === undefined
                ? undefined
                : [usage.inputTokens, usage.outputTokens],
            )
          },
        },
      )
      return <p data-testid="usage">{JSON.stringify(stream.usage ?? null)}</p>
    }

    render(<Harness />)
    await waitFor(() => expect(streamController.current).toBeDefined())
    act(() => {
      const event: RequestEvent = {
        requestId: 'req-1',
        sequence: 1,
        timestamp: '2026-12-30T12:00:00.000Z',
        kind: 'usage',
        usage: { modelCalls: 1, inputTokens: 1200, outputTokens: 400, contextWindow: 200_000 },
      }
      streamController.current?.enqueue(encoder.encode(`event: request\ndata: ${JSON.stringify(event)}\n\n`))
    })
    await waitFor(() => expect(screen.getByTestId('usage')).toHaveTextContent('"inputTokens":1200'))
    expect(usages).toContainEqual([1200, 400])
  })
})

describe('ContextMeter', () => {
  it('shows 83%, the token summary and runs Compact conversation', async () => {
    const user = userEvent.setup()
    const onCompact = vi.fn()
    render(
      <ContextMeter
        usage={{ modelCalls: 4, inputTokens: 165_000, outputTokens: 2_400, contextWindow: 200_000 }}
        hasHistory
        busy={false}
        compacting={false}
        onCompact={onCompact}
      />,
    )
    expect(screen.getByText(/83%/)).toHaveClass('text-destructive')
    expect(screen.getByText('83% · Near limit')).toBeInTheDocument()
    expect(screen.getByText('165K in · 2.4K out')).toHaveAttribute(
      'title',
      '4 model calls · 165,000 input tokens · 2,400 output tokens',
    )
    const compact = screen.getByRole('button', { name: 'Compact conversation' })
    expect(compact).toBeEnabled()
    await user.click(compact)
    expect(onCompact).toHaveBeenCalledTimes(1)
  })

  it('shows token counts without a percentage when contextWindow is missing, and disables Compact when busy or empty', () => {
    const view = render(
      <ContextMeter
        usage={{ modelCalls: 1, inputTokens: 1200 }}
        hasHistory
        busy={false}
        compacting={false}
        onCompact={() => {}}
      />,
    )
    expect(screen.getByText('1.2K in')).toBeInTheDocument()
    expect(view.container.textContent ?? '').not.toMatch(/NaN%|Infinity%/)
    expect(view.container.textContent ?? '').not.toContain('%')

    view.rerender(
      <ContextMeter
        usage={{ modelCalls: 1, inputTokens: 1200 }}
        hasHistory
        busy
        compacting={false}
        onCompact={() => {}}
      />,
    )
    expect(screen.getByRole('button', { name: 'Compact conversation' })).toBeDisabled()

    view.rerender(
      <ContextMeter
        usage={{ modelCalls: 1, inputTokens: 1200 }}
        hasHistory={false}
        busy={false}
        compacting={false}
        onCompact={() => {}}
      />,
    )
    expect(screen.getByRole('button', { name: 'Compact conversation' })).toBeDisabled()

    view.rerender(
      <ContextMeter
        usage={{ modelCalls: 1, inputTokens: 1200 }}
        hasHistory
        busy={false}
        compacting
        onCompact={() => {}}
      />,
    )
    expect(screen.getByRole('button', { name: 'Compacting…' })).toBeDisabled()

    view.rerender(
      <ContextMeter usage={undefined} hasHistory={false} busy={false} compacting={false} onCompact={() => {}} />,
    )
    expect(screen.queryByRole('button', { name: 'Compact conversation' })).not.toBeInTheDocument()
  })

  it('clamps the percentage to 100% for extreme token counts and ignores invalid context windows', () => {
    const view = render(
      <ContextMeter
        usage={{ modelCalls: 2, inputTokens: 900_000, outputTokens: 10, contextWindow: 200_000 }}
        hasHistory
        busy={false}
        compacting={false}
        onCompact={() => {}}
      />,
    )
    expect(screen.getByText('100% · Near limit')).toBeInTheDocument()

    view.rerender(
      <ContextMeter
        usage={{ modelCalls: 2, inputTokens: 1200, contextWindow: 0 }}
        hasHistory
        busy={false}
        compacting={false}
        onCompact={() => {}}
      />,
    )
    expect(view.container.textContent ?? '').not.toContain('%')
    expect(view.container.textContent ?? '').not.toMatch(/NaN|Infinity/)

    view.rerender(
      <ContextMeter
        usage={{ modelCalls: 2, inputTokens: 1200, contextWindow: Number.POSITIVE_INFINITY }}
        hasHistory
        busy={false}
        compacting={false}
        onCompact={() => {}}
      />,
    )
    expect(view.container.textContent ?? '').not.toContain('%')
    expect(view.container.textContent ?? '').not.toMatch(/NaN|Infinity/)
  })
})

describe('continue and compact API calls', () => {
  it('posts to the continue and compact endpoints and decodes the replies', async () => {
    configureApiClient({ origin, token: 'api-token' })
    const calls: { readonly path: string; readonly method: string | undefined }[] = []
    server.use(
      http.post(`${origin}/api/requests/req-1/continue`, ({ request }) => {
        calls.push({ path: new URL(request.url).pathname, method: request.method })
        return HttpResponse.json(
          snapshot({
            requestId: 'req-2',
            status: 'active',
            text: '',
            sequence: 0,
          }),
          { status: 202 },
        )
      }),
      http.post(`${origin}/api/sessions/chat-1/compact`, ({ request }) => {
        calls.push({ path: new URL(request.url).pathname, method: request.method })
        return HttpResponse.json({ compacted: true, requestId: 'req-3' })
      }),
      http.post(`${origin}/api/sessions/chat-bad/compact`, () =>
        HttpResponse.json({ compacted: false, requestId: 'req-3' }),
      ),
    )
    const continued = await continueRequest('req-1')
    expect(continued.requestId).toBe('req-2')
    expect(continued.status).toBe('active')
    const compacted = await compactChat('chat-1')
    expect(compacted).toEqual({ compacted: true, requestId: 'req-3' })
    expect(calls).toEqual([
      { path: '/api/requests/req-1/continue', method: 'POST' },
      { path: '/api/sessions/chat-1/compact', method: 'POST' },
    ])
    await expect(compactChat('chat-bad')).rejects.toThrow('INVALID_RESPONSE')
  })
})

const baseDeck: ConversationDeck = {
  briefVersion: undefined,
  preparingDeck: false,
  deck: undefined,
  openChat: () => {},
  openWorkflow: async () => {},
  refreshWorkflow: async () => {},
  requestRevision: () => {},
  command: () => undefined,
  hasAnswers: () => false,
  clearAnswers: () => {},
}

const hostChat: WebSession = {
  sessionId: 'chat-1',
  workspaceId: 'default',
  createdAt: '2026-11-27T00:00:00.000Z',
  updatedAt: '2026-11-27T00:00:00.000Z',
  messageCount: 1,
  readable: true,
  selectable: true,
  hasSlides: false,
  hasDraft: false,
}

function registerChatHost(): void {
  server.use(
    http.get(`${origin}/api/settings`, () =>
      HttpResponse.json({
        providers: [],
        providersVersion: 0,
        preferencesVersion: 0,
        persistentKeys: false,
        builtIns: [],
        runtime: { available: false },
      }),
    ),
    http.get(`${origin}/api/sessions`, () => HttpResponse.json([hostChat])),
    http.get(`${origin}/api/workspaces`, () =>
      HttpResponse.json({
        workspaces: [{ id: 'default', name: 'Default', folder: null, isDefault: true, folderStatus: 'none' }],
        selectedId: 'default',
        version: 0,
      }),
    ),
    http.get(`${origin}/api/sessions/chat-1/history`, () => HttpResponse.json([])),
    http.get(`${origin}/api/sessions/chat-1/activities`, () => HttpResponse.json([])),
    http.get(`${origin}/api/sessions/chat-1/requests`, () => HttpResponse.json([])),
  )
}

function conversationWithChat(): Conversation {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cache.setQueryData(chatsKeys.list, [hostChat])
  const conversation = new Conversation(cache, () => baseDeck, { openSettings: () => {}, missingChat: () => {} })
  conversation.currentId = 'chat-1'
  return conversation
}

function conversationWithFailedTurn(): Conversation {
  const conversation = conversationWithChat()
  conversation.history = [
    {
      role: 'user',
      content: 'Retry this turn',
      attachments: [
        { attachmentId: 'att-ready', name: 'ready.pdf', state: 'ready', byteSize: 10 },
        { attachmentId: 'att-rejected', name: 'bad.pdf', state: 'rejected', byteSize: 5 },
      ],
    },
  ]
  conversation.requests = [
    {
      requestId: 'req-1',
      sessionId: 'chat-1',
      status: 'failed',
      selection: { provider: 'openai', model: 'gpt-5' },
      historyStart: 0,
      startedAt: '2026-12-30T12:00:00.000Z',
      lastSequence: 1,
      publicResearch: true,
    },
  ]
  return conversation
}

describe('Conversation actions', () => {
  it('retries a failed turn with its text and only ready attachments', async () => {
    configureApiClient({ origin, token: 'api-token' })
    registerChatHost()
    const bodies: unknown[] = []
    server.use(
      http.post(`${origin}/api/requests`, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json(snapshot({ requestId: 'req-2', status: 'active', text: '', sequence: 0 }), {
          status: 202,
        })
      }),
    )
    const conversation = conversationWithFailedTurn()
    await conversation.retryNow('req-1')
    expect(bodies).toHaveLength(1)
    expect(bodies[0]).toMatchObject({
      sessionId: 'chat-1',
      input: 'Retry this turn',
      attachmentIds: ['att-ready'],
      retryOfRequestId: 'req-1',
      publicResearch: true,
    })
    expect(conversation.activeRequestId).toBe('req-2')
    expect(conversation.live.get('req-2')?.status).toBe('active')
    expect(conversation.sending.size).toBe(0)
  })

  it('retries a failed turn with the current chat mode and MCP server selection', async () => {
    configureApiClient({ origin, token: 'api-token' })
    registerChatHost()
    const bodies: unknown[] = []
    server.use(
      http.post(`${origin}/api/requests`, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json(snapshot({ requestId: 'req-2', status: 'active', text: '', sequence: 0 }), {
          status: 202,
        })
      }),
    )
    const conversation = conversationWithFailedTurn()
    const internal = conversation as unknown as {
      readonly localModes: Map<string, string>
      readonly localMcpServerIds: Map<string, readonly string[]>
    }
    internal.localModes.set('chat-1', 'plan')
    internal.localMcpServerIds.set('chat-1', ['docs'])
    await conversation.retryNow('req-1')
    expect(bodies).toHaveLength(1)
    expect(bodies[0]).toMatchObject({
      sessionId: 'chat-1',
      input: 'Retry this turn',
      retryOfRequestId: 'req-1',
      mode: 'plan',
      mcpServerIds: ['docs'],
    })
  })

  it('ignores a second Retry now while the first is pending and clears sending after a failed Host reply', async () => {
    configureApiClient({ origin, token: 'api-token' })
    registerChatHost()
    let posts = 0
    let release: (() => void) | undefined
    const gate = new Promise<void>(resolve => {
      release = resolve
    })
    server.use(
      http.post(`${origin}/api/requests`, async () => {
        posts += 1
        await gate
        return new HttpResponse(null, { status: 500 })
      }),
    )
    const conversation = conversationWithFailedTurn()
    const first = conversation.retryNow('req-1')
    expect(conversation.sending.has('chat-1')).toBe(true)
    const second = conversation.retryNow('req-1')
    release?.()
    await Promise.all([expect(first).rejects.toThrow('HOST_REQUEST_FAILED'), second])
    expect(posts).toBe(1)
    expect(conversation.sending.size).toBe(0)
    expect(conversation.activeRequestId).toBeUndefined()
  })

  it('continues a paused request into a new active request and clears sending', async () => {
    configureApiClient({ origin, token: 'api-token' })
    registerChatHost()
    let path = ''
    server.use(
      http.post(`${origin}/api/requests/req-9/continue`, ({ request }) => {
        path = new URL(request.url).pathname
        return HttpResponse.json(snapshot({ requestId: 'req-10', status: 'active', text: '', sequence: 0 }), {
          status: 202,
        })
      }),
    )
    const conversation = conversationWithChat()
    await conversation.continuePausedRequest('req-9')
    expect(path).toBe('/api/requests/req-9/continue')
    expect(conversation.activeRequestId).toBe('req-10')
    expect(conversation.sending.size).toBe(0)
  })

  it('starts one compact request while pending, sets the active request and clears compacting on failure', async () => {
    configureApiClient({ origin, token: 'api-token' })
    registerChatHost()
    let posts = 0
    let release: (() => void) | undefined
    const gate = new Promise<void>(resolve => {
      release = resolve
    })
    server.use(
      http.post(`${origin}/api/sessions/chat-1/compact`, async () => {
        posts += 1
        await gate
        return HttpResponse.json({ compacted: true, requestId: 'req-11' })
      }),
    )
    const conversation = conversationWithChat()
    const first = conversation.compactConversation()
    expect(conversation.isCompacting()).toBe(true)
    const second = conversation.compactConversation()
    release?.()
    await Promise.all([first, second])
    expect(posts).toBe(1)
    expect(conversation.activeRequestId).toBe('req-11')
    expect(conversation.isCompacting()).toBe(false)

    const failing = conversationWithChat()
    server.use(http.post(`${origin}/api/sessions/chat-1/compact`, () => new HttpResponse(null, { status: 500 })))
    await expect(failing.compactConversation()).rejects.toThrow('HOST_REQUEST_FAILED')
    expect(failing.isCompacting()).toBe(false)
    expect(failing.activeRequestId).toBeUndefined()
  })

  it('uses the active usage, falls back to the newest stored usage, and calls the stream reconnect', () => {
    const conversation = conversationWithChat()
    conversation.requests = [
      {
        requestId: 'req-old',
        sessionId: 'chat-1',
        status: 'completed',
        selection: { provider: 'openai', model: 'gpt-5' },
        historyStart: 0,
        startedAt: '2026-12-30T12:00:00.000Z',
        lastSequence: 1,
        usage: { modelCalls: 1, inputTokens: 100, outputTokens: 20, contextWindow: 1000 },
      },
      {
        requestId: 'req-new',
        sessionId: 'chat-1',
        status: 'completed',
        selection: { provider: 'openai', model: 'gpt-5' },
        historyStart: 2,
        startedAt: '2026-12-30T12:01:00.000Z',
        lastSequence: 2,
        usage: { modelCalls: 2, inputTokens: 200, outputTokens: 40, contextWindow: 1000 },
      },
    ]
    expect(conversation.usage).toEqual({
      modelCalls: 2,
      inputTokens: 200,
      outputTokens: 40,
      contextWindow: 1000,
    })

    conversation.activeRequestId = 'req-old'
    conversation.recordUsage('req-old', { modelCalls: 3, inputTokens: 300, outputTokens: 60, contextWindow: 1000 })
    expect(conversation.usage).toEqual({
      modelCalls: 3,
      inputTokens: 300,
      outputTokens: 60,
      contextWindow: 1000,
    })

    let reconnects = 0
    conversation.setStreamReconnect('req-old', conversation.generation, () => {
      reconnects += 1
    })
    conversation.reconnectStream()
    expect(reconnects).toBe(1)
  })
})
