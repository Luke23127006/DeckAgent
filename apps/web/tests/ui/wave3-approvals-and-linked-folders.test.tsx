// Checks the multi-scope ApprovalCard, PermissionModeControl with Grants revocation, the ChatScreen Plan mode
// wiring, and the workspace Linked folders management and WorkspaceFileTree linked-root browsing. Runs in Vitest and
// jsdom; MSW replaces only the Host HTTP boundary. The dialog shim gives showModal and close the standard open state.
// Run: pnpm --filter @deckagent/local-web exec vitest run --configLoader native tests/ui/wave3-approvals-and-linked-folders.test.tsx
import '@testing-library/jest-dom/vitest'
import type {
  AgentRequest,
  ApprovalDecisionBody,
  ApprovalView,
  ChatDraft,
  RequestSnapshot,
  WebPreferences,
  WebSession,
  WebSettings,
  WorkspaceLinkedFolderView,
  WorkspaceList,
  WorkspaceView,
} from '@deckagent/host-contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { MemoryRouter } from 'react-router'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { configureApiClient } from '../../src/api/client.ts'
import { decideApproval } from '../../src/api/requests.ts'
import { AppRoutes } from '../../src/routes.tsx'
import { ConversationMessages } from '../../src/components/conversation-messages.tsx'
import type { ConversationRecords } from '../../src/components/conversation-messages.tsx'
import type { OutlineActions } from '../../src/components/outline-card.tsx'
import { PermissionModeControl } from '../../src/components/permission-mode-control.tsx'
import type { RequestRowActions } from '../../src/components/request-row.tsx'
import { WorkspaceControls } from '../../src/components/workspace-controls.tsx'
import { WorkspaceFileTree } from '../../src/components/workspace-file-tree.tsx'
import { ToastProvider } from '../../src/contexts/toast-context.tsx'
import {
  approvalScopeText,
  linkedFoldersText,
  permissionModeText,
  workspaceFileText,
  workspaceText,
} from '../../src/text.ts'

const origin = 'http://localhost:4321'
const server = setupServer()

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

afterEach(() => {
  cleanup()
  server.resetHandlers()
  sessionStorage.clear()
  localStorage.clear()
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

afterAll(() => server.close())

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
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
}

function recordsWithApproval(approval: ApprovalView): ConversationRecords {
  const pending: RequestSnapshot = {
    requestId: approval.requestId,
    sessionId: 'chat-1',
    status: 'waiting_approval',
    text: '',
    sequence: 1,
    pendingApproval: approval,
  }
  return {
    history: [],
    requests: [],
    activities: [],
    live: new Map([[approval.requestId, pending]]),
    thinkingText: new Map(),
    thinkingActive: new Map(),
    toolLoopWarnings: new Map(),
    disconnected: new Set(),
    summarized: new Set(),
    outlines: undefined,
  }
}

function installDecisionHandler(approval: ApprovalView, bodies: unknown[]) {
  server.use(
    http.post(`${origin}/api/requests/:requestId/approvals/:approvalId/decision`, async ({ request, params }) => {
      const body = (await request.json()) as ApprovalDecisionBody
      bodies.push({ requestId: params.requestId, approvalId: params.approvalId, body })
      return HttpResponse.json({
        ...approval,
        state: body.decision === 'refuse' ? 'refused' : 'allowed',
        ...(body.guidance === undefined ? {} : { guidance: body.guidance }),
      })
    }),
  )
}

function renderApproval(approval: ApprovalView, bodies: unknown[]) {
  configureApiClient({ origin, token: 'test-token' })
  installDecisionHandler(approval, bodies)
  render(
    <QueryClientProvider client={client()}>
      <ToastProvider>
        <ConversationMessages
          records={recordsWithApproval(approval)}
          hidden={false}
          actions={requestActions}
          onApprove={(requestId, approvalId, body) => decideApproval(requestId, approvalId, body)}
          preview={() => {}}
          outlineActions={outlineActions}
        />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

function baseApproval(overrides: Partial<ApprovalView>): ApprovalView {
  return {
    approvalId: 'apr-1',
    requestId: 'req-1',
    operation: 'read-file',
    target: 'C:\\outside\\secret.txt',
    reason: 'Read the external file',
    state: 'pending',
    ...overrides,
  }
}

it('posts link-folder for a read-file approval that has a folder path', async () => {
  const bodies: unknown[] = []
  const approval = baseApproval({
    operation: 'read-file',
    target: 'C:\\outside\\secret.txt',
    metadata: { folderPath: 'C:\\outside' },
  })
  renderApproval(approval, bodies)
  const user = userEvent.setup()

  expect(screen.getByText(approvalScopeText.operations['read-file'] ?? 'Read external file')).toBeVisible()
  expect(screen.getByText('C:\\outside\\secret.txt')).toBeVisible()
  expect(screen.getByText('C:\\outside')).toBeVisible()
  const link = screen.getByRole('button', { name: approvalScopeText.linkFolder })
  await user.click(link)
  await waitFor(() =>
    expect(bodies).toEqual([{ requestId: 'req-1', approvalId: 'apr-1', body: { decision: 'link-folder' } }]),
  )
})

it('shows May modify data for an MCP tool without Link folder and posts refusal guidance', async () => {
  const bodies: unknown[] = []
  const approval = baseApproval({
    operation: 'mcp-tool-call',
    target: 'notion/create_page',
    reason: 'Call the create_page tool',
    metadata: { serverId: 'notion', toolName: 'create_page', readOnlyHint: false },
  })
  renderApproval(approval, bodies)
  const user = userEvent.setup()

  expect(screen.getByText(approvalScopeText.operations['mcp-tool-call'] ?? 'External MCP tool')).toBeVisible()
  expect(screen.getByText(approvalScopeText.serverTool('notion', 'create_page'))).toBeVisible()
  expect(screen.getByText(approvalScopeText.mayModify)).toBeVisible()
  expect(screen.queryByRole('button', { name: approvalScopeText.linkFolder })).toBeNull()

  const guidance = approvalScopeText.guidanceLabel
  await user.type(screen.getByLabelText(guidance), 'Use a different page')
  await user.click(screen.getByRole('button', { name: approvalScopeText.refuse }))
  await waitFor(() =>
    expect(bodies).toEqual([
      { requestId: 'req-1', approvalId: 'apr-1', body: { decision: 'refuse', guidance: 'Use a different page' } },
    ]),
  )
})

it('posts allow-workspace for a web-fetch approval', async () => {
  const bodies: unknown[] = []
  const approval = baseApproval({
    operation: 'web-fetch',
    target: 'https://example.com/article',
    reason: 'Fetch the web page',
    metadata: { url: 'https://example.com/article', host: 'example.com' },
  })
  renderApproval(approval, bodies)
  const user = userEvent.setup()

  expect(screen.getByText(approvalScopeText.operations['web-fetch'] ?? 'Fetch web page')).toBeVisible()
  expect(screen.getByText('https://example.com/article')).toBeVisible()
  expect(screen.getByText(approvalScopeText.host('example.com'))).toBeVisible()
  await user.click(screen.getByRole('button', { name: approvalScopeText.allowWorkspace }))
  await waitFor(() =>
    expect(bodies).toEqual([{ requestId: 'req-1', approvalId: 'apr-1', body: { decision: 'allow-workspace' } }]),
  )
})

it('switches the permission mode through PATCH and revokes chat and workspace grants in the popover', async () => {
  configureApiClient({ origin, token: 'test-token' })
  const patchBodies: unknown[] = []
  const deleteCalls: string[] = []
  let chatGrants = [
    {
      id: 'grant-chat-1',
      operation: 'read-file' as const,
      scopeKey: 'file:C:\\shared\\a.txt',
      createdAt: '2026-12-30T12:00:00.000Z',
    },
  ]
  let workspaceGrants = [
    {
      id: 'grant-ws-1',
      operation: 'web-fetch' as const,
      scopeKey: 'url:https://example.com',
      createdAt: '2026-12-30T12:00:00.000Z',
    },
  ]
  const chat: WebSession = {
    sessionId: 'chat-1',
    workspaceId: 'w1',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    messageCount: 1,
    readable: true,
    selectable: true,
    permissionMode: 'ask',
  }
  server.use(
    http.patch(`${origin}/api/sessions/chat-1`, async ({ request }) => {
      const body = (await request.json()) as { permissionMode?: 'ask' | 'auto-read' }
      patchBodies.push(body)
      return HttpResponse.json({ ...chat, permissionMode: body.permissionMode ?? 'ask' })
    }),
    http.get(`${origin}/api/sessions/chat-1/grants`, () => HttpResponse.json({ grants: chatGrants })),
    http.get(`${origin}/api/workspaces/w1/grants`, () => HttpResponse.json({ grants: workspaceGrants })),
    http.delete(`${origin}/api/sessions/chat-1/grants/:grantId`, ({ params }) => {
      const id = String(params.grantId)
      deleteCalls.push(`chat:${id}`)
      chatGrants = []
      return HttpResponse.json({ deleted: true, id })
    }),
    http.delete(`${origin}/api/workspaces/w1/grants/:grantId`, ({ params }) => {
      const id = String(params.grantId)
      deleteCalls.push(`workspace:${id}`)
      workspaceGrants = []
      return HttpResponse.json({ deleted: true, id })
    }),
  )
  render(
    <QueryClientProvider client={client()}>
      <PermissionModeControl sessionId="chat-1" workspaceId="w1" mode="chat" permissionMode="ask" />
    </QueryClientProvider>,
  )
  const user = userEvent.setup()

  const select = screen.getByLabelText(permissionModeText.label)
  expect(select).toHaveValue('ask')
  await user.selectOptions(select, 'auto-read')
  await waitFor(() => expect(patchBodies).toEqual([{ permissionMode: 'auto-read' }]))

  await user.click(screen.getByRole('button', { name: permissionModeText.grants }))
  const chatSection = await screen.findByRole('region', { name: permissionModeText.chatGrants })
  const workspaceSection = await screen.findByRole('region', { name: permissionModeText.workspaceGrants })
  expect(await within(chatSection).findByText(/file:C:\\shared\\a\.txt/)).toBeVisible()
  expect(await within(workspaceSection).findByText(/url:https:\/\/example\.com/)).toBeVisible()

  await user.click(within(chatSection).getByRole('button', { name: permissionModeText.revoke }))
  await waitFor(() => expect(deleteCalls).toContain('chat:grant-chat-1'))
  await user.click(within(workspaceSection).getByRole('button', { name: permissionModeText.revoke }))
  await waitFor(() => expect(deleteCalls).toContain('workspace:grant-ws-1'))
  await waitFor(() =>
    expect(
      within(screen.getByRole('region', { name: permissionModeText.chatGrants })).getByText(
        permissionModeText.noGrants,
      ),
    ).toBeVisible(),
  )
})

const settings: WebSettings = {
  providers: [
    {
      id: 'openai',
      displayName: 'OpenAI',
      protocol: 'responses',
      baseUrl: 'https://api.openai.com/v1',
      models: ['o3'],
      hasKey: true,
      keyAvailable: true,
      builtIn: false,
    },
  ],
  providersVersion: 1,
  preferencesVersion: 1,
  persistentKeys: true,
  builtIns: [],
  runtime: { available: true },
}

const preferences: WebPreferences = { theme: 'light', background: 'none', version: 1 }

const chatSession: WebSession = {
  sessionId: 'chat-1',
  workspaceId: 'w1',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  messageCount: 2,
  readable: true,
  selectable: true,
  hasSlides: false,
  hasDraft: false,
  title: 'Plan chat',
  permissionMode: 'ask',
}

const workspaceList: WorkspaceList = {
  workspaces: [
    { id: 'default', name: 'Default', folder: null, isDefault: true, folderStatus: 'none' },
    { id: 'w1', name: 'Project', folder: 'C:\\project', isDefault: false, folderStatus: 'available' },
  ],
  selectedId: 'w1',
  version: 1,
}

it('shows the Plan read-only badge in ChatScreen and sends mode plan', async () => {
  configureApiClient({ origin, token: 'test-token' })
  const requestBodies: AgentRequest[] = []
  let draft: ChatDraft = {
    sessionId: 'chat-1',
    text: '',
    revision: 0,
    attachmentIds: [],
    attachments: [],
    mode: 'chat',
  }
  server.use(
    http.get(`${origin}/api/settings`, () => HttpResponse.json(settings)),
    http.get(`${origin}/api/preferences`, () => HttpResponse.json(preferences)),
    http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList)),
    http.get(`${origin}/api/sessions`, () => HttpResponse.json([chatSession])),
    http.get(`${origin}/api/sessions/chat-1/history`, () =>
      HttpResponse.json([
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi there' },
      ]),
    ),
    http.get(`${origin}/api/sessions/chat-1/activities`, () => HttpResponse.json([])),
    http.get(`${origin}/api/sessions/chat-1/requests`, () => HttpResponse.json([])),
    http.get(`${origin}/api/sessions/chat-1/queue`, () => HttpResponse.json({ sessionId: 'chat-1', items: [] })),
    http.get(`${origin}/api/sessions/chat-1/draft`, () => HttpResponse.json(draft)),
    http.put(`${origin}/api/sessions/chat-1/draft`, async ({ request }) => {
      const body = (await request.json()) as {
        readonly text: string
        readonly expectedRevision: number
        readonly mode?: ChatDraft['mode']
      }
      draft = {
        ...draft,
        text: body.text,
        revision: draft.revision + 1,
        ...(body.mode === undefined ? {} : { mode: body.mode }),
      }
      return HttpResponse.json(draft)
    }),
    http.post(`${origin}/api/requests`, async ({ request }) => {
      const body = (await request.json()) as AgentRequest
      requestBodies.push(body)
      return HttpResponse.json(
        { requestId: 'req-plan', sessionId: 'chat-1', status: 'active', text: '', sequence: 0 },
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
    http.get(`${origin}/api/sessions/chat-1/deck`, () =>
      HttpResponse.json({ sessionId: 'chat-1', deckId: 'chat-1', outlineId: null, version: 0, slides: [] }),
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
  render(
    <QueryClientProvider client={client()}>
      <MemoryRouter initialEntries={['/chats/chat-1']}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByLabelText('Request text')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Send request' })).not.toBeDisabled(), {
    timeout: 4000,
  })
  const user = userEvent.setup()

  await user.click(screen.getByRole('button', { name: 'Conversation mode: Chat' }))
  await user.click(await screen.findByRole('menuitemradio', { name: /^Plan/ }))
  expect(screen.getByRole('button', { name: 'Conversation mode: Plan' })).toBeVisible()
  expect(screen.getByText(permissionModeText.planBadge)).toBeVisible()

  await user.type(screen.getByLabelText('Request text'), 'Outline a research plan')
  fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
  await waitFor(() => expect(requestBodies).toHaveLength(1))
  expect(requestBodies[0]).toMatchObject({
    sessionId: 'chat-1',
    input: 'Outline a research plan',
    mode: 'plan',
  })
})

it('adds and removes linked folders and browses files with linkedFolderId', async () => {
  configureApiClient({ origin, token: 'test-token' })
  let version = 4
  let linkedFolders: readonly WorkspaceLinkedFolderView[] = []
  const project: WorkspaceView = {
    id: 'w1',
    name: 'Project',
    folder: 'C:\\project',
    isDefault: false,
    folderStatus: 'available',
  }
  const list = (): WorkspaceList => ({
    selectedId: 'w1',
    version,
    workspaces: [
      { id: 'default', name: 'Default', folder: null, isDefault: true, folderStatus: 'none' },
      { ...project, linkedFolders },
    ],
  })
  const addBodies: unknown[] = []
  const removeBodies: unknown[] = []
  const listBodies: unknown[] = []
  const previewBodies: unknown[] = []
  let pickerCalls = 0
  server.use(
    http.get(`${origin}/api/workspaces`, () => HttpResponse.json(list())),
    http.get(`${origin}/api/sessions`, () => HttpResponse.json([])),
    http.post(`${origin}/api/workspaces/pick-folder`, () => {
      pickerCalls += 1
      return HttpResponse.json({ cancelled: false, folder: 'C:\\picked\\shared' })
    }),
    http.post(`${origin}/api/workspaces/w1/linked-folders`, async ({ request }) => {
      const body = (await request.json()) as { readonly folder: string; readonly expectedVersion: number }
      addBodies.push(body)
      linkedFolders = [
        {
          id: 'lf-1',
          folder: body.folder,
          name: 'shared',
          folderStatus: 'available',
          addedAt: '2026-12-31T00:00:00.000Z',
        },
      ]
      version = 5
      return HttpResponse.json(list())
    }),
    http.delete(`${origin}/api/workspaces/w1/linked-folders/lf-1`, async ({ request }) => {
      const body = (await request.json()) as { readonly expectedVersion: number }
      removeBodies.push(body)
      linkedFolders = []
      version = 6
      return HttpResponse.json(list())
    }),
    http.post(`${origin}/api/workspaces/w1/files/list`, async ({ request }) => {
      const body = (await request.json()) as { readonly path?: string; readonly linkedFolderId?: string }
      listBodies.push(body)
      if (body.linkedFolderId === 'lf-1')
        return HttpResponse.json({
          workspaceId: 'w1',
          path: body.path ?? '',
          entries: [{ path: 'notes.md', name: 'notes.md', kind: 'file' }],
          truncated: false,
        })
      return HttpResponse.json({
        workspaceId: 'w1',
        path: body.path ?? '',
        entries: [{ path: 'README.md', name: 'README.md', kind: 'file' }],
        truncated: false,
      })
    }),
    http.post(`${origin}/api/workspaces/w1/files/preview`, async ({ request }) => {
      const body = await request.json()
      previewBodies.push(body)
      return HttpResponse.json({
        workspaceId: 'w1',
        path: 'notes.md',
        kind: 'text',
        contentType: 'text/plain',
        text: 'Linked notes',
        truncated: false,
      })
    }),
  )
  render(
    <QueryClientProvider client={client()}>
      <MemoryRouter initialEntries={['/']}>
        <ToastProvider>
          <WorkspaceControls
            busy={false}
            chats={{
              open: { currentSessionId: undefined, locked: false, draftIds: [], onPage: false },
              onOpen: async () => true,
              onNewChat: async () => {},
            }}
          />
          <WorkspaceFileTree workspaceId="w1" />
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  const user = userEvent.setup()

  await user.click(await screen.findByRole('button', { name: linkedFoldersText.heading }))
  const dialog = await screen.findByRole('dialog', { name: linkedFoldersText.heading })
  await within(dialog).findByText(linkedFoldersText.empty)
  await user.click(within(dialog).getByRole('button', { name: linkedFoldersText.browse }))
  const pathInput = within(dialog).getByLabelText(linkedFoldersText.folderLabel)
  await waitFor(() => expect(pathInput).toHaveValue('C:\\picked\\shared'))
  expect(pickerCalls).toBe(1)
  await user.clear(pathInput)
  await user.type(pathInput, 'C:\\manual\\shared')
  await user.click(within(dialog).getByRole('button', { name: linkedFoldersText.add }))
  await waitFor(() => expect(addBodies).toEqual([{ folder: 'C:\\manual\\shared', expectedVersion: 4 }]))
  expect(await within(dialog).findByText('shared')).toBeVisible()
  expect(await within(dialog).findByText(linkedFoldersText.statuses.available ?? 'Available')).toBeVisible()
  await user.click(within(dialog).getByRole('button', { name: workspaceText.close }))

  const linkedRoot = await screen.findByRole('button', { name: 'shared' })
  await user.click(linkedRoot)
  await waitFor(() => expect(listBodies).toContainEqual({ linkedFolderId: 'lf-1' }))
  const file = await screen.findByRole('button', { name: 'notes.md' })
  await user.click(file)
  await waitFor(() => expect(previewBodies).toEqual([{ path: 'notes.md', linkedFolderId: 'lf-1' }]))
  const preview = await screen.findByRole('dialog', { name: workspaceFileText.previewTitle('notes.md') })
  expect(await within(preview).findByText('Linked notes')).toBeVisible()
  await user.click(within(preview).getByRole('button', { name: workspaceFileText.close }))

  await user.click(screen.getByRole('button', { name: linkedFoldersText.heading }))
  const removeDialog = await screen.findByRole('dialog', { name: linkedFoldersText.heading })
  await user.click(within(removeDialog).getByRole('button', { name: linkedFoldersText.removeLabel('shared') }))
  await waitFor(() => expect(removeBodies).toEqual([{ expectedVersion: 5 }]))
  await waitFor(() => expect(within(removeDialog).getByText(linkedFoldersText.empty)).toBeVisible())
})
