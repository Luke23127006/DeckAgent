// Checks the Wave 2 sidebar CRUD, FTS5 chat search, workspace rollup, native folder picker and delete UX, and the
// read-only workspace file tree with its preview dialog. Runs in Vitest and jsdom; MSW replaces only the Host HTTP
// boundary. The modal dialog shim gives showModal and close the HTML standard open state and close event.
// Run: pnpm --filter @deckagent/local-web exec vitest run --configLoader native tests/ui/sidebar-and-workspace-browser.test.tsx
import '@testing-library/jest-dom/vitest'
import type {
  ChatSearchResponse,
  PickFolderResponse,
  WebSession,
  WorkspaceList,
  WorkspaceView,
} from '@deckagent/host-contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { configureApiClient } from '../../src/api/client.ts'
import { SidebarChatSearch } from '../../src/components/chat-list.tsx'
import { ToastViewport } from '../../src/components/toast-viewport.tsx'
import { WorkspaceFileTree } from '../../src/components/workspace-file-tree.tsx'
import { WorkspaceControls } from '../../src/components/workspace-controls.tsx'
import { ConfirmDialogProvider } from '../../src/contexts/confirm-dialog-context.tsx'
import { ToastProvider } from '../../src/contexts/toast-context.tsx'
import type { OpenChatState } from '../../src/hooks/use-chats.ts'

const origin = 'http://localhost:4321'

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
    ...fields,
  }
}

const defaultWorkspace: WorkspaceView = {
  id: 'default',
  name: 'Default',
  folder: null,
  isDefault: true,
  folderStatus: 'none',
}

const projectWorkspace: WorkspaceView = {
  id: 'w1',
  name: 'Project',
  folder: 'C:\\du-an',
  isDefault: false,
  folderStatus: 'available',
}

const secondWorkspace: WorkspaceView = {
  id: 'w2',
  name: 'Research',
  folder: 'C:\\nghien-cuu',
  isDefault: false,
  folderStatus: 'available',
}

let workspaceList: WorkspaceList
let serverChats: WebSession[]
let patches: { readonly id: string; readonly body: Record<string, unknown> }[]
let pickerCalls: number

const server = setupServer(
  http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList)),
  http.get(`${origin}/api/sessions`, () => HttpResponse.json(serverChats)),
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
})

beforeEach(() => {
  configureApiClient({ origin, token: 'test-token' })
  workspaceList = {
    selectedId: 'default',
    version: 4,
    workspaces: [defaultWorkspace, projectWorkspace, secondWorkspace],
  }
  serverChats = [
    chat('chat-a', { title: 'Alpha', updatedAt: '2026-12-03T00:00:00.000Z' }),
    chat('chat-b', { title: 'Beta', updatedAt: '2026-12-02T00:00:00.000Z' }),
    chat('chat-active', {
      title: 'Active chat',
      activeRequestStatus: 'waiting_approval',
      activeRequestId: 'req-active',
      updatedAt: '2026-12-01T00:00:00.000Z',
    }),
    chat('other-chat', { title: 'Other', workspaceId: 'w1', updatedAt: '2026-11-30T00:00:00.000Z' }),
  ]
  patches = []
  pickerCalls = 0
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  document.body.replaceChildren()
  localStorage.clear()
  Reflect.deleteProperty(window.navigator, 'clipboard')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

afterAll(() => server.close())

function LocationProbe() {
  return <output data-testid="location">{useLocation().pathname}</output>
}

function renderWithProviders(ui: ReactNode, options: { readonly path?: string } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[options.path ?? '/']}>
        <ToastProvider>
          <ConfirmDialogProvider>
            {ui}
            <ToastViewport />
            <LocationProbe />
          </ConfirmDialogProvider>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function mountControls(options: { readonly open?: Partial<OpenChatState>; readonly busy?: boolean } = {}) {
  const open: OpenChatState = {
    currentSessionId: 'chat-a',
    locked: false,
    draftIds: [],
    onPage: false,
    ...options.open,
  }
  const onOpen = vi.fn(async (_chat: WebSession) => true)
  const onNewChat = vi.fn(async () => {})
  const view = renderWithProviders(
    <WorkspaceControls busy={options.busy ?? false} chats={{ open, onOpen, onNewChat }} />,
  )
  return { ...view, onOpen, onNewChat }
}

function installPatchHandler() {
  server.use(
    http.patch(`${origin}/api/sessions/:id`, async ({ request, params }) => {
      const id = String(params.id)
      const body = (await request.json()) as {
        title?: string
        pinned?: boolean
        archived?: boolean
        workspaceId?: string
      }
      patches.push({ id, body })
      const current = serverChats.find(item => item.sessionId === id)
      if (!current) return HttpResponse.json({ error: { code: 'SESSION_NOT_FOUND' } }, { status: 404 })
      const updated: WebSession = {
        ...current,
        ...(body.title === undefined ? {} : { title: body.title, titleSource: 'manual' as const }),
        ...(body.pinned === undefined ? {} : { pinnedAt: body.pinned ? '2026-12-20T00:00:00.000Z' : null }),
        ...(body.archived === undefined ? {} : { archivedAt: body.archived ? '2026-12-20T00:00:00.000Z' : null }),
        ...(body.workspaceId === undefined ? {} : { workspaceId: body.workspaceId }),
      }
      serverChats = serverChats.map(item => (item.sessionId === id ? updated : item))
      return HttpResponse.json(updated)
    }),
  )
}

function workspaceRow(id: string): HTMLElement {
  const row = document.querySelector<HTMLElement>(`[data-workspace-id="${id}"]`)
  if (!row) throw new Error(`no workspace row ${id}`)
  return row
}

it('renames a chat inline with Enter and cancels with Escape, then pins, archives and unarchives it', async () => {
  installPatchHandler()
  mountControls()
  const user = userEvent.setup()

  await user.click(await screen.findByRole('button', { name: 'Chat actions: Alpha' }))
  await user.click(screen.getByRole('menuitem', { name: 'Rename' }))
  const input = screen.getByLabelText('Chat name')
  expect(input).toHaveValue('Alpha')
  await user.clear(input)
  await user.type(input, 'Gamma{Enter}')
  await waitFor(() => expect(patches).toEqual([{ id: 'chat-a', body: { title: 'Gamma' } }]))
  await waitFor(() => expect(screen.queryByLabelText('Chat name')).toBeNull())
  expect(await screen.findByRole('button', { name: 'Chat actions: Gamma' })).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Chat actions: Beta' }))
  await user.click(screen.getByRole('menuitem', { name: 'Rename' }))
  const cancelled = screen.getByLabelText('Chat name')
  await user.type(cancelled, 'x{Escape}')
  await waitFor(() => expect(screen.queryByLabelText('Chat name')).toBeNull())
  expect(patches).toHaveLength(1)

  await user.click(screen.getByRole('button', { name: 'Chat actions: Gamma' }))
  await user.click(screen.getByRole('menuitem', { name: 'Pin' }))
  await waitFor(() => expect(patches.at(-1)).toEqual({ id: 'chat-a', body: { pinned: true } }))
  await waitFor(() => expect(screen.getByTestId('chat-pin-indicator')).toBeVisible())

  await user.click(screen.getByRole('button', { name: 'Chat actions: Beta' }))
  await user.click(screen.getByRole('menuitem', { name: 'Archive' }))
  await waitFor(() => expect(patches.at(-1)).toEqual({ id: 'chat-b', body: { archived: true } }))
  const archivedToggle = await screen.findByRole('button', { name: 'Archived (1)' })
  expect(screen.queryByRole('button', { name: 'Chat actions: Beta' })).toBeNull()
  await user.click(archivedToggle)
  expect(await screen.findByRole('button', { name: 'Chat actions: Beta' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Chat actions: Beta' }))
  await user.click(screen.getByRole('menuitem', { name: 'Unarchive' }))
  await waitFor(() => expect(patches.at(-1)).toEqual({ id: 'chat-b', body: { archived: false } }))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Archived (1)' })).toBeNull())
})

it('moves an idle chat to another workspace and blocks Move while a request is active', async () => {
  installPatchHandler()
  mountControls()
  const user = userEvent.setup()

  await user.click(await screen.findByRole('button', { name: 'Chat actions: Alpha' }))
  await user.click(screen.getByRole('menuitem', { name: 'Move to workspace' }))
  await user.click(screen.getByRole('menuitem', { name: 'Move to Project' }))
  await waitFor(() => expect(patches).toEqual([{ id: 'chat-a', body: { workspaceId: 'w1' } }]))

  await user.click(screen.getByRole('button', { name: 'Chat actions: Active chat' }))
  const move = screen.getByRole('menuitem', { name: 'Move to workspace' })
  expect(move).toBeDisabled()
  expect(move).toHaveAttribute('title', 'Stop the active request before moving this chat.')
})

it('opens a workspace folder in Explorer and copies its path with a toast', async () => {
  workspaceList = { ...workspaceList, selectedId: 'w1' }
  const reveals: string[] = []
  server.use(
    http.post(`${origin}/api/workspaces/:id/reveal`, ({ params }) => {
      reveals.push(String(params.id))
      return HttpResponse.json({ revealed: true })
    }),
  )
  mountControls()
  const user = userEvent.setup()
  const writeText = vi.fn(async (_value: string) => {})
  Object.defineProperty(window.navigator, 'clipboard', { value: { writeText }, configurable: true })

  const actions = await screen.findByRole('button', { name: 'Workspace actions: Project' })
  await user.click(actions)
  await user.click(screen.getByRole('menuitem', { name: 'Open in Explorer' }))
  await waitFor(() => expect(reveals).toEqual(['w1']))
  expect(await screen.findByText('Opened in Explorer')).toBeInTheDocument()

  await user.click(actions)
  await user.click(screen.getByRole('menuitem', { name: 'Copy path' }))
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('C:\\du-an'))
  expect(await screen.findByText('Path copied')).toBeInTheDocument()
})

it('deletes the open chat after ConfirmDialog and navigates home with a toast', async () => {
  const deletes: string[] = []
  server.use(
    http.delete(`${origin}/api/sessions/:id`, ({ params }) => {
      const id = String(params.id)
      deletes.push(id)
      serverChats = serverChats.filter(item => item.sessionId !== id)
      return HttpResponse.json({ deleted: true, sessionId: id })
    }),
  )
  const nativeConfirm = vi.spyOn(window, 'confirm')
  mountControls({ open: { currentSessionId: 'chat-a' } })
  const user = userEvent.setup()
  expect(screen.getByTestId('location')).toHaveTextContent('/')

  await user.click(await screen.findByRole('button', { name: 'Chat actions: Alpha' }))
  await user.click(screen.getByRole('menuitem', { name: 'Delete' }))
  const dialog = await screen.findByRole('dialog', { name: 'Delete chat “Alpha”?' })
  await user.click(within(dialog).getByRole('button', { name: 'Delete chat' }))
  await waitFor(() => expect(deletes).toEqual(['chat-a']))
  await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/'))
  expect(await screen.findByText('Chat “Alpha” deleted.')).toBeInTheDocument()
  expect(nativeConfirm).not.toHaveBeenCalled()
})

function SearchHarness(props: { readonly onOpen: (chat: WebSession) => void }) {
  const [query, setQuery] = useState('')
  return (
    <>
      <SidebarChatSearch query={query} onQueryChange={setQuery} locked={false} onOpen={props.onOpen} />
      {query.trim() === '' && (
        <WorkspaceControls
          busy={false}
          chats={{
            open: { currentSessionId: 'chat-a', locked: false, draftIds: [], onPage: false },
            onOpen: async () => true,
            onNewChat: async () => {},
          }}
        />
      )}
    </>
  )
}

it('searches chats through FTS5 with highlighted snippets and restores the tree when cleared', async () => {
  const response: ChatSearchResponse = {
    matches: [
      {
        sessionId: 'chat-b',
        title: 'Budget plan',
        workspaceId: 'default',
        updatedAt: '2026-12-02T00:00:00.000Z',
        snippets: [{ messageSequence: 2, text: 'The quarterly budget plan is ready' }],
      },
    ],
    total: 1,
  }
  const bodies: unknown[] = []
  server.use(
    http.post(`${origin}/api/sessions/search`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(response)
    }),
  )
  const onOpen = vi.fn()
  renderWithProviders(<SearchHarness onOpen={onOpen} />)
  const user = userEvent.setup()
  expect(await screen.findByRole('button', { name: 'Default - default' })).toBeInTheDocument()

  const input = screen.getByLabelText('Search chats')
  await user.type(input, 'budget')
  await waitFor(() => expect(bodies).toEqual([{ words: 'budget' }]))
  expect(await screen.findByText('Budget plan')).toBeInTheDocument()
  const mark = document.querySelector('mark')
  expect(mark).toHaveTextContent('budget')
  expect(screen.queryByRole('button', { name: 'Default - default' })).toBeNull()

  await user.clear(input)
  expect(await screen.findByRole('button', { name: 'Default - default' })).toBeInTheDocument()
  expect(screen.queryByText('Budget plan')).toBeNull()
})

it('shows a collapsed workspace rollup badge with waiting_approval priority over active', async () => {
  serverChats = [
    chat('active-chat', {
      title: 'Active',
      workspaceId: 'w1',
      activeRequestStatus: 'active',
      activeRequestId: 'req-active',
      queuedCount: 2,
    }),
    chat('approval-chat', {
      title: 'Approval',
      workspaceId: 'w1',
      activeRequestStatus: 'waiting_approval',
      activeRequestId: 'req-approval',
    }),
  ]
  workspaceList = { ...workspaceList, selectedId: 'default' }
  mountControls()
  await screen.findByRole('button', { name: 'Project' })
  const row = workspaceRow('w1')
  expect(within(row).getByRole('button', { name: 'Show the chats of Project' })).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  const badge = within(row).getByTestId('workspace-rollup-badge')
  expect(badge).toHaveAttribute('data-status', 'waiting_approval')
  expect(badge).toHaveTextContent('Waiting for approval')

  await userEvent.setup().click(within(row).getByRole('button', { name: 'Show the chats of Project' }))
  await waitFor(() => expect(within(row).queryByTestId('workspace-rollup-badge')).toBeNull())
  const approvalRow = row.querySelector<HTMLElement>('[data-session-id="approval-chat"]')
  const activeRow = row.querySelector<HTMLElement>('[data-session-id="active-chat"]')
  expect(within(approvalRow as HTMLElement).getByTestId('chat-waiting-indicator')).toHaveTextContent(
    'Waiting for approval',
  )
  expect(within(activeRow as HTMLElement).getByTestId('chat-queued-badge')).toHaveTextContent('2 queued')
})

it('fills the add workspace folder input with the native picker and a recent folder chip', async () => {
  workspaceList = {
    selectedId: 'default',
    version: 4,
    workspaces: [defaultWorkspace],
    recentFolders: [
      { folder: 'C:\\recent-one', name: 'Recent One', lastUsedAt: '2026-11-20T00:00:00.000Z' },
      { folder: 'C:\\recent-two', name: 'Recent Two', lastUsedAt: '2026-11-10T00:00:00.000Z' },
    ],
  }
  let pickerResult: PickFolderResponse = { cancelled: false, folder: 'C:\\picked\\folder' }
  const posts: unknown[] = []
  server.use(
    http.post(`${origin}/api/workspaces/pick-folder`, () => {
      pickerCalls += 1
      return HttpResponse.json(pickerResult)
    }),
    http.post(`${origin}/api/workspaces`, async ({ request }) => {
      posts.push(await request.json())
      return HttpResponse.json({ ...workspaceList, version: 5 })
    }),
  )
  mountControls()
  const user = userEvent.setup()
  const add = await screen.findByRole('button', { name: 'Add workspace' })
  await user.click(add)
  const dialog = document.querySelector('.workspace-dialog') as HTMLDialogElement
  expect(dialog.open).toBe(true)
  const field = within(dialog).getByLabelText('Folder path') as HTMLInputElement

  await user.click(within(dialog).getByRole('button', { name: /Browse folder/ }))
  await waitFor(() => expect(field.value).toBe('C:\\picked\\folder'))
  expect(pickerCalls).toBe(1)

  pickerResult = { cancelled: true }
  server.use(
    http.post(`${origin}/api/workspaces/pick-folder`, () =>
      HttpResponse.json({ error: { code: 'PICKER_BUSY' } }, { status: 409 }),
    ),
  )
  await user.click(within(dialog).getByRole('button', { name: /Browse folder/ }))
  expect(await screen.findByText('A folder picker is already open')).toBeInTheDocument()
  expect(field.value).toBe('C:\\picked\\folder')

  await user.click(within(dialog).getByRole('button', { name: 'Recent One' }))
  expect(field.value).toBe('C:\\recent-one')
  await user.click(within(dialog).getByRole('button', { name: 'Add workspace' }))
  await waitFor(() => expect(posts).toEqual([{ folder: 'C:\\recent-one', expectedVersion: 4 }]))
  await waitFor(() => expect(dialog.open).toBe(false))
})

it('deletes a workspace with chosen chat actions and links to the active chat on conflict', async () => {
  workspaceList = {
    selectedId: 'w1',
    version: 4,
    workspaces: [defaultWorkspace, projectWorkspace, secondWorkspace],
  }
  const deletes: Record<string, unknown>[] = []
  server.use(
    http.delete(`${origin}/api/workspaces/:id`, async ({ request, params }) => {
      const body = (await request.json()) as Record<string, unknown>
      deletes.push(body)
      if (body.chatAction === 'move-workspace')
        return HttpResponse.json(
          { error: { code: 'WORKSPACE_REQUEST_ACTIVE', detail: { activeSessionId: 'active-chat-1' } } },
          { status: 409 },
        )
      workspaceList = {
        ...workspaceList,
        version: 5,
        selectedId: 'default',
        workspaces: workspaceList.workspaces.filter(item => item.id !== String(params.id)),
      }
      return HttpResponse.json(workspaceList)
    }),
  )
  mountControls({ open: { currentSessionId: 'chat-a' } })
  const user = userEvent.setup()
  const actions = () => {
    const row = workspaceRow('w1')
    const button = row.querySelector<HTMLElement>('[data-part=actions]')
    if (!button) throw new Error('no workspace actions button')
    return button
  }
  await waitFor(() => expect(actions()).toBeEnabled())

  await user.click(actions())
  await user.click(screen.getByRole('menuitem', { name: 'Remove workspace' }))
  let dialog = document.querySelector('.workspace-dialog') as HTMLDialogElement
  expect(within(dialog).getByRole('radio', { name: 'Move chats to Default' })).toBeChecked()
  await user.click(within(dialog).getByRole('radio', { name: 'Move chats to another workspace' }))
  const select = within(dialog).getByLabelText('Target workspace')
  await user.selectOptions(select, 'w2')
  await user.click(within(dialog).getByRole('button', { name: 'Remove workspace' }))
  await waitFor(() =>
    expect(deletes.at(-1)).toEqual({
      expectedVersion: 4,
      chatAction: 'move-workspace',
      targetWorkspaceId: 'w2',
    }),
  )
  expect(
    await within(dialog).findByText(
      'A chat in this workspace has an active request. Stop the request, then try again.',
    ),
  ).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Open active chat' }))
  await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/chats/active-chat-1'))
  await waitFor(() => expect(dialog.open).toBe(false))

  await user.click(actions())
  await user.click(screen.getByRole('menuitem', { name: 'Remove workspace' }))
  dialog = document.querySelector('.workspace-dialog') as HTMLDialogElement
  await user.click(within(dialog).getByRole('radio', { name: /Delete chats permanently/ }))
  expect(within(dialog).getByText(/files on disk are NOT deleted/)).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Remove workspace' }))
  await waitFor(() => expect(deletes.at(-1)).toEqual({ expectedVersion: 4, chatAction: 'delete-chats' }))
  await waitFor(() => expect(dialog.open).toBe(false))
})

it('expands workspace files lazily, filters them, shows readByAgent and previews text and images read-only', async () => {
  const listBodies: unknown[] = []
  const searchBodies: unknown[] = []
  const previewBodies: unknown[] = []
  server.use(
    http.post(`${origin}/api/workspaces/w1/files/list`, async ({ request }) => {
      const body = (await request.json()) as { path?: string }
      listBodies.push(body)
      if (!body.path)
        return HttpResponse.json({
          workspaceId: 'w1',
          path: '',
          entries: [
            { path: 'src', name: 'src', kind: 'directory' },
            { path: 'README.md', name: 'README.md', kind: 'file', readByAgent: true },
            { path: 'logo.png', name: 'logo.png', kind: 'file' },
          ],
          truncated: false,
        })
      if (body.path === 'src')
        return HttpResponse.json({
          workspaceId: 'w1',
          path: 'src',
          entries: [{ path: 'src/main.ts', name: 'main.ts', kind: 'file', readByAgent: true }],
          truncated: false,
        })
      return HttpResponse.json({ workspaceId: 'w1', path: body.path, entries: [], truncated: false })
    }),
    http.post(`${origin}/api/workspaces/w1/files/search`, async ({ request }) => {
      searchBodies.push(await request.json())
      return HttpResponse.json({
        workspaceId: 'w1',
        entries: [{ path: 'src/main.ts', name: 'main.ts', kind: 'file', readByAgent: true }],
        truncated: false,
      })
    }),
    http.post(`${origin}/api/workspaces/w1/files/preview`, async ({ request }) => {
      const body = (await request.json()) as { path: string }
      previewBodies.push(body)
      if (body.path === 'logo.png')
        return HttpResponse.json({
          workspaceId: 'w1',
          path: body.path,
          kind: 'image',
          contentType: 'image/png',
          imageBase64: 'iVBORw0KGgo=',
          truncated: false,
        })
      return HttpResponse.json({
        workspaceId: 'w1',
        path: body.path,
        kind: 'text',
        contentType: 'text/plain',
        text: 'const answer = 42',
        truncated: true,
        omitted: ['big.bin', 'secret.env'],
      })
    }),
  )
  renderWithProviders(<WorkspaceFileTree workspaceId="w1" />)
  const user = userEvent.setup()
  const writeText = vi.fn(async (_value: string) => {})
  Object.defineProperty(window.navigator, 'clipboard', { value: { writeText }, configurable: true })

  expect(await screen.findByRole('button', { name: 'src' })).toBeInTheDocument()
  await waitFor(() => expect(listBodies).toEqual([{}]))
  const readme = document.querySelector<HTMLElement>('[data-file-entry="README.md"]')
  expect(readme).not.toBeNull()
  expect(within(readme as HTMLElement).getByTestId('agent-read-badge')).toHaveTextContent('Agent read')

  await user.click(screen.getByRole('button', { name: 'src' }))
  await waitFor(() => expect(listBodies).toEqual([{}, { path: 'src' }]))
  const main = await screen.findByRole('button', { name: /main\.ts/ })
  expect(within(main).getByTestId('agent-read-badge')).toHaveTextContent('Agent read')

  const filter = screen.getByLabelText('Filter workspace files')
  await user.type(filter, 'main')
  await waitFor(() => expect(searchBodies.at(-1)).toEqual({ query: 'main' }))
  const filtered = await screen.findByRole('button', { name: /main\.ts/ })
  await user.click(filtered)
  await waitFor(() => expect(previewBodies).toEqual([{ path: 'src/main.ts' }]))
  const textDialog = await screen.findByRole('dialog', { name: 'Preview main.ts' })
  expect(within(textDialog).getByText('Read-only preview')).toBeInTheDocument()
  expect(within(textDialog).getByTestId('workspace-file-preview-text')).toHaveTextContent('const answer = 42')
  expect(within(textDialog).getByText('The preview is truncated.')).toBeInTheDocument()
  expect(within(textDialog).getByText('Not shown: big.bin, secret.env')).toBeInTheDocument()
  expect(within(textDialog).queryByRole('textbox')).toBeNull()
  await user.click(within(textDialog).getByRole('button', { name: 'Copy' }))
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('const answer = 42'))
  expect(await screen.findByText('File content copied')).toBeInTheDocument()
  await user.click(within(textDialog).getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

  await user.clear(filter)
  const logo = await screen.findByRole('button', { name: 'logo.png' })
  await user.click(logo)
  const imageDialog = await screen.findByRole('dialog', { name: 'Preview logo.png' })
  const image = await within(imageDialog).findByTestId('workspace-file-preview-image')
  expect(image).toHaveAttribute('src', 'data:image/png;base64,iVBORw0KGgo=')
  expect(within(imageDialog).getByRole('button', { name: 'Close' })).toBeInTheDocument()
})
