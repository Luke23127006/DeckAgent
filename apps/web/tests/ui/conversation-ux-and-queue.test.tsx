// What this file checks: GFM markdown and safe links, CSP-safe Shiki JS highlighting with >16-line collapse and
// Copy, message Copy actions with thinking fallback, queue submission while a run is active, QueuedSendStack edit,
// reorder, drag-drop, delete, Send now and the 10-item cap, intent-based stick-to-bottom with Jump to latest, and the
// >80-item virtualized conversation with ChatMessageRail jumps.
// Environment: Vitest with jsdom and Testing Library. MSW replaces only the Host HTTP boundary. The useStickToBottom
// and virtualization tests set the element scroll sizes and observers that jsdom does not calculate.
// How to run: corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/ui/conversation-ux-and-queue.test.tsx
// Expected result: all cases pass; the code block highlights through the JS regex engine with zero WASM assets.
// Fault tried: a stopped turn with only thinking text had no copy target, and streaming content moved a detached
// viewport back to the bottom. Both tests failed before the fixes.
import '@testing-library/jest-dom/vitest'
import type {
  AgentRequest,
  HistoryMessage,
  QueuedRequestView,
  RequestSnapshot,
  StoredRequest,
  WebSession,
} from '@deckagent/host-contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { chatsKeys } from '../../src/api/chats.ts'
import { configureApiClient } from '../../src/api/client.ts'
import { providersKeys } from '../../src/api/providers.ts'
import { requestsKeys } from '../../src/api/requests.ts'
import { ChatMessageRail } from '../../src/components/chat-message-rail.tsx'
import { ConversationMessages } from '../../src/components/conversation-messages.tsx'
import type { ConversationRecords } from '../../src/components/conversation-messages.tsx'
import { MessageContent } from '../../src/components/message-content.tsx'
import type { OutlineActions } from '../../src/components/outline-card.tsx'
import { QueuedSendStack } from '../../src/components/queued-send-stack.tsx'
import type { RequestRowActions } from '../../src/components/request-row.tsx'
import { ToastProvider } from '../../src/contexts/toast-context.tsx'
import { Conversation } from '../../src/hooks/use-conversation.ts'
import type { ConversationDeck } from '../../src/hooks/use-conversation.ts'
import { maxQueuedRequests, useRunQueue } from '../../src/hooks/use-run-queue.ts'
import { useStickToBottom } from '../../src/hooks/use-stick-to-bottom.ts'
import { codeBlockText, conversationUxText, queueText } from '../../src/text.ts'

const origin = 'http://127.0.0.1:4321'
const server = setupServer()

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  class ResizeObserverMock {
    private readonly callback: ResizeObserverCallback

    constructor(callback: ResizeObserverCallback) {
      this.callback = callback
    }

    observe(target: Element) {
      const rect = target.getBoundingClientRect()
      const entry = {
        target,
        contentRect: rect,
        borderBoxSize: [],
        contentBoxSize: [],
        devicePixelContentBoxSize: [],
      } as ResizeObserverEntry
      queueMicrotask(() => this.callback([entry], this as unknown as ResizeObserver))
    }

    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = ResizeObserverMock
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  vi.restoreAllMocks()
  vi.useRealTimers()
  Reflect.deleteProperty(window.navigator, 'clipboard')
})

afterAll(() => server.close())

function stubClipboard() {
  const writeText = vi.fn(async (_text: string) => {})
  Object.defineProperty(window.navigator, 'clipboard', { value: { writeText }, configurable: true })
  return writeText
}

const emptyDeck: ConversationDeck = {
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

const outlineActions: OutlineActions = {
  busy: false,
  confirm: async () => {},
  revise: () => {},
}

const requestActions: RequestRowActions = {
  retry: () => {},
  settings: () => {},
  draft: () => '',
  approve: async () => {},
}

function records(overrides: Partial<ConversationRecords> = {}): ConversationRecords {
  return {
    history: [],
    requests: [],
    activities: [],
    live: new Map(),
    thinkingText: new Map(),
    thinkingActive: new Map(),
    toolLoopWarnings: new Map(),
    disconnected: new Set(),
    summarized: new Set(),
    outlines: undefined,
    ...overrides,
  }
}

function queuedView(requestId: string, input: string, queueOrder: number): QueuedRequestView {
  return { requestId, sessionId: 'chat-1', input, queueOrder, createdAt: '2026-12-30T12:00:00.000Z' }
}

function snapshot(requestId = 'req-active', sessionId = 'chat-1', status: RequestSnapshot['status'] = 'active') {
  return { requestId, sessionId, status, text: '', sequence: 0 } satisfies RequestSnapshot
}

function chat(sessionId = 'chat-1', fields: Partial<WebSession> = {}): WebSession {
  return {
    sessionId,
    workspaceId: 'default',
    createdAt: '2026-11-27T00:00:00.000Z',
    updatedAt: '2026-11-27T00:00:00.000Z',
    messageCount: 1,
    readable: true,
    selectable: true,
    hasSlides: false,
    hasDraft: false,
    ...fields,
  }
}

const settings = {
  providers: [],
  providersVersion: 0,
  preferencesVersion: 0,
  persistentKeys: false,
  builtIns: [],
  runtime: { available: true },
}

const workspaceList = {
  workspaces: [{ id: 'default', name: 'Default', folder: null, isDefault: true, folderStatus: 'none' }],
  selectedId: 'default',
  version: 0,
}

describe('MessageContent GFM and CodeBlock', () => {
  it('renders GFM blocks, blocks javascript links, and collapses a 20-line code block with Copy', async () => {
    const user = userEvent.setup()
    const writeText = stubClipboard()
    const codeLines = Array.from(
      { length: 20 },
      (_, index) => `const line${String(index + 1).padStart(2, '0')} = ${index + 1}`,
    )
    const markdown = [
      '| Name | Value |',
      '| --- | --- |',
      '| Alpha | 1 |',
      '',
      '> quoted line',
      '',
      '*italic* and ~~strike~~ and **bold**',
      '',
      'https://autolink.example/path',
      '',
      '[safe](https://example.com/docs) and [bad](javascript:alert(1))',
      '',
      '```ts',
      ...codeLines,
      '```',
    ].join('\n')

    const view = render(
      <ToastProvider>
        <MessageContent text={markdown} />
      </ToastProvider>,
    )

    const table = view.container.querySelector('table')
    expect(table).not.toBeNull()
    expect(within(table as HTMLElement).getByText('Alpha')).toBeInTheDocument()
    expect(view.container.querySelector('blockquote')).toHaveTextContent('quoted line')
    expect(view.container.querySelector('em')).toHaveTextContent('italic')
    expect(view.container.querySelector('del')).toHaveTextContent('strike')
    expect(view.container.querySelector('strong')).toHaveTextContent('bold')

    const safe = screen.getByRole('link', { name: 'safe' })
    expect(safe).toHaveAttribute('href', 'https://example.com/docs')
    expect(safe).toHaveAttribute('target', '_blank')
    expect(safe).toHaveAttribute('rel', 'noreferrer noopener')
    expect(screen.getByRole('link', { name: 'https://autolink.example/path' })).toHaveAttribute(
      'href',
      'https://autolink.example/path',
    )

    expect(screen.queryByRole('link', { name: 'bad' })).not.toBeInTheDocument()
    expect(view.container.querySelector('a[href^="javascript"]')).toBeNull()
    expect(screen.getByText('bad').tagName).toBe('SPAN')

    const block = view.container.querySelector<HTMLElement>('[data-slot="code-block"]')
    expect(block).not.toBeNull()
    expect(block).toHaveAttribute('data-language', 'ts')
    expect(block).toHaveAttribute('data-collapsed', 'true')
    const text = () => block?.textContent ?? ''
    expect(text()).toContain('line01')
    expect(text()).toContain('line16')
    expect(text()).not.toContain('line17')

    await user.click(screen.getByRole('button', { name: 'Expand (20 lines)' }))
    expect(block).toHaveAttribute('data-collapsed', 'false')
    expect(text()).toContain('line17')
    expect(text()).toContain('line20')
    await user.click(screen.getByRole('button', { name: 'Collapse' }))
    expect(block).toHaveAttribute('data-collapsed', 'true')
    expect(text()).not.toContain('line17')

    await user.click(within(block as HTMLElement).getByRole('button', { name: codeBlockText.copy }))
    expect(writeText).toHaveBeenCalledWith(codeLines.join('\n'))
    expect(within(block as HTMLElement).getByRole('button', { name: codeBlockText.copied })).toBeInTheDocument()

    await waitFor(() => expect(block?.querySelector('pre')).toHaveAttribute('data-highlighted', 'true'), {
      timeout: 10_000,
    })
    expect(block?.querySelectorAll('pre span[style]').length ?? 0).toBeGreaterThan(0)
  })
})

describe('Message Copy actions', () => {
  it('copies user, assistant and stopped-turn thinking text', async () => {
    const user = userEvent.setup()
    const writeText = stubClipboard()
    const history: HistoryMessage[] = [
      { role: 'user', content: 'First user prompt' },
      { role: 'assistant', content: 'First assistant answer' },
      { role: 'user', content: 'Stopped prompt' },
    ]
    const stopped: StoredRequest = {
      requestId: 'req-stop',
      sessionId: 'chat-1',
      status: 'stopped',
      selection: { provider: 'openai', model: 'gpt-5' },
      historyStart: 2,
      startedAt: '2026-12-30T12:00:00.000Z',
      lastSequence: 1,
    }
    const live = new Map<string, RequestSnapshot>([['req-stop', snapshot('req-stop', 'chat-1', 'stopped')]])
    const thinkingText = new Map<string, string>([['req-stop', 'The hidden thinking text']])

    render(
      <ToastProvider>
        <ConversationMessages
          records={records({ history, requests: [stopped], live, thinkingText })}
          hidden={false}
          actions={requestActions}
          preview={() => {}}
          outlineActions={outlineActions}
        />
      </ToastProvider>,
    )

    const userArticle = screen.getAllByRole('article', { name: 'You' })[0]
    const assistantArticle = screen.getByRole('article', { name: 'DeckAgent' })
    expect(userArticle?.classList.contains('group')).toBe(true)
    const userCopy = within(userArticle as HTMLElement).getByRole('button', { name: 'Copy' })
    expect(userCopy.parentElement?.className).toContain('group-hover:opacity-100')
    expect(userCopy.parentElement?.className).toContain('narrow:opacity-100')
    await user.click(userCopy)
    expect(writeText).toHaveBeenLastCalledWith('First user prompt')

    await user.click(within(assistantArticle).getByRole('button', { name: 'Copy' }))
    expect(writeText).toHaveBeenLastCalledWith('First assistant answer')

    const fallback = document.querySelector<HTMLElement>('[data-slot="assistant-copy-fallback"]')
    expect(fallback).not.toBeNull()
    await user.click(within(fallback as HTMLElement).getByRole('button', { name: 'Copy' }))
    expect(writeText).toHaveBeenLastCalledWith('The hidden thinking text')
    expect(writeText).toHaveBeenCalledTimes(3)
  })
})

describe('Conversation scroll controls', () => {
  it('shows the top fade and Jump to latest while detached and reattaches on the button', async () => {
    const user = userEvent.setup()
    const history: HistoryMessage[] = [
      { role: 'user', content: 'First prompt' },
      { role: 'assistant', content: 'First answer' },
      { role: 'user', content: 'Second prompt' },
      { role: 'assistant', content: 'Second answer' },
    ]
    render(
      <ToastProvider>
        <ConversationMessages
          records={records({ history })}
          hidden={false}
          actions={requestActions}
          preview={() => {}}
          outlineActions={outlineActions}
        />
      </ToastProvider>,
    )
    const scroller = document.querySelector('.messages') as HTMLDivElement
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, get: () => 1000 })
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 200 })

    scroller.scrollTop = 100
    fireEvent.scroll(scroller)
    expect(document.querySelector('[data-slot="top-fade"]')).not.toBeNull()
    expect(screen.getByRole('button', { name: conversationUxText.jumpToLatest })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: conversationUxText.jumpToLatest }))
    expect(scroller.scrollTop).toBe(800)
    expect(screen.queryByRole('button', { name: conversationUxText.jumpToLatest })).not.toBeInTheDocument()

    scroller.scrollTop = 0
    fireEvent.scroll(scroller)
    expect(document.querySelector('[data-slot="top-fade"]')).toBeNull()
  })
})

describe('Queued sends and queue API', () => {
  it('queues a submit while the active request streams and disables enqueue at the 10-item cap', async () => {
    configureApiClient({ origin, token: 'queue-token' })
    const queuePosts: AgentRequest[] = []
    const queueItems: QueuedRequestView[] = []
    server.use(
      http.get(`${origin}/api/settings`, () => HttpResponse.json(settings)),
      http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList)),
      http.get(`${origin}/api/sessions`, () => HttpResponse.json([chat()])),
      http.get(`${origin}/api/sessions/chat-1/queue`, () =>
        HttpResponse.json({ sessionId: 'chat-1', items: queueItems }),
      ),
      http.post(`${origin}/api/sessions/chat-1/queue`, async ({ request }) => {
        const body = (await request.json()) as AgentRequest
        queuePosts.push(body)
        const item = queuedView('req-queued', body.input, queueItems.length + 1)
        queueItems.push(item)
        return HttpResponse.json(item, { status: 201 })
      }),
      http.post(`${origin}/api/requests`, () => {
        throw new Error('The active run must not receive a second POST /api/requests.')
      }),
    )
    const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    cache.setQueryData(providersKeys.settings, settings)
    cache.setQueryData(chatsKeys.list, [chat()])
    const conversation = new Conversation(cache, () => emptyDeck, { openSettings: () => {}, missingChat: () => {} })
    conversation.currentId = 'chat-1'
    conversation.activeRequestId = 'req-active'
    conversation.snapshot(snapshot())
    const textarea = document.createElement('textarea')
    textarea.value = 'Queued follow-up'
    conversation.attachInput(textarea)

    await conversation.submit('Queued follow-up')
    expect(queuePosts).toHaveLength(1)
    expect(queuePosts[0]).toMatchObject({ sessionId: 'chat-1', input: 'Queued follow-up' })
    expect(conversation.activeRequestId).toBe('req-active')
    expect(textarea.value).toBe('')

    cache.setQueryData(requestsKeys.queue('chat-1'), {
      sessionId: 'chat-1',
      items: Array.from({ length: maxQueuedRequests }, (_, index) =>
        queuedView(`req-${index}`, `Turn ${index}`, index + 1),
      ),
    })
    expect(conversation.submitDisabled()).toBe(true)
    await conversation.submit('Blocked by the cap')
    expect(queuePosts).toHaveLength(1)
  })

  it('edits, reorders by buttons and drag-drop, removes and sends a queued turn now', async () => {
    configureApiClient({ origin, token: 'queue-token' })
    const user = userEvent.setup()
    let items: QueuedRequestView[] = [queuedView('req-a', 'First queued', 1), queuedView('req-b', 'Second queued', 2)]
    const calls: { readonly method: string; readonly path: string; readonly body: unknown }[] = []
    const sendNow = vi.fn()
    server.use(
      http.get(`${origin}/api/sessions/chat-1/queue`, () =>
        HttpResponse.json({
          sessionId: 'chat-1',
          items: items.map((item, index) => ({ ...item, queueOrder: index + 1 })),
        }),
      ),
      http.patch(`${origin}/api/sessions/chat-1/queue/:requestId`, async ({ request, params }) => {
        const body = (await request.json()) as { readonly input: string }
        calls.push({ method: 'PATCH', path: `/api/sessions/chat-1/queue/${String(params.requestId)}`, body })
        items = items.map(item => (item.requestId === String(params.requestId) ? { ...item, input: body.input } : item))
        return HttpResponse.json(items.find(item => item.requestId === String(params.requestId)))
      }),
      http.put(`${origin}/api/sessions/chat-1/queue/order`, async ({ request }) => {
        const body = (await request.json()) as { readonly requestIds: readonly string[] }
        calls.push({ method: 'PUT', path: '/api/sessions/chat-1/queue/order', body })
        const byId = new Map(items.map(item => [item.requestId, item]))
        items = body.requestIds
          .map((id, index) => {
            const item = byId.get(id)
            return item ? { ...item, queueOrder: index + 1 } : undefined
          })
          .filter((item): item is QueuedRequestView => item !== undefined)
        return HttpResponse.json({ sessionId: 'chat-1', items })
      }),
      http.delete(`${origin}/api/sessions/chat-1/queue/:requestId`, ({ params }) => {
        calls.push({
          method: 'DELETE',
          path: `/api/sessions/chat-1/queue/${String(params.requestId)}`,
          body: undefined,
        })
        items = items.filter(item => item.requestId !== String(params.requestId))
        return HttpResponse.json({ deleted: true, requestId: String(params.requestId) })
      }),
      http.post(`${origin}/api/sessions/chat-1/queue/:requestId/send-now`, ({ params }) => {
        calls.push({
          method: 'POST',
          path: `/api/sessions/chat-1/queue/${String(params.requestId)}/send-now`,
          body: undefined,
        })
        items = items.filter(item => item.requestId !== String(params.requestId))
        return HttpResponse.json(snapshot('req-now', 'chat-1', 'active'), { status: 202 })
      }),
    )

    function QueueHarness() {
      const queue = useRunQueue('chat-1', { onSendNow: sendNow })
      return <QueuedSendStack queue={queue} />
    }

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <QueueHarness />
        </ToastProvider>
      </QueryClientProvider>,
    )

    const first = await screen.findByText('First queued')
    const firstItem = first.closest('li') as HTMLElement
    await user.click(within(firstItem).getByRole('button', { name: queueText.edit }))
    const editor = screen.getByLabelText(queueText.inputLabel)
    await user.clear(editor)
    await user.type(editor, 'Edited first')
    await user.click(screen.getByRole('button', { name: queueText.save }))
    await waitFor(() => expect(screen.getByText('Edited first')).toBeInTheDocument())
    expect(calls[0]).toMatchObject({ method: 'PATCH', body: { input: 'Edited first' } })

    const editedItem = screen.getByText('Edited first').closest('li') as HTMLElement
    await user.click(within(editedItem).getByRole('button', { name: queueText.moveDown }))
    await waitFor(() => expect(calls.some(call => call.method === 'PUT')).toBe(true))
    expect(calls.find(call => call.method === 'PUT')?.body).toEqual({ requestIds: ['req-b', 'req-a'] })
    await waitFor(() =>
      expect(screen.getAllByRole('listitem').map(item => item.getAttribute('data-request-id'))).toEqual([
        'req-b',
        'req-a',
      ]),
    )

    const second = screen.getByText('Second queued').closest('li') as HTMLElement
    await user.click(within(second).getByRole('button', { name: queueText.delete }))
    await waitFor(() => expect(screen.queryByText('Second queued')).not.toBeInTheDocument())
    expect(calls.find(call => call.method === 'DELETE')?.path).toBe('/api/sessions/chat-1/queue/req-b')

    const remaining = screen.getByText('Edited first').closest('li') as HTMLElement
    await user.click(within(remaining).getByRole('button', { name: queueText.sendNow }))
    await waitFor(() => expect(sendNow).toHaveBeenCalledWith(expect.objectContaining({ requestId: 'req-now' })))
    expect(calls.find(call => call.method === 'POST')?.path).toBe('/api/sessions/chat-1/queue/req-a/send-now')
  })

  it('reorders by HTML5 drag-and-drop and shows the full-queue message at 10 items', async () => {
    configureApiClient({ origin, token: 'queue-token' })
    const user = userEvent.setup()
    let items: QueuedRequestView[] = [queuedView('req-a', 'First queued', 1), queuedView('req-b', 'Second queued', 2)]
    let putBody: unknown
    server.use(
      http.get(`${origin}/api/sessions/chat-1/queue`, () => HttpResponse.json({ sessionId: 'chat-1', items })),
      http.put(`${origin}/api/sessions/chat-1/queue/order`, async ({ request }) => {
        putBody = await request.json()
        items = [items[1], items[0]].filter((item): item is QueuedRequestView => item !== undefined)
        return HttpResponse.json({ sessionId: 'chat-1', items })
      }),
    )
    function QueueHarness() {
      const queue = useRunQueue('chat-1')
      return <QueuedSendStack queue={queue} />
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const view = render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <QueueHarness />
        </ToastProvider>
      </QueryClientProvider>,
    )
    const first = (await screen.findByText('First queued')).closest('li') as HTMLElement
    const second = screen.getByText('Second queued').closest('li') as HTMLElement
    const dataTransfer = { setData: vi.fn(), getData: () => '' }
    fireEvent.dragStart(first, { dataTransfer })
    fireEvent.dragOver(second, { dataTransfer })
    fireEvent.drop(second, { dataTransfer })
    await waitFor(() => expect(putBody).toEqual({ requestIds: ['req-b', 'req-a'] }))

    items = Array.from({ length: maxQueuedRequests }, (_, index) =>
      queuedView(`req-${index}`, `Turn ${index}`, index + 1),
    )
    await user.click(document.body)
    client.invalidateQueries({ queryKey: requestsKeys.queue('chat-1') })
    await waitFor(() => expect(screen.getByRole('note')).toHaveTextContent(queueText.full))
    expect(view.container.querySelectorAll('li')).toHaveLength(maxQueuedRequests)
  })
})

function StickHarness(props: { readonly height: number }) {
  const stick = useStickToBottom()
  return (
    <div>
      <div ref={stick.scrollRef} data-testid="scroller" style={{ overflowY: 'auto' }}>
        <div style={{ height: props.height }} />
      </div>
      <p data-testid="at-bottom">{String(stick.isAtBottom)}</p>
      {!stick.isAtBottom && (
        <button type="button" onClick={stick.jumpToLatest}>
          {conversationUxText.jumpToLatest}
        </button>
      )}
    </div>
  )
}

describe('useStickToBottom', () => {
  it('keeps a detached viewport in place during growth and reattaches on Jump to latest', () => {
    let scrollHeight = 500
    const view = render(<StickHarness height={500} />)
    const scroller = screen.getByTestId('scroller')
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, get: () => scrollHeight })
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 200 })
    const maxScroll = () => Math.max(0, scrollHeight - 200)

    scrollHeight = 500
    view.rerender(<StickHarness height={500} />)
    expect(scroller.scrollTop).toBe(maxScroll())
    expect(screen.getByTestId('at-bottom')).toHaveTextContent('true')

    scroller.scrollTop = 0
    fireEvent.scroll(scroller)
    expect(screen.getByTestId('at-bottom')).toHaveTextContent('false')
    expect(screen.getByRole('button', { name: conversationUxText.jumpToLatest })).toBeInTheDocument()

    scrollHeight = 900
    view.rerender(<StickHarness height={900} />)
    expect(scroller.scrollTop).toBe(0)
    expect(screen.getByTestId('at-bottom')).toHaveTextContent('false')

    fireEvent.wheel(scroller, { deltaY: -40 })
    expect(screen.getByTestId('at-bottom')).toHaveTextContent('false')

    scroller.scrollTop = maxScroll() - 20
    fireEvent.scroll(scroller)
    expect(screen.getByTestId('at-bottom')).toHaveTextContent('true')

    scroller.scrollTop = 0
    fireEvent.scroll(scroller)
    expect(screen.getByTestId('at-bottom')).toHaveTextContent('false')

    fireEvent.click(screen.getByRole('button', { name: conversationUxText.jumpToLatest }))
    expect(scroller.scrollTop).toBe(maxScroll())
    expect(screen.getByTestId('at-bottom')).toHaveTextContent('true')
    expect(screen.queryByRole('button', { name: conversationUxText.jumpToLatest })).not.toBeInTheDocument()

    scrollHeight = 1000
    view.rerender(<StickHarness height={1000} />)
    expect(scroller.scrollTop).toBe(maxScroll())
  })
})

function rectOf(height: number): DOMRect {
  return {
    x: 0,
    y: 0,
    width: 600,
    height,
    top: 0,
    left: 0,
    right: 600,
    bottom: height,
    toJSON: () => ({}),
  }
}

describe('Virtualization and ChatMessageRail', () => {
  it('virtualizes 90 messages and jumps with a rail marker', async () => {
    const user = userEvent.setup()
    const history: HistoryMessage[] = Array.from({ length: 90 }, (_, index) =>
      index % 2 === 0
        ? { role: 'user', content: `Prompt ${index}` }
        : { role: 'assistant', content: `Answer ${index}` },
    )
    const rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.classList.contains('messages')) return rectOf(600)
      if (this.hasAttribute('data-index')) return rectOf(76)
      return rectOf(0)
    })
    const offsetSpy = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.hasAttribute('data-index') ? 76 : 0
    })
    const clientHeightSpy = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.classList.contains('messages') ? 600 : 0
    })
    const clientWidthSpy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.classList.contains('messages') ? 600 : 0
    })
    const scrollTo = vi.fn()
    const scrollToDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollTo')
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: scrollTo })

    try {
      render(
        <ToastProvider>
          <ConversationMessages
            records={records({ history })}
            hidden={false}
            actions={requestActions}
            preview={() => {}}
            outlineActions={outlineActions}
          />
        </ToastProvider>,
      )
      await waitFor(() => expect(document.querySelector('.messages')).toHaveAttribute('data-virtualized', 'true'))
      await waitFor(() => {
        const count = document.querySelectorAll('article.message').length
        expect(count).toBeGreaterThan(0)
        expect(count).toBeLessThan(90)
      })

      const markers = screen.getAllByRole('button', { name: /^Jump to message / })
      expect(markers).toHaveLength(45)
      await user.click(markers[10] as HTMLElement)
      await waitFor(() =>
        expect(scrollTo.mock.calls.length > 0 || document.querySelector('.messages')?.scrollTop !== 0).toBe(true),
      )
    } finally {
      rectSpy.mockRestore()
      offsetSpy.mockRestore()
      clientHeightSpy.mockRestore()
      clientWidthSpy.mockRestore()
      if (scrollToDescriptor) Object.defineProperty(HTMLElement.prototype, 'scrollTo', scrollToDescriptor)
      else Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo')
    }
  })

  it('scrolls to a non-virtualized prompt with scrollIntoView and reports marker labels', async () => {
    const user = userEvent.setup()
    const scrollIntoView = vi.fn()
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = scrollIntoView
    try {
      const history: HistoryMessage[] = [
        { role: 'user', content: 'First' },
        { role: 'assistant', content: 'Reply' },
        { role: 'user', content: 'Second' },
      ]
      render(
        <ConversationMessages
          records={records({ history })}
          hidden={false}
          actions={requestActions}
          preview={() => {}}
          outlineActions={outlineActions}
        />,
      )
      expect(document.querySelector('.messages')).toHaveAttribute('data-virtualized', 'false')
      await user.click(screen.getByRole('button', { name: conversationUxText.jumpToMessage(2) }))
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' })
      expect(screen.getAllByRole('button', { name: /^Jump to message / })).toHaveLength(2)
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it('renders ChatMessageRail standalone and forwards the item index', async () => {
    const user = userEvent.setup()
    const onJump = vi.fn()
    render(
      <ChatMessageRail
        targets={[
          { index: 3, label: conversationUxText.jumpToMessage(1) },
          { index: 7, label: conversationUxText.jumpToMessage(2) },
        ]}
        onJump={onJump}
      />,
    )
    await user.click(screen.getByRole('button', { name: conversationUxText.jumpToMessage(2) }))
    expect(onJump).toHaveBeenCalledWith(7)
  })
})
