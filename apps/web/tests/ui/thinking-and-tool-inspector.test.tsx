// What this file checks: the collapsible thinking stream, the category-aware tool inspector, the live elapsed timer
// of active request rows, smart auto-collapse when final prose starts, warning notices, and the live stream and merge
// state that feed them (Task 07 contracts).
// Environment: Vitest with jsdom and Testing Library. MSW replaces only the Host HTTP boundary of the stream test.
// Component tests use a fake clock; the stream test waits on conditions and uses no retry delay.
// How to run: corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/ui/thinking-and-tool-inspector.test.tsx
// Expected result: all tests pass. Expected labels come from the task test cases: "Thinking… · 4s", "Thought for 4s",
// "Thinking… · 3s", "File Read", "q3.md", "1.5s", "SOURCE_TOO_LARGE", "Working · 14s", "Done · 28s".
// Fault tried: a completed request row scheduled an interval, and ThinkingBlock collapsed after a manual open.
// Both tests failed before the fixes.
import '@testing-library/jest-dom/vitest'
import type { RequestEvent, RequestSnapshot, StoredActivity, StoredRequest } from '@deckagent/host-contracts'
import { QueryClient } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { configureApiClient } from '../../src/api/client.ts'
import { RequestRow } from '../../src/components/request-row.tsx'
import { ThinkingBlock } from '../../src/components/thinking-block.tsx'
import { ToolRow } from '../../src/components/tool-row.tsx'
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
})

afterAll(() => server.close())

function activity(fields: Partial<StoredActivity> = {}): StoredActivity {
  return {
    requestId: 'req-1',
    sequence: 1,
    id: 'tool-1',
    label: 'read_source',
    type: 'tool',
    status: 'completed',
    ...fields,
  }
}

function storedRequest(fields: Partial<StoredRequest> = {}): StoredRequest {
  return {
    requestId: 'req-1',
    sessionId: 'chat-1',
    status: 'active',
    selection: { provider: 'openai', model: 'gpt-5' },
    historyStart: 0,
    startedAt: '2026-12-30T12:00:00.000Z',
    lastSequence: 1,
    ...fields,
  }
}

function snapshot(fields: Partial<RequestSnapshot> = {}): RequestSnapshot {
  return {
    requestId: 'req-1',
    sessionId: 'chat-1',
    status: 'active',
    text: '',
    sequence: 1,
    ...fields,
  }
}

const actions = {
  retry: () => {},
  settings: () => {},
  draft: () => '',
  approve: async () => {},
}

function renderRequest(
  props: Partial<Parameters<typeof RequestRow>[0]> = {},
  state: Parameters<typeof RequestRow>[0]['state'] = 'active',
) {
  return render(
    <RequestRow
      id="req-1"
      number={1}
      state={state}
      live={snapshot({ status: state })}
      stored={storedRequest({
        status: state,
        ...(state === 'completed' ? { endedAt: '2026-12-30T12:00:28.000Z' } : {}),
      })}
      records={[]}
      disconnected={false}
      original={undefined}
      newest
      actions={actions}
      {...props}
    />,
  )
}

describe('ThinkingBlock', () => {
  it('shows the live label and text, then collapses to the finished label when streaming ends', () => {
    const view = render(<ThinkingBlock text="Analyzing outline..." streaming elapsedMs={4200} />)
    const toggle = screen.getByRole('button', { name: 'Thinking… · 4s' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Analyzing outline...')).toBeInTheDocument()

    view.rerender(<ThinkingBlock text="Analyzing outline..." streaming={false} elapsedMs={4200} />)
    expect(screen.getByRole('button', { name: 'Thought for 4s' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Analyzing outline...')).not.toBeInTheDocument()
  })

  it('keeps the user choice when the user toggles it open before streaming ends', async () => {
    const user = userEvent.setup()
    const view = render(<ThinkingBlock text="Analyzing outline..." streaming elapsedMs={4200} />)
    const toggle = screen.getByRole('button', { name: 'Thinking… · 4s' })
    await user.click(toggle)
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    view.rerender(<ThinkingBlock text="Analyzing outline..." streaming={false} elapsedMs={4200} />)
    const finished = screen.getByRole('button', { name: 'Thought for 4s' })
    expect(finished).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Analyzing outline...')).toBeInTheDocument()
  })

  it('shows the live label and a fallback readout without a scroll box when no text has arrived', () => {
    const container = render(<ThinkingBlock text="" streaming elapsedMs={3000} />).container
    expect(screen.getByRole('button', { name: 'Thinking… · 3s' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Still thinking · 3s')).toBeInTheDocument()
    expect(container.querySelector('.max-h-24')).toBeNull()
  })

  it('throttles streaming text updates to 100ms and follows the bottom when the user is at the bottom', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-30T12:00:00.000Z'))
    const view = render(<ThinkingBlock text="First" streaming elapsedMs={1000} />)
    const scroll = view.container.querySelector('.max-h-24') as HTMLDivElement
    Object.defineProperty(scroll, 'scrollHeight', { value: 300, configurable: true })
    scroll.scrollTop = 0
    view.rerender(<ThinkingBlock text="Second" streaming elapsedMs={1100} />)
    view.rerender(<ThinkingBlock text="Third" streaming elapsedMs={1200} />)
    expect(screen.getByText('First')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(99)
    })
    expect(screen.queryByText('Third')).not.toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(screen.getByText('Third')).toBeInTheDocument()
    expect(scroll.scrollTop).toBe(300)
  })
})

describe('ToolRow', () => {
  it('shows the File Read category, summary chip, completed duration and expands input and output', async () => {
    const user = userEvent.setup()
    render(
      <ToolRow
        activity={activity({
          summary: 'q3.md',
          inputPreview: '{"path":"q3.md"}',
          outputPreview: '# Quarter 3',
          startedAt: '2026-12-30T12:00:00.000Z',
          endedAt: '2026-12-30T12:00:01.500Z',
        })}
        nowMs={Date.parse('2026-12-30T12:00:10.000Z')}
      />,
    )
    expect(screen.getByText('File Read')).toBeInTheDocument()
    expect(screen.getByText('q3.md')).toBeInTheDocument()
    expect(screen.getByText('1.5s')).toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: /File Read/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Input')).toBeInTheDocument()
    expect(screen.getByText('{"path":"q3.md"}')).toBeInTheDocument()
    expect(screen.getByText('Output')).toBeInTheDocument()
    expect(screen.getByText('# Quarter 3')).toBeInTheDocument()
    for (const pre of document.querySelectorAll('pre')) {
      expect(pre.className).toContain('whitespace-pre-wrap')
      expect(pre.className).toContain('break-words')
    }
  })

  it('auto-expands a failed tool on initial render and respects a manual collapse afterwards', async () => {
    const user = userEvent.setup()
    const failed = activity({ label: 'read_source', status: 'failed', errorDetail: 'SOURCE_TOO_LARGE' })
    const view = render(<ToolRow activity={failed} nowMs={0} />)
    const toggle = screen.getByRole('button', { name: /File Read/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Error')).toBeInTheDocument()
    expect(screen.getByText('SOURCE_TOO_LARGE')).toBeInTheDocument()

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    view.rerender(<ToolRow activity={{ ...failed }} nowMs={1000} />)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('uses the running clock, formats durations and categories for web, deck, model and fallback tools', () => {
    const start = '2026-12-30T12:00:00.000Z'
    const view = render(
      <ToolRow activity={activity({ status: 'running', startedAt: start })} nowMs={Date.parse(start) + 450} />,
    )
    expect(screen.getByText('450ms')).toBeInTheDocument()
    view.rerender(
      <ToolRow
        activity={activity({ label: 'research_public', status: 'running', startedAt: start, summary: 'outline' })}
        nowMs={Date.parse(start) + 72_000}
      />,
    )
    expect(screen.getByText('Web Search')).toBeInTheDocument()
    expect(screen.getByText('1m 12s')).toBeInTheDocument()
    view.rerender(<ToolRow activity={activity({ label: 'stage_outline', startedAt: start })} nowMs={0} />)
    expect(screen.getByText('Deck')).toBeInTheDocument()
    view.rerender(
      <ToolRow
        activity={activity({ label: 'Model response', type: 'model', startedAt: start, endedAt: start })}
        nowMs={0}
      />,
    )
    expect(screen.getByText('Model')).toBeInTheDocument()
    view.rerender(<ToolRow activity={activity({ label: 'mystery_operation', startedAt: start })} nowMs={0} />)
    expect(screen.getByText('Tool')).toBeInTheDocument()
  })
})

describe('RequestRow live timer and auto-collapse', () => {
  it('updates the elapsed header every second only while active, then clears the interval on settle', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date('2026-12-30T12:00:14.000Z'))
    const intervalSpy = vi.spyOn(globalThis, 'setInterval')
    const clearSpy = vi.spyOn(globalThis, 'clearInterval')
    const view = renderRequest({ hasFinalText: false })
    expect(screen.getByText('Working · 14s')).toBeInTheDocument()
    expect(intervalSpy).toHaveBeenCalledTimes(1)
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByText('Working · 15s')).toBeInTheDocument()

    view.rerender(
      <RequestRow
        id="req-1"
        number={1}
        state="completed"
        live={snapshot({ status: 'completed', text: 'Final answer' })}
        stored={storedRequest({ status: 'completed', endedAt: '2026-12-30T12:00:28.000Z' })}
        records={[]}
        disconnected={false}
        original={undefined}
        newest
        actions={actions}
        hasFinalText
      />,
    )
    expect(screen.getByText('Done · 28s')).toBeInTheDocument()
    expect(clearSpy).toHaveBeenCalled()
  })

  it('does not schedule an interval for historical completed rows', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    const intervalSpy = vi.spyOn(globalThis, 'setInterval')
    renderRequest({}, 'completed')
    expect(intervalSpy).not.toHaveBeenCalled()
    expect(screen.getByText('Done · 28s')).toBeInTheDocument()
  })

  it('auto-collapses when final prose starts unless the user toggled it, and shows the tool loop warning strip', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date('2026-12-30T12:00:10.000Z'))
    const view = renderRequest({ hasFinalText: false })
    const details = view.container.querySelector('details') as HTMLDetailsElement
    expect(details.open).toBe(true)

    view.rerender(
      <RequestRow
        id="req-1"
        number={1}
        state="active"
        live={snapshot({ status: 'active', text: 'The final answer begins' })}
        stored={storedRequest()}
        records={[]}
        disconnected={false}
        original={undefined}
        newest
        actions={actions}
        hasFinalText
      />,
    )
    expect(details.open).toBe(false)

    const summary = view.container.querySelector('summary') as HTMLElement
    fireEvent.click(summary)
    expect(details.open).toBe(true)
    view.rerender(
      <RequestRow
        id="req-1"
        number={1}
        state="active"
        live={snapshot({ status: 'active', text: 'The final answer continues' })}
        stored={storedRequest()}
        records={[]}
        disconnected={false}
        original={undefined}
        newest
        actions={actions}
        hasFinalText
        toolLoopWarning={{ tool: 'read_source', count: 4 }}
      />,
    )
    expect(details.open).toBe(true)
    const warning = view.container.querySelector('[data-notice="TOOL_LOOP_WARNING"]')
    expect(warning).not.toBeNull()
    expect(warning).toHaveTextContent('read_source')
    expect(warning).toHaveTextContent('4')
  })

  it('renders the thinking block and tool rows inside the execution disclosure', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date('2026-12-30T12:00:04.000Z'))
    renderRequest({
      thinkingText: 'Analyzing outline...',
      thinkingActive: true,
      records: [
        activity({
          summary: 'q3.md',
          inputPreview: '{"path":"q3.md"}',
          outputPreview: '# Quarter 3',
          startedAt: '2026-12-30T12:00:00.000Z',
          endedAt: '2026-12-30T12:00:01.500Z',
        }),
      ],
    })
    expect(screen.getByRole('button', { name: 'Thinking… · 4s' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Analyzing outline...')).toBeInTheDocument()
    expect(screen.getByText('File Read')).toBeInTheDocument()
    expect(screen.getByText('1.5s')).toBeInTheDocument()
  })
})

describe('stream and conversation wiring', () => {
  it('passes thinking, enriched activity and tool loop warning events through useRequestStream', async () => {
    configureApiClient({ origin, token: 'stream-token' })
    const encoder = new TextEncoder()
    const events: RequestEvent[] = [
      {
        requestId: 'req-1',
        sequence: 1,
        timestamp: '2026-12-30T12:00:00.000Z',
        kind: 'thinking',
        part: 'think-1',
        text: 'First thought',
      },
      {
        requestId: 'req-1',
        sequence: 2,
        timestamp: '2026-12-30T12:00:01.000Z',
        kind: 'thinking',
        part: 'think-2',
        text: 'Second thought',
      },
      {
        requestId: 'req-1',
        sequence: 3,
        timestamp: '2026-12-30T12:00:02.000Z',
        kind: 'activity',
        id: 'tool-1',
        label: 'read_source',
        type: 'tool',
        status: 'running',
        startedAt: '2026-12-30T12:00:02.000Z',
        summary: 'q3.md',
        inputPreview: '{"path":"q3.md"}',
      },
      {
        requestId: 'req-1',
        sequence: 4,
        timestamp: '2026-12-30T12:00:03.000Z',
        kind: 'activity',
        id: 'tool-1',
        label: 'read_source',
        type: 'tool',
        status: 'completed',
        startedAt: '2026-12-30T12:00:02.000Z',
        endedAt: '2026-12-30T12:00:03.000Z',
        summary: 'q3.md',
        inputPreview: '{"path":"q3.md"}',
        outputPreview: '# Quarter 3',
      },
      {
        requestId: 'req-1',
        sequence: 5,
        timestamp: '2026-12-30T12:00:04.000Z',
        kind: 'notice',
        code: 'TOOL_LOOP_WARNING',
        detail: { tool: 'read_source', count: 4 },
      },
      {
        requestId: 'req-1',
        sequence: 6,
        timestamp: '2026-12-30T12:00:05.000Z',
        kind: 'text',
        part: 'answer',
        text: 'Final answer',
      },
      {
        requestId: 'req-1',
        sequence: 7,
        timestamp: '2026-12-30T12:00:06.000Z',
        kind: 'status',
        status: 'completed',
      },
    ]
    server.use(
      http.get(`${origin}/api/requests/req-1/events`, () => {
        const stream = new ReadableStream({
          start(controller) {
            for (const event of events)
              controller.enqueue(encoder.encode(`event: request\ndata: ${JSON.stringify(event)}\n\n`))
            controller.close()
          },
        })
        return new HttpResponse(stream, { headers: { 'content-type': 'text/event-stream' } })
      }),
    )
    const snapshots: {
      readonly text: string
      readonly thinkingText: string
      readonly thinkingActive: boolean
      readonly toolLoopWarning: { readonly tool: string; readonly count: number } | undefined
    }[] = []
    const activities: StoredActivity[] = []
    let ended = false

    function Harness() {
      useRequestStream(
        { requestId: 'req-1', sessionId: 'chat-1', generation: 1 },
        {
          snapshot: (_target, value, progress) => {
            snapshots.push({
              text: value.text,
              thinkingText: progress.thinkingText,
              thinkingActive: progress.thinkingActive,
              toolLoopWarning: progress.toolLoopWarning,
            })
          },
          activity: (_target, value) => activities.push(value),
          summarized: () => {},
          connectionLost: () => {},
          ended: () => {
            ended = true
          },
        },
      )
      return null
    }

    render(<Harness />)
    await waitFor(() => expect(ended).toBe(true), { timeout: 5000 })
    expect(snapshots.some(item => item.thinkingActive && item.thinkingText === 'First thought')).toBe(true)
    expect(snapshots.some(item => item.thinkingText === 'First thought\n\nSecond thought')).toBe(true)
    expect(snapshots.some(item => item.toolLoopWarning?.tool === 'read_source')).toBe(true)
    const last = snapshots.at(-1)
    expect(last).toMatchObject({
      text: 'Final answer',
      thinkingText: 'First thought\n\nSecond thought',
      thinkingActive: false,
      toolLoopWarning: { tool: 'read_source', count: 4 },
    })
    expect(activities[0]).toMatchObject({
      status: 'running',
      summary: 'q3.md',
      inputPreview: '{"path":"q3.md"}',
      startedAt: '2026-12-30T12:00:02.000Z',
    })
    expect(activities[1]).toMatchObject({
      status: 'completed',
      outputPreview: '# Quarter 3',
      endedAt: '2026-12-30T12:00:03.000Z',
    })
  })

  it('merges enriched activity fields and tracks thinking and warning state in Conversation', () => {
    const deck: ConversationDeck = {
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
    const conversation = new Conversation(new QueryClient(), () => deck, {
      openSettings: () => {},
      missingChat: () => {},
    })
    conversation.snapshot(snapshot(), {
      thinkingText: 'First thought\n\nSecond thought',
      thinkingActive: true,
      toolLoopWarning: { tool: 'read_source', count: 4 },
    })
    expect(conversation.thinkingText.get('req-1')).toBe('First thought\n\nSecond thought')
    expect(conversation.thinkingActive.get('req-1')).toBe(true)
    expect(conversation.toolLoopWarnings.get('req-1')).toEqual({ tool: 'read_source', count: 4 })

    conversation.activity(
      activity({
        status: 'running',
        startedAt: '2026-12-30T12:00:02.000Z',
        summary: 'q3.md',
        inputPreview: '{"path":"q3.md"}',
      }),
    )
    conversation.activity({
      ...activity({
        status: 'completed',
        endedAt: '2026-12-30T12:00:03.000Z',
        outputPreview: '# Quarter 3',
      }),
      sequence: 2,
    })
    conversation.setRecords(
      [],
      [
        activity({
          status: 'running',
          startedAt: '2026-12-30T12:00:02.000Z',
          summary: 'q3.md',
          inputPreview: '{"path":"q3.md"}',
          sequence: 9,
        }),
      ],
    )
    expect(conversation.activities).toHaveLength(1)
    expect(conversation.activities[0]).toMatchObject({
      id: 'tool-1',
      status: 'completed',
      startedAt: '2026-12-30T12:00:02.000Z',
      endedAt: '2026-12-30T12:00:03.000Z',
      summary: 'q3.md',
      inputPreview: '{"path":"q3.md"}',
      outputPreview: '# Quarter 3',
      sequence: 1,
    })

    conversation.snapshot(snapshot({ status: 'completed', text: 'Final answer' }))
    expect(conversation.thinkingText.get('req-1')).toBe('First thought\n\nSecond thought')
    expect(conversation.thinkingActive.get('req-1')).toBe(false)
  })
})
