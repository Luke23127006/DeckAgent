// What this file checks: clipboard image and long-paste auto-attach, window drag-and-drop with directory blocking,
// @mention autocomplete that strips the token and sends contextRefs, four-slot parallel uploads with thumbnails,
// retry and object URL cleanup, the upgraded preview dialog with omission notice and Copy, optimistic submit with
// exact snapshot restore, the >75% soft budget warning, and sendKey with the event.repeat guard.
// Environment: Vitest with jsdom and Testing Library. MSW replaces only the Host HTTP boundary.
// How to run: corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/ui/composer-mentions-and-uploads.test.tsx
// Expected result: every case passes and no object URL is left revoked.
import '@testing-library/jest-dom/vitest'
import { File as NodeFile } from 'node:buffer'
import type {
  AgentRequest,
  AttachmentView,
  ChatDraft,
  DeckSnapshot,
  MarkedSlideRegion,
  WebPreferences,
  WebSession,
  WebSettings,
  WorkspaceList,
} from '@deckagent/host-contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { MemoryRouter } from 'react-router'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { configureApiClient } from '../../src/api/client.ts'
import { AppRoutes } from '../../src/routes.tsx'
import { attachmentText, composerUploadText, mentionText } from '../../src/text.ts'

const origin = 'http://127.0.0.1:4321'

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
        supportsVision: true,
        supportsReasoning: false,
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

const workspaceList: WorkspaceList = {
  workspaces: [
    { id: 'default', name: 'Default', folder: null, isDefault: true, folderStatus: 'none' },
    { id: 'w1', name: 'Project', folder: 'C:\\project', isDefault: false, folderStatus: 'available' },
  ],
  selectedId: 'w1',
  version: 1,
}

function chat(sessionId = 'chat-1', fields: Partial<WebSession> = {}): WebSession {
  return {
    sessionId,
    workspaceId: 'w1',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    messageCount: 1,
    readable: true,
    selectable: true,
    hasSlides: true,
    hasDraft: false,
    title: 'Report chat',
    ...fields,
  }
}

const deckSnapshot: DeckSnapshot = {
  sessionId: 'chat-1',
  deckId: 'chat-1',
  outlineId: 'outline-1',
  version: 1,
  slides: [{ slideId: 'slide-1', title: 'Quarter report', order: 0, status: 'published', revision: 1 }],
}

interface UploadCall {
  readonly name: string
  readonly expectedRevision: string | null
}

interface TestState {
  draft: ChatDraft
  uploads: readonly UploadCall[]
  uploadSequence: number
  uploadNames: readonly string[]
  saves: unknown[]
  requests: readonly AgentRequest[]
  requestSequence: number
  preferences: WebPreferences
  sessionPosts: number
}

let state: TestState

function resetState(): void {
  state = {
    draft: {
      sessionId: 'chat-1',
      text: '',
      revision: 0,
      attachmentIds: [],
      attachments: [],
    },
    uploads: [],
    uploadSequence: 1,
    uploadNames: [],
    saves: [],
    requests: [],
    requestSequence: 1,
    preferences: { theme: 'light', background: 'none', version: 1 },
    sessionPosts: 0,
  }
}

function draftResponse(): ChatDraft {
  return state.draft
}

function attachmentId(sequence: number): string {
  return `att-00000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`
}

function registerHostHandlers(): void {
  server.use(
    http.get(`${origin}/api/settings`, () => HttpResponse.json(settings)),
    http.get(`${origin}/api/preferences`, () => HttpResponse.json(state.preferences)),
    http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList)),
    http.get(`${origin}/api/sessions`, () => HttpResponse.json([chat()])),
    http.post(`${origin}/api/sessions`, () => {
      state.sessionPosts += 1
      return HttpResponse.json(chat('created-chat'), { status: 201 })
    }),
    http.get(`${origin}/api/sessions/chat-1/history`, () => HttpResponse.json([])),
    http.get(`${origin}/api/sessions/chat-1/activities`, () => HttpResponse.json([])),
    http.get(`${origin}/api/sessions/chat-1/requests`, () => HttpResponse.json([])),
    http.get(`${origin}/api/sessions/chat-1/queue`, () => HttpResponse.json({ sessionId: 'chat-1', items: [] })),
    http.get(`${origin}/api/sessions/chat-1/draft`, () => HttpResponse.json(draftResponse())),
    http.put(`${origin}/api/sessions/chat-1/draft`, async ({ request }) => {
      const body = (await request.json()) as {
        readonly text: string
        readonly expectedRevision: number
        readonly markedRegions?: readonly MarkedSlideRegion[]
        readonly contextRefs?: ChatDraft['contextRefs']
        readonly publicResearch?: boolean
      }
      state.saves.push(body)
      if (body.expectedRevision !== state.draft.revision)
        return HttpResponse.json({ error: { code: 'DRAFT_CONFLICT' } }, { status: 409 })
      state.draft = {
        ...state.draft,
        text: body.text,
        revision: state.draft.revision + 1,
        ...(body.markedRegions === undefined ? {} : { markedRegions: body.markedRegions }),
        ...(body.contextRefs === undefined ? {} : { contextRefs: body.contextRefs }),
        ...(body.publicResearch === undefined ? {} : { publicResearch: body.publicResearch }),
      }
      return HttpResponse.json(draftResponse())
    }),
    http.post(`${origin}/api/sessions/chat-1/attachments`, () => {
      const name = state.uploadNames[state.uploadSequence - 1] ?? `file-${state.uploadSequence}`
      state.uploads = [...state.uploads, { name, expectedRevision: null }]
      const attachment: AttachmentView = {
        attachmentId: attachmentId(state.uploadSequence),
        name,
        state: 'ready',
        byteSize: 10,
        detectedType: name.endsWith('.png') ? 'image/png' : 'text/plain',
      }
      state.uploadSequence += 1
      const attachments = [...(state.draft.attachments ?? []), attachment]
      state.draft = {
        ...state.draft,
        revision: state.draft.revision + 1,
        attachmentIds: [...(state.draft.attachmentIds ?? []), attachment.attachmentId],
        attachments,
      }
      return HttpResponse.json({ attachment, draft: draftResponse() })
    }),
    http.get(`${origin}/api/sessions/chat-1/attachments/:attachmentId/preview`, ({ params }) => {
      const attachment = state.draft.attachments?.find(item => item.attachmentId === String(params.attachmentId))
      return HttpResponse.json({
        text: `Extracted text of ${attachment?.name ?? 'file'}`,
        completeness: attachment?.preparation?.completeness ?? 'complete',
        omitted: attachment?.preparation?.omitted ?? [],
        previewOnly: true,
      })
    }),
    http.post(`${origin}/api/workspaces/w1/files/search`, async ({ request }) => {
      const body = (await request.json()) as { readonly query: string }
      const entries = body.query.toLowerCase().includes('report')
        ? [{ path: 'docs/report.md', name: 'report.md', kind: 'file' as const }]
        : []
      return HttpResponse.json({ workspaceId: 'w1', entries, truncated: false })
    }),
    http.post(`${origin}/api/requests`, async ({ request }) => {
      const body = (await request.json()) as AgentRequest
      state.requests = [...state.requests, body]
      const requestId = `req-${state.requestSequence}`
      state.requestSequence += 1
      return HttpResponse.json(
        { requestId, sessionId: 'chat-1', status: 'active', text: '', sequence: 0 },
        { status: 202 },
      )
    }),
    http.get(`${origin}/api/sessions/chat-1/outline`, () =>
      HttpResponse.json({
        sessionId: 'chat-1',
        active: false,
        version: 0,
        currentId: null,
        confirmedId: null,
        proposals: [],
      }),
    ),
    http.get(`${origin}/api/sessions/chat-1/brief`, () =>
      HttpResponse.json({ sessionId: 'chat-1', brief: null, version: 0 }),
    ),
    http.get(`${origin}/api/sessions/chat-1/interview`, () =>
      HttpResponse.json({
        brief: { sessionId: 'chat-1', version: 0, current: null, locked: false, sourceStates: [] },
        state: { questions: [], blockers: [], readyForOutline: false, skipAllowed: true, notice: 'Ready.' },
      }),
    ),
    http.get(`${origin}/api/sessions/chat-1/deck`, () => HttpResponse.json(deckSnapshot)),
    http.get(`${origin}/api/sessions/chat-1/deck/slides/slide-1/revisions/1`, () =>
      HttpResponse.json({ sessionId: 'chat-1', slideId: 'slide-1', revision: 1, html: '<h1>Quarter report</h1>' }),
    ),
    http.get(`${origin}/api/sessions/chat-1/deck/events`, () => new HttpResponse(null, { status: 401 })),
    http.get(`${origin}/api/sessions/chat-1/changes`, () =>
      HttpResponse.json({ error: { code: 'AUTH_REQUIRED' } }, { status: 401 }),
    ),
    http.get(`${origin}/api/changes`, () => HttpResponse.json({ error: { code: 'AUTH_REQUIRED' } }, { status: 401 })),
    http.get(`${origin}/api/requests/:requestId/events`, () =>
      HttpResponse.json({ error: { code: 'AUTH_REQUIRED' } }, { status: 401 }),
    ),
  )
}

const server = setupServer()

const createdUrls: string[] = []
const revokedUrls: string[] = []
let urlSequence = 0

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
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: () => {
      urlSequence += 1
      const url = `blob:composer-test-${urlSequence}`
      createdUrls.push(url)
      return url
    },
  })
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: (url: string) => {
      revokedUrls.push(url)
    },
  })
})

beforeEach(() => {
  resetState()
  createdUrls.length = 0
  revokedUrls.length = 0
  urlSequence = 0
  sessionStorage.clear()
  configureApiClient({ origin, token: 'task12-token' })
  registerHostHandlers()
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  sessionStorage.clear()
  localStorage.clear()
  document.body.replaceChildren()
  Reflect.deleteProperty(window.navigator, 'clipboard')
  vi.restoreAllMocks()
})

afterAll(() => server.close())

async function mountChat() {
  const view = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/chats/chat-1']}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByLabelText('Request text')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Send request' })).not.toBeDisabled(), {
    timeout: 4000,
  })
  return view
}

function inputText(textarea: HTMLTextAreaElement, value: string): void {
  fireEvent.input(textarea, { target: { value } })
  textarea.setSelectionRange(value.length, value.length)
}

function pasteData(options: { readonly items?: readonly unknown[]; readonly text?: string }) {
  return {
    items: options.items ?? [],
    types: (options.items ?? []).length ? ['Files'] : ['text/plain'],
    files: [],
    getData: (kind: string) => (kind === 'text/plain' ? (options.text ?? '') : ''),
  }
}

function droppedData(options: { readonly files?: readonly File[]; readonly items?: readonly unknown[] }) {
  return {
    types: ['Files'],
    files: options.files ?? [],
    items: options.items ?? [],
    dropEffect: 'none',
  }
}

function fireWithData(node: EventTarget, type: string, key: 'clipboardData' | 'dataTransfer', value: unknown): void {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(event, key, { value })
  fireEvent(node, event)
}

it('uploads a pasted image and turns a 9,000-character paste into pasted-text.txt', async () => {
  state.uploadNames = ['clipboard-shot.png', 'pasted-text.txt', 'pasted-image.png']
  const readClipboard = vi.fn(async () => [
    {
      types: ['image/png'],
      getType: async () => new Blob(['png'], { type: 'image/png' }),
    },
  ])
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { read: readClipboard } })
  await mountChat()
  const textarea = screen.getByLabelText('Request text')
  const imageFile = new NodeFile(['png-bytes'], 'clipboard-shot.png', { type: 'image/png' }) as unknown as File
  fireWithData(
    textarea,
    'paste',
    'clipboardData',
    pasteData({
      items: [{ kind: 'file', type: 'image/png', getAsFile: () => imageFile }],
    }),
  )
  await waitFor(() => expect(state.uploads.map(call => call.name)).toEqual(['clipboard-shot.png']))

  const longText = 'x'.repeat(9000)
  fireWithData(textarea, 'paste', 'clipboardData', pasteData({ text: longText }))
  await waitFor(() => expect(state.uploads.map(call => call.name)).toEqual(['clipboard-shot.png', 'pasted-text.txt']))
  expect(textarea).toHaveValue('')
  expect(await screen.findByText(composerUploadText.longPaste('9,000', 'pasted-text.txt'))).toBeInTheDocument()

  fireWithData(textarea, 'paste', 'clipboardData', pasteData({ text: '' }))
  await waitFor(() => expect(readClipboard).toHaveBeenCalledOnce())
  await waitFor(() =>
    expect(state.uploads.map(call => call.name)).toEqual(['clipboard-shot.png', 'pasted-text.txt', 'pasted-image.png']),
  )
})

it('uploads valid dropped files and blocks a dropped directory with an error toast', async () => {
  state.uploadNames = ['one.txt', 'two.txt']
  await mountChat()
  const first = new NodeFile(['one'], 'one.txt', { type: 'text/plain' }) as unknown as File
  const second = new NodeFile(['two'], 'two.txt', { type: 'text/plain' }) as unknown as File
  const validDrag = droppedData({
    files: [first],
    items: [{ kind: 'file', type: 'text/plain', getAsFile: () => first }],
  })
  fireWithData(window, 'dragenter', 'dataTransfer', validDrag)
  expect(await screen.findByText(composerUploadText.dropTitle)).toBeInTheDocument()
  fireWithData(window, 'dragleave', 'dataTransfer', validDrag)
  await waitFor(() => expect(screen.queryByText(composerUploadText.dropTitle)).toBeNull())
  fireWithData(
    window,
    'drop',
    'dataTransfer',
    droppedData({
      files: [first, second],
      items: [
        { kind: 'file', type: 'text/plain', getAsFile: () => first },
        { kind: 'file', type: 'text/plain', getAsFile: () => second },
      ],
    }),
  )
  await waitFor(() => expect(state.uploads.map(call => call.name)).toEqual(['one.txt', 'two.txt']))

  const directory = new NodeFile([], 'folder', { type: '' }) as unknown as File
  fireWithData(
    window,
    'drop',
    'dataTransfer',
    droppedData({
      files: [directory],
      items: [
        {
          kind: 'file',
          type: '',
          webkitGetAsEntry: () => ({ isDirectory: true }),
          getAsFile: () => directory,
        },
      ],
    }),
  )
  expect(await screen.findByText(composerUploadText.folderBlockedTitle)).toBeInTheDocument()
  expect(screen.getByText(composerUploadText.folderBlocked)).toBeInTheDocument()
  expect(state.uploads.map(call => call.name)).toEqual(['one.txt', 'two.txt'])
})

it('selects a workspace file and a slide from @mention, strips the token, and sends contextRefs', async () => {
  await mountChat()
  const textarea = screen.getByLabelText('Request text')
  inputText(textarea, '@report')
  const fileOption = await screen.findByRole('option', { name: 'report.md' }, { timeout: 4000 })
  fireEvent.click(fileOption)
  expect(textarea).toHaveValue('')
  expect(screen.getByText('report.md')).toBeInTheDocument()

  inputText(textarea, '@report')
  const slideOption = await screen.findByRole('option', { name: 'Quarter report' }, { timeout: 4000 })
  fireEvent.click(slideOption)
  expect(textarea).toHaveValue('')
  const chips = screen.getByLabelText(mentionText.label)
  expect(within(chips).getByText('report.md')).toBeInTheDocument()
  expect(within(chips).getByText('Quarter report')).toBeInTheDocument()

  inputText(textarea, 'Summarize these sources')
  fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
  await waitFor(() => expect(state.requests).toHaveLength(1))
  expect(state.requests[0]).toMatchObject({
    input: 'Summarize these sources',
    contextRefs: [
      { kind: 'workspace-file', path: 'docs/report.md', label: 'report.md' },
      { kind: 'slide', slideId: 'slide-1', label: 'Quarter report' },
    ],
  })
  expect(
    state.saves.some(
      save =>
        typeof save === 'object' &&
        save !== null &&
        'contextRefs' in save &&
        JSON.stringify(save.contextRefs).includes('docs/report.md'),
    ),
  ).toBe(true)
})

it('keeps Send unavailable when only @mention context references are present', async () => {
  await mountChat()
  const textarea = screen.getByLabelText('Request text')
  inputText(textarea, '@report')
  const fileOption = await screen.findByRole('option', { name: 'report.md' }, { timeout: 4000 })
  fireEvent.click(fileOption)
  expect(textarea).toHaveValue('')
  expect(screen.getByLabelText(mentionText.label)).toHaveTextContent('report.md')
  const send = screen.getByRole('button', { name: 'Send request' })
  expect(send).toHaveAttribute('aria-disabled', 'true')
  fireEvent.click(send)
  await waitFor(() => expect(state.requests).toHaveLength(0))
})

it('does not consume an unsaved synthetic draft when submitting @mention context references from the unsent page', async () => {
  let createdDraft: ChatDraft = {
    sessionId: 'created-chat',
    text: '',
    revision: 0,
    attachmentIds: [],
    attachments: [],
  }
  const savedBodies: unknown[] = []
  const requestBodies: AgentRequest[] = []
  server.use(
    http.get(`${origin}/api/sessions`, () => HttpResponse.json([])),
    http.post(`${origin}/api/sessions`, () =>
      HttpResponse.json(
        chat('created-chat', {
          title: 'New chat',
          messageCount: 0,
          hasSlides: false,
          selection: { provider: 'openai', model: 'o3' },
        }),
        { status: 201 },
      ),
    ),
    http.get(`${origin}/api/sessions/created-chat/draft`, () => HttpResponse.json(createdDraft)),
    http.put(`${origin}/api/sessions/created-chat/draft`, async ({ request }) => {
      const body = (await request.json()) as {
        readonly text: string
        readonly expectedRevision: number
        readonly contextRefs?: ChatDraft['contextRefs']
      }
      savedBodies.push(body)
      if (body.expectedRevision !== createdDraft.revision)
        return HttpResponse.json({ error: { code: 'DRAFT_CONFLICT' } }, { status: 409 })
      createdDraft = {
        ...createdDraft,
        text: body.text,
        revision: createdDraft.revision + 1,
        ...(body.contextRefs === undefined ? {} : { contextRefs: body.contextRefs }),
      }
      return HttpResponse.json(createdDraft)
    }),
    http.get(`${origin}/api/sessions/created-chat/history`, () => HttpResponse.json([])),
    http.get(`${origin}/api/sessions/created-chat/activities`, () => HttpResponse.json([])),
    http.get(`${origin}/api/sessions/created-chat/requests`, () => HttpResponse.json([])),
    http.get(`${origin}/api/sessions/created-chat/queue`, () =>
      HttpResponse.json({ sessionId: 'created-chat', items: [] }),
    ),
    http.get(`${origin}/api/sessions/created-chat/outline`, () =>
      HttpResponse.json({
        sessionId: 'created-chat',
        active: false,
        version: 0,
        currentId: null,
        confirmedId: null,
        proposals: [],
      }),
    ),
    http.get(`${origin}/api/sessions/created-chat/brief`, () =>
      HttpResponse.json({ sessionId: 'created-chat', brief: null, version: 0 }),
    ),
    http.get(`${origin}/api/sessions/created-chat/interview`, () =>
      HttpResponse.json({
        brief: { sessionId: 'created-chat', version: 0, current: null, locked: false, sourceStates: [] },
        state: { questions: [], blockers: [], readyForOutline: false, skipAllowed: true, notice: 'Ready.' },
      }),
    ),
    http.get(`${origin}/api/sessions/created-chat/deck`, () =>
      HttpResponse.json({ sessionId: 'created-chat', revision: 0, slides: [] }),
    ),
    http.get(`${origin}/api/sessions/created-chat/deck/events`, () => new HttpResponse(null, { status: 401 })),
    http.get(`${origin}/api/sessions/created-chat/changes`, () => new HttpResponse(null, { status: 401 })),
    http.post(`${origin}/api/requests`, async ({ request }) => {
      requestBodies.push((await request.json()) as AgentRequest)
      return HttpResponse.json(
        { requestId: 'req-created', sessionId: 'created-chat', status: 'active', text: '', sequence: 0 },
        { status: 202 },
      )
    }),
  )

  configureApiClient({ origin, token: 'task12-token' })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByLabelText('Request text')
  await user.click(screen.getByRole('button', { name: 'Select model' }))
  await user.click(await screen.findByRole('button', { name: /^o3/ }))
  const textarea = screen.getByLabelText('Request text')
  inputText(textarea, '@report')
  const fileOption = await screen.findByRole('option', { name: 'report.md' }, { timeout: 4000 })
  fireEvent.click(fileOption)
  inputText(textarea, 'Summarize the report')
  fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
  await waitFor(() => expect(requestBodies).toHaveLength(1))
  expect(requestBodies[0]).toMatchObject({
    input: 'Summarize the report',
    contextRefs: [{ kind: 'workspace-file', path: 'docs/report.md', label: 'report.md' }],
  })
  expect(requestBodies[0]).not.toHaveProperty('draftRevision')
  expect(savedBodies).toEqual([])
})

it('caps uploads at four concurrently, shows an image thumbnail, and retries only the failed file', async () => {
  await mountChat()
  const names = ['file-1.txt', 'file-2.txt', 'file-3.txt', 'photo.png', 'file-5.txt', 'file-6.txt']
  const files = names.map(
    name =>
      new NodeFile([name], name, {
        type: name.endsWith('.png') ? 'image/png' : 'text/plain',
      }) as unknown as File,
  )
  const pending: (() => void)[] = []
  let active = 0
  let maxActive = 0
  const attempts = new Map<string, number>()
  const uploadedNames: string[] = []
  server.use(
    http.post(`${origin}/api/sessions/chat-1/attachments`, async () => {
      const call = uploadedNames.length
      const name = call < names.length ? (names[call] ?? 'unknown') : 'file-2.txt'
      uploadedNames.push(name)
      active += 1
      maxActive = Math.max(maxActive, active)
      const attempt = (attempts.get(name) ?? 0) + 1
      attempts.set(name, attempt)
      await new Promise<void>(resolve => {
        pending.push(resolve)
      })
      active -= 1
      if (name === 'file-2.txt' && attempt === 1) return new HttpResponse(null, { status: 500 })
      const attachment: AttachmentView = {
        attachmentId: attachmentId(state.uploadSequence),
        name,
        state: 'ready',
        byteSize: 10,
        detectedType: name.endsWith('.png') ? 'image/png' : 'text/plain',
      }
      const existing = state.draft.attachments ?? []
      state.uploadSequence += 1
      state.draft = {
        ...state.draft,
        revision: state.draft.revision + 1,
        attachmentIds: [...(state.draft.attachmentIds ?? []), attachment.attachmentId],
        attachments: [...existing, attachment],
      }
      return HttpResponse.json({ attachment, draft: draftResponse() })
    }),
  )
  const user = userEvent.setup()
  await user.upload(screen.getByLabelText(attachmentText.picker), files)

  await waitFor(() => expect(pending).toHaveLength(4))
  expect(uploadedNames).toHaveLength(4)
  expect(maxActive).toBe(4)
  expect(screen.getByRole('img', { name: 'photo.png' })).toBeInTheDocument()

  pending.splice(0).forEach(release => release())
  await waitFor(() => expect(pending).toHaveLength(2))
  pending.splice(0).forEach(release => release())
  await waitFor(() => expect(uploadedNames).toHaveLength(6))
  expect(maxActive).toBe(4)

  const failedRow = await waitFor(() => {
    const row = document.querySelector<HTMLElement>('[data-upload-id][data-state="failed"]')
    if (!row) throw new Error('The failed chip is not shown yet.')
    return row
  })
  expect(failedRow.querySelector('.attachment-name')?.textContent).toMatch(/^file-\d+\.txt$/)
  const retryButton = within(failedRow).getByRole('button', { name: attachmentText.retry })
  fireEvent.click(retryButton)
  await waitFor(() => expect(pending).toHaveLength(1))
  pending.splice(0).forEach(release => release())
  await waitFor(() => expect(uploadedNames).toHaveLength(7))
  await waitFor(() => expect(document.querySelector('[data-upload-id]')).toBeNull())

  expect(uploadedNames.filter(name => name === 'file-2.txt')).toHaveLength(2)
  for (const name of names.filter(item => item !== 'file-2.txt'))
    expect(uploadedNames.filter(item => item === name)).toHaveLength(1)
  expect(attempts.get('file-2.txt')).toBe(2)
  expect(screen.getByRole('img', { name: 'photo.png' })).toBeInTheDocument()

  const urls = [...createdUrls]
  cleanup()
  for (const url of urls) expect(revokedUrls).toContain(url)
})

it('opens the partial preview inside ui/dialog with omission codes and a Copy button', async () => {
  const partial: AttachmentView = {
    attachmentId: attachmentId(9),
    name: 'partial.pdf',
    state: 'ready',
    byteSize: 2048,
    detectedType: 'application/pdf',
    preparation: {
      parserVersion: '1',
      capabilities: ['pdf-text'],
      completeness: 'partial',
      omitted: [{ code: 'VISUAL_CONTENT_NOT_EXTRACTED' }],
    },
  }
  state.draft = {
    ...state.draft,
    attachmentIds: [partial.attachmentId],
    attachments: [partial],
  }
  const writeText = vi.fn(async (_value: string) => {})
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText } })
  await mountChat()
  fireEvent.click(screen.getByRole('button', { name: attachmentText.preview }))
  const dialog = await screen.findByRole('dialog', { name: 'partial.pdf' })
  expect(dialog).toHaveAttribute('data-slot', 'dialog')
  expect(within(dialog).getByText('VISUAL_CONTENT_NOT_EXTRACTED')).toBeInTheDocument()
  expect(within(dialog).getByText(attachmentText.omittedTitle)).toBeInTheDocument()
  expect(within(dialog).getByText('Extracted text of partial.pdf')).toBeInTheDocument()
  fireEvent.click(within(dialog).getByRole('button', { name: attachmentText.copy }))
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('Extracted text of partial.pdf'))
})

it('restores the exact optimistic snapshot on failure, warns at >=12,000 chars, and honors sendKey mod-enter', async () => {
  const region: MarkedSlideRegion = { slideId: 'slide-1', nodeId: 'node-1', label: 'Headline' }
  state.preferences = { theme: 'light', background: 'none', version: 1, sendKey: 'mod-enter' }
  state.draft = {
    ...state.draft,
    contextRefs: [{ kind: 'slide', slideId: 'slide-1', label: 'Quarter report' }],
    markedRegions: [region],
    publicResearch: true,
  }
  let releaseRequest: (() => void) | undefined
  const requestGate = new Promise<void>(resolve => {
    releaseRequest = resolve
  })
  server.use(
    http.post(`${origin}/api/requests`, async ({ request }) => {
      const body = (await request.json()) as AgentRequest
      state.requests = [...state.requests, body]
      await requestGate
      return HttpResponse.error()
    }),
  )
  await mountChat()
  const textarea = screen.getByLabelText('Request text')
  const longText = 'a'.repeat(12_000)
  inputText(textarea, longText)
  expect(screen.getByText(/more than 75% of the context budget/i)).toBeInTheDocument()
  expect(screen.getByLabelText(mentionText.label)).toHaveTextContent('Quarter report')
  expect(screen.getByLabelText('Marked regions for Agent')).toHaveTextContent('Headline')

  const enterEvent = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
  textarea.dispatchEvent(enterEvent)
  expect(enterEvent.defaultPrevented).toBe(false)
  expect(state.requests).toHaveLength(0)

  fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true, repeat: true })
  expect(state.requests).toHaveLength(0)
  fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true })
  await waitFor(() => expect(textarea).toHaveValue(''))
  expect(screen.queryByLabelText(mentionText.label)).toBeNull()
  await waitFor(() => expect(state.requests).toHaveLength(1))
  expect(state.saves[0]).toMatchObject({
    text: longText,
    contextRefs: [{ kind: 'slide', slideId: 'slide-1', label: 'Quarter report' }],
    markedRegions: [region],
    publicResearch: true,
  })
  releaseRequest?.()

  await waitFor(() => expect(textarea).toHaveValue(longText), { timeout: 5000 })
  expect(screen.getByLabelText(mentionText.label)).toHaveTextContent('Quarter report')
  expect(screen.getByLabelText('Marked regions for Agent')).toHaveTextContent('Headline')
  expect(document.querySelector('.request-status')?.textContent).toContain('The request did not complete.')
})
