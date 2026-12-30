// Checks the Wave 1 Web foundation fixes at the user-facing boundary: `/` and workspace clicks do not create a chat
// until a real action, the first action creates one chat with the chosen model and clears the composer, marked regions
// travel as structured data on the draft and the request, saved user messages show their region chips, an active chat
// shows a visible running indicator beside its screen-reader text, and index.html declares English.
// Environment: Vitest with jsdom and Testing Library. MSW replaces the Host HTTP boundary; no real Host, no fake clock.
// How to run: corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/ui/wave1-foundation-fixes.test.tsx
// Expected result: all tests pass. Expected values come from the Wave 1 Task 09 behavior and the Host HTTP contract.
import '@testing-library/jest-dom/vitest'
import { File as NodeFile } from 'node:buffer'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type {
  ChatDraft,
  HistoryMessage,
  MarkedSlideRegion,
  ModelSelection,
  WebSession,
  WebSettings,
  WorkspaceList,
} from '@deckagent/host-contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { MemoryRouter, useLocation } from 'react-router'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { ApiClientError, configureApiClient } from '../../src/api/client.ts'
import { chatsKeys } from '../../src/api/chats.ts'
import { providersKeys } from '../../src/api/providers.ts'
import { workspacesKeys } from '../../src/api/workspaces.ts'
import { ChatButton } from '../../src/components/chat-list.tsx'
import { ConversationMessages } from '../../src/components/conversation-messages.tsx'
import type { RequestRowActions } from '../../src/components/request-row.tsx'
import type { OutlineActions } from '../../src/components/outline-card.tsx'
import { Conversation } from '../../src/hooks/use-conversation.ts'
import type { ConversationDeck } from '../../src/hooks/use-conversation.ts'
import { AppRoutes } from '../../src/routes.tsx'

const origin = 'http://localhost:4321'

const providerSettings = {
  id: 'openai',
  displayName: 'OpenAI',
  protocol: 'responses' as const,
  baseUrl: 'https://api.openai.com/v1',
  models: ['o3'],
  modelDescriptors: [
    {
      id: 'o3',
      capabilities: {
        contextWindow: 200_000,
        supportsVision: false,
        supportsReasoning: true,
        reasoningOptions: ['default', 'low', 'medium', 'high'],
      },
    },
  ],
  hasKey: true,
  keyAvailable: true,
  builtIn: false,
}

const settings: WebSettings = {
  providers: [providerSettings],
  providersVersion: 1,
  preferencesVersion: 1,
  persistentKeys: true,
  builtIns: [],
  runtime: { available: true },
}

const defaultWorkspace = {
  id: 'default',
  name: 'Default',
  folder: null,
  isDefault: true,
  folderStatus: 'none' as const,
}

const projectWorkspace = {
  id: 'w1',
  name: 'Project',
  folder: 'C:\\du-an',
  isDefault: false,
  folderStatus: 'available' as const,
}

function workspaceList(selectedId = 'default'): WorkspaceList {
  return { selectedId, version: 1, workspaces: [defaultWorkspace, projectWorkspace] }
}

function chat(sessionId: string, fields: Partial<WebSession> = {}): WebSession {
  return {
    sessionId,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    messageCount: 1,
    selectable: true,
    workspaceId: 'default',
    readable: true,
    title: sessionId,
    hasSlides: false,
    hasDraft: false,
    ...fields,
  }
}

function snapshot(requestId: string, sessionId: string, status: 'active' | 'completed' = 'completed') {
  return { requestId, sessionId, status, text: '', sequence: status === 'completed' ? 1 : 0 }
}

function CurrentPath() {
  return <p data-testid="current-path">{useLocation().pathname}</p>
}

const server = setupServer(
  http.get(`${origin}/api/settings`, () => HttpResponse.json(settings)),
  http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList())),
  http.get(`${origin}/api/sessions`, () => HttpResponse.json([])),
  http.get(`${origin}/api/preferences`, () => HttpResponse.json({ theme: 'system', background: 'none', version: 0 })),
  http.get(`${origin}/api/changes`, () => new HttpResponse(null, { status: 401 })),
  http.get(`${origin}/api/sessions/:id/changes`, () => new HttpResponse(null, { status: 401 })),
  http.get(`${origin}/api/requests/:id/events`, () =>
    HttpResponse.json({ error: { code: 'AUTH_REQUIRED' } }, { status: 401 }),
  ),
)

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    if (!this.open) return
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  })
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

beforeEach(() => {
  sessionStorage.clear()
  configureApiClient({ origin, token: 'wave1-token' })
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  sessionStorage.clear()
  localStorage.clear()
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

afterAll(() => server.close())

/** Host HTTP handlers for a chat that can be opened and read, with a small mutable draft and history. */
function chatRoutes(options: {
  readonly sessionId: string
  readonly workspaceId?: string
  readonly draftText?: string
  readonly draftMarkedRegions?: readonly MarkedSlideRegion[]
  readonly history?: readonly HistoryMessage[]
}) {
  const { sessionId } = options
  const state = {
    revision: 0,
    text: options.draftText ?? '',
    markedRegions: options.draftMarkedRegions ?? [],
    history: options.history ?? [],
    requests: [] as unknown[],
  }
  const draft = (): ChatDraft => ({
    sessionId,
    text: state.text,
    revision: state.revision,
    attachmentIds: [],
    attachments: [],
    ...(state.markedRegions.length ? { markedRegions: state.markedRegions } : {}),
  })
  server.use(
    http.get(`${origin}/api/sessions/${sessionId}/history`, () => HttpResponse.json(state.history)),
    http.get(`${origin}/api/sessions/${sessionId}/activities`, () => HttpResponse.json([])),
    http.get(`${origin}/api/sessions/${sessionId}/requests`, () => HttpResponse.json(state.requests)),
    http.get(`${origin}/api/sessions/${sessionId}/draft`, () => HttpResponse.json(draft())),
    http.get(`${origin}/api/sessions/${sessionId}/outline`, () =>
      HttpResponse.json({ sessionId, active: false, version: 0, currentId: null, confirmedId: null, proposals: [] }),
    ),
    http.get(`${origin}/api/sessions/${sessionId}/brief`, () =>
      HttpResponse.json({ sessionId, brief: null, version: 0 }),
    ),
    http.get(`${origin}/api/sessions/${sessionId}/interview`, () =>
      HttpResponse.json({
        brief: { sessionId, version: 0, current: null, locked: false, sourceStates: [] },
        state: { questions: [], blockers: [], readyForOutline: false, skipAllowed: true, notice: '' },
      }),
    ),
    http.get(`${origin}/api/sessions/${sessionId}/deck`, () =>
      HttpResponse.json({ sessionId, revision: 0, slides: [] }),
    ),
    http.put(`${origin}/api/sessions/${sessionId}/draft`, async ({ request }) => {
      const body = (await request.json()) as {
        readonly text: string
        readonly expectedRevision: number
        readonly markedRegions?: readonly MarkedSlideRegion[]
      }
      if (body.expectedRevision !== state.revision)
        return HttpResponse.json({ error: { code: 'DRAFT_CONFLICT' } }, { status: 409 })
      state.revision += 1
      state.text = body.text
      state.markedRegions = body.markedRegions ?? []
      return HttpResponse.json(draft())
    }),
  )
  return state
}

it('creates no chat when HomePage mounts or workspaces are clicked without sending', async () => {
  let selectedId = 'default'
  let sessionPosts = 0
  server.use(
    http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList(selectedId))),
    http.put(`${origin}/api/workspaces/selected`, async ({ request }) => {
      const body = (await request.json()) as { readonly id: string }
      selectedId = body.id
      return HttpResponse.json(workspaceList(selectedId))
    }),
    http.post(`${origin}/api/sessions`, () => {
      sessionPosts += 1
      return HttpResponse.json(chat('unexpected-chat'))
    }),
  )
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  const project = await screen.findByRole('button', { name: 'Project' })
  await user.click(project)
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Project' })).toHaveAttribute('aria-current', 'location'),
  )
  await user.click(screen.getByRole('button', { name: 'Default - default' }))
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Default - default' })).toHaveAttribute('aria-current', 'location'),
  )
  await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Default' })).toBeInTheDocument())
  expect(sessionPosts).toBe(0)
})

it('blocks Send and creates no chat when no provider is configured on the unsent page', async () => {
  let sessionPosts = 0
  server.use(
    http.get(`${origin}/api/settings`, () => HttpResponse.json({ ...settings, providers: [] })),
    http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList())),
    http.get(`${origin}/api/sessions`, () => HttpResponse.json([])),
    http.post(`${origin}/api/sessions`, () => {
      sessionPosts += 1
      return HttpResponse.json(chat('unexpected-chat'))
    }),
  )
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByRole('heading', { level: 1, name: 'Default' })
  const textarea = screen.getByLabelText('Request text')
  await user.type(textarea, 'Build Q4 deck')
  expect(screen.getByRole('button', { name: 'Send request' })).toBeDisabled()
  expect(sessionPosts).toBe(0)
})

it('blocks Send and creates no chat when a provider exists but no model is selected on the unsent page', async () => {
  let sessionPosts = 0
  server.use(
    http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList())),
    http.get(`${origin}/api/sessions`, () => HttpResponse.json([])),
    http.post(`${origin}/api/sessions`, () => {
      sessionPosts += 1
      return HttpResponse.json(chat('unexpected-chat'))
    }),
  )
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByRole('heading', { level: 1, name: 'Default' })
  await user.type(screen.getByLabelText('Request text'), 'Build Q4 deck')
  expect(screen.getByRole('button', { name: 'Send request' })).toBeDisabled()
  expect(sessionPosts).toBe(0)
})

it('creates one chat with the chosen model and reasoning effort on the first send, navigates to it, and clears the composer', async () => {
  const events: string[] = []
  const createdChats: WebSession[] = []
  let sessionBody: unknown
  let requestBody: unknown
  server.use(
    http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList())),
    http.get(`${origin}/api/sessions`, () => HttpResponse.json(createdChats)),
    http.post(`${origin}/api/sessions`, async ({ request }) => {
      events.push('session')
      sessionBody = await request.json()
      const body = sessionBody as { readonly selection?: ModelSelection }
      const created = chat('new-chat-id', { title: 'New chat', messageCount: 0, selection: body.selection })
      createdChats.push(created)
      return HttpResponse.json(created, { status: 201 })
    }),
    http.post(`${origin}/api/requests`, async ({ request }) => {
      events.push('request')
      requestBody = await request.json()
      return HttpResponse.json(snapshot('req-1', 'new-chat-id'), { status: 202 })
    }),
  )
  chatRoutes({ sessionId: 'new-chat-id' })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
        <CurrentPath />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByRole('heading', { level: 1, name: 'Default' })
  await user.click(screen.getByRole('button', { name: 'Select model' }))
  await user.click(await screen.findByRole('button', { name: /^o3/ }))
  await user.selectOptions(screen.getByRole('combobox', { name: 'Reasoning effort' }), 'high')
  await user.type(screen.getByLabelText('Request text'), 'Build Q4 deck')
  await user.click(screen.getByRole('button', { name: 'Send request' }))

  await waitFor(() => expect(screen.getByTestId('current-path')).toHaveTextContent('/chats/new-chat-id'), {
    timeout: 5000,
  })
  expect(events).toEqual(['session', 'request'])
  expect(createdChats).toHaveLength(1)
  expect(sessionBody).toEqual({ selection: { provider: 'openai', model: 'o3', reasoningEffort: 'high' } })
  expect(requestBody).toMatchObject({ sessionId: 'new-chat-id', input: 'Build Q4 deck' })
  expect(screen.getByLabelText('Request text')).toHaveValue('')
})

it('sends marked regions as structured data on the draft and the request, clears the composer and chips on admission, and renders saved region chips', async () => {
  const region: MarkedSlideRegion = { slideId: 's1', nodeId: 'n1', label: 'Headline' }
  const state = chatRoutes({ sessionId: 'chat-1' })
  let savedDraftBody: unknown
  let requestBody: unknown
  server.use(
    http.post(`${origin}/api/requests`, async ({ request }) => {
      requestBody = await request.json()
      state.history = [{ role: 'user', content: 'Shorten title', markedRegions: [region] }]
      return HttpResponse.json(snapshot('req-1', 'chat-1'), { status: 202 })
    }),
  )
  server.use(
    http.put(`${origin}/api/sessions/chat-1/draft`, async ({ request }) => {
      savedDraftBody = await request.json()
      const body = savedDraftBody as {
        readonly text: string
        readonly expectedRevision: number
        readonly markedRegions?: readonly MarkedSlideRegion[]
      }
      if (body.expectedRevision !== state.revision)
        return HttpResponse.json({ error: { code: 'DRAFT_CONFLICT' } }, { status: 409 })
      state.revision += 1
      state.text = body.text
      state.markedRegions = body.markedRegions ?? []
      return HttpResponse.json({
        sessionId: 'chat-1',
        text: state.text,
        revision: state.revision,
        attachmentIds: [],
        attachments: [],
        ...(state.markedRegions.length ? { markedRegions: state.markedRegions } : {}),
      })
    }),
  )

  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cache.setQueryData(providersKeys.settings, settings)
  cache.setQueryData(chatsKeys.list, [chat('chat-1')])
  cache.setQueryData(workspacesKeys.all, workspaceList())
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
  const conversation = new Conversation(cache, () => deck, { openSettings: () => {}, missingChat: () => {} })
  await conversation.open(chat('chat-1'))

  const textarea = document.createElement('textarea')
  conversation.attachInput(textarea)
  textarea.value = 'Shorten title'
  conversation.saveDraft()
  conversation.toggleMarkedRegion(region)
  expect(conversation.markedRegions()).toEqual([region])
  await conversation.submit(conversation.text)

  expect(savedDraftBody).toMatchObject({
    text: 'Shorten title',
    expectedRevision: 0,
    markedRegions: [region],
  })
  expect(requestBody).toMatchObject({
    sessionId: 'chat-1',
    input: 'Shorten title',
    markedRegions: [region],
    draftRevision: 1,
  })
  expect((requestBody as { input: string }).input.startsWith('[')).toBe(false)
  expect(conversation.text).toBe('')
  expect(conversation.markedRegions()).toEqual([])
  expect(conversation.status).toBeUndefined()

  const outlineActions: OutlineActions = {
    busy: false,
    confirm: async () => {},
    revise: () => {},
  }
  const actions: RequestRowActions = {
    retry: () => {},
    settings: () => {},
    draft: () => '',
    approve: async () => {},
  }
  render(
    <ConversationMessages
      records={conversation}
      hidden={false}
      actions={actions}
      preview={() => {}}
      outlineActions={outlineActions}
    />,
  )
  const chips = screen.getByLabelText('Marked regions for Agent')
  expect(within(chips).getByText('Headline')).toBeVisible()
})

it('shows a visible active-run indicator beside the screen-reader text only for an active chat', () => {
  const active = chat('active', { activeRequestId: 'req-1' })
  const idle = chat('idle')
  const view = render(<ChatButton chat={active} current={false} disabled={false} layout="row" onOpen={() => {}} />)
  const indicator = screen.getByTestId('chat-active-indicator')
  expect(indicator).toBeVisible()
  expect(indicator.closest('.sr-only')).toBeNull()
  expect(indicator).toHaveAttribute('aria-hidden', 'true')
  expect(document.querySelector('small.sr-only')).toHaveTextContent('Working…')
  view.rerender(<ChatButton chat={idle} current={false} disabled={false} layout="row" onOpen={() => {}} />)
  expect(screen.queryByTestId('chat-active-indicator')).toBeNull()
})

it('declares English as the document language in index.html', () => {
  const path = resolve(process.cwd(), 'index.html')
  const html = readFileSync(existsSync(path) ? path : resolve(process.cwd(), 'apps/web/index.html'), 'utf8')
  expect(html).toContain('<html lang="en">')
  expect(html).not.toContain('lang="vi"')
})

it('keeps the unsent page and its text when creating the chat fails, then creates one chat on retry', async () => {
  let sessionAttempts = 0
  let requests = 0
  const createdChats: WebSession[] = []
  server.use(
    http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList())),
    http.get(`${origin}/api/sessions`, () => HttpResponse.json(createdChats)),
    http.post(`${origin}/api/sessions`, () => {
      sessionAttempts += 1
      if (sessionAttempts === 1) return new HttpResponse(null, { status: 500 })
      const created = chat('new-chat-id', { title: 'New chat', messageCount: 0 })
      createdChats.push(created)
      return HttpResponse.json(created, { status: 201 })
    }),
    http.post(`${origin}/api/requests`, () => {
      requests += 1
      return HttpResponse.json(snapshot('req-1', 'new-chat-id'), { status: 202 })
    }),
  )
  chatRoutes({ sessionId: 'new-chat-id' })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
        <CurrentPath />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByRole('heading', { level: 1, name: 'Default' })
  await user.click(screen.getByRole('button', { name: 'Select model' }))
  await user.click(await screen.findByRole('button', { name: /^o3/ }))
  const textarea = screen.getByLabelText('Request text')
  await user.type(textarea, 'Build Q4 deck')
  await user.click(screen.getByRole('button', { name: 'Send request' }))
  await waitFor(() =>
    expect(document.querySelector('.request-status')).toHaveTextContent('The request did not complete.'),
  )
  expect(sessionAttempts).toBe(1)
  expect(requests).toBe(0)
  expect(screen.getByTestId('current-path')).toHaveTextContent('/')
  expect(textarea).toHaveValue('Build Q4 deck')

  await user.click(screen.getByRole('button', { name: 'Send request' }))
  await waitFor(() => expect(screen.getByTestId('current-path')).toHaveTextContent('/chats/new-chat-id'), {
    timeout: 5000,
  })
  expect(sessionAttempts).toBe(2)
  expect(requests).toBe(1)
})

it('creates one chat on the first attachment upload from an unsent page', async () => {
  const createdChats: WebSession[] = []
  const navigated: string[] = []
  let sessionPosts = 0
  let uploads = 0
  let uploadedRevision: string | null = null
  const attachment = {
    attachmentId: 'att-00000000-0000-4000-8000-000000000001',
    name: 'notes.txt',
    state: 'ready' as const,
    byteSize: 5,
    detectedType: 'text/plain',
  }
  server.use(
    http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList())),
    http.get(`${origin}/api/sessions`, () => HttpResponse.json(createdChats)),
    http.post(`${origin}/api/sessions`, () => {
      sessionPosts += 1
      const created = chat('new-chat-id', { title: 'New chat', messageCount: 0 })
      createdChats.push(created)
      return HttpResponse.json(created, { status: 201 })
    }),
    http.post(`${origin}/api/sessions/new-chat-id/attachments`, async ({ request }) => {
      uploads += 1
      const body = await request.formData()
      uploadedRevision = String(body.get('expectedRevision'))
      return HttpResponse.json({
        attachment,
        draft: {
          sessionId: 'new-chat-id',
          text: '',
          revision: 1,
          attachmentIds: [attachment.attachmentId],
          attachments: [attachment],
        },
      })
    }),
  )
  chatRoutes({ sessionId: 'new-chat-id' })
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cache.setQueryData(providersKeys.settings, settings)
  cache.setQueryData(chatsKeys.list, [])
  cache.setQueryData(workspacesKeys.all, workspaceList())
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
  const conversation = new Conversation(cache, () => deck, {
    openSettings: () => {},
    missingChat: () => {},
    navigateToChat: sessionId => navigated.push(sessionId),
  })
  await conversation.refresh()
  await conversation.newChat()
  await conversation.uploadAttachments([
    new NodeFile(['hello'], 'notes.txt', { type: 'text/plain' }) as unknown as File,
  ])
  expect(sessionPosts).toBe(1)
  expect(uploads).toBe(1)
  expect(uploadedRevision).toBe('0')
  expect(navigated).toEqual(['new-chat-id'])
})

it('restores saved draft marked regions when a chat opens', async () => {
  const region: MarkedSlideRegion = { slideId: 's1', nodeId: 'n1', label: 'Headline' }
  chatRoutes({ sessionId: 'chat-1', draftText: 'Old draft', draftMarkedRegions: [region] })
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cache.setQueryData(providersKeys.settings, settings)
  cache.setQueryData(chatsKeys.list, [chat('chat-1')])
  cache.setQueryData(workspacesKeys.all, workspaceList())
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
  const conversation = new Conversation(cache, () => deck, { openSettings: () => {}, missingChat: () => {} })
  const textarea = document.createElement('textarea')
  conversation.attachInput(textarea)
  await conversation.open(chat('chat-1'))
  expect(textarea.value).toBe('Old draft')
  expect(conversation.text).toBe('Old draft')
  expect(conversation.markedRegions()).toEqual([region])
})

it('creates only one chat when two sends start while the first chat creation is still open', async () => {
  let gateResolve: (() => void) | undefined
  const gate = new Promise<void>(resolve => {
    gateResolve = resolve
  })
  let sessionPosts = 0
  let requests = 0
  const createdChats: WebSession[] = []
  server.use(
    http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList())),
    http.get(`${origin}/api/sessions`, () => HttpResponse.json(createdChats)),
    http.post(`${origin}/api/sessions`, async () => {
      sessionPosts += 1
      await gate
      const created = chat('new-chat-id', { title: 'New chat', messageCount: 0 })
      createdChats.push(created)
      return HttpResponse.json(created, { status: 201 })
    }),
    http.post(`${origin}/api/requests`, () => {
      requests += 1
      return HttpResponse.json(snapshot('req-1', 'new-chat-id'), { status: 202 })
    }),
  )
  chatRoutes({ sessionId: 'new-chat-id' })
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cache.setQueryData(providersKeys.settings, settings)
  cache.setQueryData(chatsKeys.list, [])
  cache.setQueryData(workspacesKeys.all, workspaceList())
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
  const conversation = new Conversation(cache, () => deck, { openSettings: () => {}, missingChat: () => {} })
  await conversation.refresh()
  await conversation.newChat()
  await conversation.chooseModel({ provider: 'openai', model: 'o3' })
  const first = conversation.submit('Build Q4 deck')
  const second = conversation.submit('Build Q4 deck')
  gateResolve?.()
  await Promise.all([first, second])
  expect(sessionPosts).toBe(1)
  expect(requests).toBe(1)
})

it('sends a Deck request on the first lazy chat creation', async () => {
  const createdChats: WebSession[] = []
  const bodies: unknown[] = []
  server.use(
    http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList())),
    http.get(`${origin}/api/sessions`, () => HttpResponse.json(createdChats)),
    http.post(`${origin}/api/sessions`, () => {
      const created = chat('new-chat-id', { title: 'New chat', messageCount: 0 })
      createdChats.push(created)
      return HttpResponse.json(created, { status: 201 })
    }),
    http.post(`${origin}/api/requests`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(snapshot('req-1', 'new-chat-id'), { status: 202 })
    }),
  )
  chatRoutes({ sessionId: 'new-chat-id' })
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cache.setQueryData(providersKeys.settings, settings)
  cache.setQueryData(chatsKeys.list, [])
  cache.setQueryData(workspacesKeys.all, workspaceList())
  const command = { action: 'collect' as const, expectedBriefVersion: 0, expectedOutline: null }
  const deck: ConversationDeck = {
    briefVersion: undefined,
    preparingDeck: true,
    deck: undefined,
    openChat: () => {},
    openWorkflow: async () => {},
    refreshWorkflow: async () => {},
    requestRevision: () => {},
    command: () => command,
    hasAnswers: () => false,
    clearAnswers: () => {},
  }
  const conversation = new Conversation(cache, () => deck, { openSettings: () => {}, missingChat: () => {} })
  const textarea = document.createElement('textarea')
  conversation.attachInput(textarea)
  await conversation.refresh()
  await conversation.newChat()
  await conversation.chooseModel({ provider: 'openai', model: 'o3' })
  textarea.value = 'Build Q4 deck'
  await conversation.submit(conversation.text)
  expect(bodies).toEqual([
    {
      sessionId: 'new-chat-id',
      input: 'Build Q4 deck',
      publicResearch: false,
      deck: command,
    },
  ])
})

it('keeps the composer when the request fails after the chat was created, and reuses that chat on retry', async () => {
  const createdChats: WebSession[] = []
  let sessionPosts = 0
  let requestPosts = 0
  server.use(
    http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList())),
    http.get(`${origin}/api/sessions`, () => HttpResponse.json(createdChats)),
    http.post(`${origin}/api/sessions`, () => {
      sessionPosts += 1
      const created = chat('new-chat-id', { title: 'New chat', messageCount: 0 })
      createdChats.push(created)
      return HttpResponse.json(created, { status: 201 })
    }),
    http.post(`${origin}/api/requests`, () => {
      requestPosts += 1
      if (requestPosts === 1) return new HttpResponse(null, { status: 500 })
      return HttpResponse.json(snapshot('req-1', 'new-chat-id'), { status: 202 })
    }),
  )
  chatRoutes({ sessionId: 'new-chat-id' })
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cache.setQueryData(providersKeys.settings, settings)
  cache.setQueryData(chatsKeys.list, [])
  cache.setQueryData(workspacesKeys.all, workspaceList())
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
  const conversation = new Conversation(cache, () => deck, { openSettings: () => {}, missingChat: () => {} })
  const textarea = document.createElement('textarea')
  conversation.attachInput(textarea)
  await conversation.refresh()
  await conversation.newChat()
  await conversation.chooseModel({ provider: 'openai', model: 'o3' })
  textarea.value = 'Build Q4 deck'
  await expect(conversation.submit(conversation.text)).rejects.toBeInstanceOf(ApiClientError)
  expect(conversation.currentId).toBe('new-chat-id')
  expect(textarea.value).toBe('Build Q4 deck')
  await conversation.submit(conversation.text)
  expect(sessionPosts).toBe(1)
  expect(requestPosts).toBe(2)
  expect(textarea.value).toBe('')
})

it('keeps a client error from the lazy create in the status without changing the unsent page', async () => {
  server.use(http.post(`${origin}/api/sessions`, () => new HttpResponse(null, { status: 500 })))
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cache.setQueryData(providersKeys.settings, settings)
  cache.setQueryData(chatsKeys.list, [])
  cache.setQueryData(workspacesKeys.all, workspaceList())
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
  const conversation = new Conversation(cache, () => deck, { openSettings: () => {}, missingChat: () => {} })
  await conversation.refresh()
  await conversation.newChat()
  await conversation.chooseModel({ provider: 'openai', model: 'o3' })
  await expect(conversation.submit('Build Q4 deck')).rejects.toBeInstanceOf(ApiClientError)
  expect(conversation.currentId).toBeUndefined()
  expect(conversation.isUnsent()).toBe(true)
  expect(conversation.creating).toBe(false)
})
