// Checks the workspace tree of the chat navigation: each workspace with its chats (UC-006), a new chat in a chosen
// workspace (UC-012), and the workspace changes (UC-013) with their dialogs.
// Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary. The chat screen is replaced by two functions
// that the tests pass in: open a chat, and start a chat.
// Run: corepack pnpm@11.28.5 test:web
// Expected values follow the chat list and workspace HTTP contract, BR-004, FR-048, FR-049, FR-053.b and UC-013.
import '@testing-library/jest-dom/vitest'
import type { WebSession } from '@deckagent/host-contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { configureApiClient } from '../../src/api/client.ts'
import { WorkspaceControls } from '../../src/components/workspace-controls.tsx'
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

const defaultWorkspace = { id: 'default', name: 'Default', folder: null, isDefault: true, folderStatus: 'none' }

const projectWorkspace = {
  id: 'w1',
  name: 'Project',
  folder: 'C:\\du-an',
  isDefault: false,
  folderStatus: 'available',
}

const twoWorkspaces = { selectedId: 'default', version: 4, workspaces: [defaultWorkspace, projectWorkspace] }

const chats = [
  chat('older', { updatedAt: '2026-11-01T00:00:00.000Z' }),
  chat('newer', { updatedAt: '2026-11-03T00:00:00.000Z' }),
  chat('empty', { messageCount: 0, title: undefined }),
  chat('other', { workspaceId: 'w1' }),
  chat('damaged', { readable: false }),
]

const server = setupServer(
  http.get(`${origin}/api/sessions`, () => HttpResponse.json(chats)),
  http.get(`${origin}/api/workspaces`, () => HttpResponse.json(twoWorkspaces)),
)

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  // jsdom has no modal dialog behavior; an open attribute is enough for these checks.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false
  }
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  document.body.replaceChildren()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

afterAll(() => server.close())

interface MountOptions {
  readonly busy?: boolean
  readonly open?: Partial<OpenChatState>
  /** What opening a chat reports. The chat screen reports false when it could not open the chat. */
  readonly opened?: boolean
}

function mount(options: MountOptions = {}) {
  configureApiClient({ origin, token: 'test-token' })
  const onOpen = vi.fn(async (_chat: WebSession) => options.opened ?? true)
  const onNewChat = vi.fn(async () => {})
  const open: OpenChatState = { currentSessionId: 'empty', locked: false, draftIds: [], onPage: false, ...options.open }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <WorkspaceControls busy={options.busy ?? false} chats={{ open, onOpen, onNewChat }} />
    </QueryClientProvider>,
  )
  return { onOpen, onNewChat }
}

/** The ids of the chats that the tree lists now, in the order of the page. */
function listedIds(): string[] {
  return [...document.querySelectorAll<HTMLElement>('[data-session-id]')].map(item => item.dataset.sessionId ?? '')
}

function workspaceRow(name: string): HTMLElement {
  return screen.getByRole('button', { name }).closest('[data-workspace-id]') as HTMLElement
}

/** Records each write to the workspace in use, and answers it as the Host does. */
function recordSelections(events: string[] = []) {
  const bodies: unknown[] = []
  server.use(
    http.put(`${origin}/api/workspaces/selected`, async ({ request }) => {
      const body = (await request.json()) as { id: string }
      bodies.push(body)
      events.push('select')
      return HttpResponse.json({ ...twoWorkspaces, selectedId: body.id, version: 5 })
    }),
  )
  return bodies
}

/** The menu button on the row of the workspace in use. Every row has one; it acts on the workspace of its row. */
function actionsOfInUse(): HTMLElement {
  const row = document.querySelector('[aria-current=location]')?.closest('[data-workspace-id]')
  const button = row?.querySelector<HTMLElement>('[data-part=actions]')
  if (!button) throw new Error('no actions button on the workspace in use')
  return button
}

async function inUseActions(): Promise<HTMLElement> {
  let button: HTMLElement | undefined
  await waitFor(() => {
    button = actionsOfInUse()
  })
  return button as HTMLElement
}

it('lists the chats of each workspace under it, newest first, and shows the workspace in use open and the others closed (UC-006 S1)', async () => {
  mount()
  const user = userEvent.setup()
  await waitFor(() => expect(listedIds()).toEqual(['newer', 'damaged', 'empty', 'older']))
  expect(screen.getByRole('button', { name: 'Hide the chats of Default' })).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('button', { name: 'Show the chats of Project' })).toHaveAttribute('aria-expanded', 'false')
  expect(document.querySelector('[data-session-id=empty]')).toHaveAttribute('aria-current', 'true')
  expect(document.querySelector('[data-session-id=empty] strong')).toHaveTextContent('New chat')
  expect(document.querySelector('[data-session-id=damaged] strong')).toHaveTextContent('Unreadable chat')
  expect(document.querySelector('[data-session-id=damaged]')).toHaveAttribute('data-unreadable', 'true')
  await user.click(screen.getByRole('button', { name: 'Show the chats of Project' }))
  expect(within(workspaceRow('Project')).getByText('other')).toBeInTheDocument()
  expect(within(workspaceRow('Default - default')).queryByText('other')).toBeNull()
})

it('says under a workspace that it has no chat yet, and has no row that starts a chat (UC-006.A1)', async () => {
  server.use(http.get(`${origin}/api/sessions`, () => HttpResponse.json([chat('other', { workspaceId: 'w1' })])))
  mount()
  const row = await screen.findByRole('button', { name: 'Default - default' })
  const own = row.closest('[data-workspace-id]') as HTMLElement
  await waitFor(() => expect(within(own).getByText('No chats yet.')).toBeInTheDocument())
  expect(document.querySelector('[data-action=new-chat]')).toBeNull()
})

it('hides an empty chat that is not open unless it holds draft text, and locks the chats while a chat opens (UC-003 A13)', async () => {
  mount({ open: { currentSessionId: 'newer', locked: true } })
  await waitFor(() => expect(listedIds()).toEqual(['newer', 'damaged', 'older']))
  for (const button of document.querySelectorAll('[data-session-id], [data-part=pick]')) expect(button).toBeDisabled()
  cleanup()
  document.body.replaceChildren()
  mount({ open: { currentSessionId: 'newer', draftIds: ['empty'] } })
  await waitFor(() => expect(listedIds()).toContain('empty'))
})

it('opens a chat of the workspace in use without choosing a workspace', async () => {
  const selections = recordSelections()
  const { onOpen } = mount()
  const user = userEvent.setup()
  await waitFor(() => expect(listedIds()).toContain('older'))
  await user.click(document.querySelector('[data-session-id=older]') as HTMLElement)
  expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'older' }))
  expect(selections).toEqual([])
})

it('makes the workspace of an opened chat the workspace in use, with the version it read (FR-049)', async () => {
  const selections = recordSelections()
  const { onOpen } = mount()
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Show the chats of Project' }))
  await user.click(document.querySelector('[data-session-id=other]') as HTMLElement)
  expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'other', workspaceId: 'w1' }))
  await waitFor(() => expect(selections).toEqual([{ id: 'w1', expectedVersion: 4 }]))
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Project' })).toHaveAttribute('aria-current', 'location'),
  )
  expect(screen.getByRole('button', { name: 'Default - default' })).not.toHaveAttribute('aria-current')
})

it('keeps the workspace in use when the chat did not open', async () => {
  const selections = recordSelections()
  const { onOpen } = mount({ opened: false })
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Show the chats of Project' }))
  await user.click(document.querySelector('[data-session-id=other]') as HTMLElement)
  await waitFor(() => expect(onOpen).toHaveBeenCalled())
  await new Promise(resolve => setTimeout(resolve, 50))
  expect(selections).toEqual([])
  expect(screen.getByRole('button', { name: 'Default - default' })).toHaveAttribute('aria-current', 'location')
})

it('opens the page of a workspace that is not in use: chooses the workspace first, then starts a chat in it (FR-053.b, FR-071.e)', async () => {
  const events: string[] = []
  const selections = recordSelections(events)
  const { onNewChat } = mount()
  onNewChat.mockImplementation(async () => {
    events.push('new chat')
  })
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Project' }))
  await waitFor(() => expect(events).toEqual(['select', 'new chat']))
  expect(selections).toEqual([{ id: 'w1', expectedVersion: 4 }])
})

it('opens no page and starts no chat when the Host refuses to choose the workspace', async () => {
  server.use(
    http.put(`${origin}/api/workspaces/selected`, () =>
      HttpResponse.json({ error: { code: 'WORKSPACES_STALE' } }, { status: 409 }),
    ),
  )
  const { onNewChat } = mount()
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Project' }))
  await waitFor(() =>
    expect(document.querySelector('.workspace-controls > [role=alert]')).toHaveTextContent(
      'The workspace list changed in a different place.',
    ),
  )
  expect(onNewChat).not.toHaveBeenCalled()
})

it('opens the page of the workspace in use without choosing a workspace', async () => {
  const selections = recordSelections()
  const { onNewChat } = mount()
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Default - default' }))
  await waitFor(() => expect(onNewChat).toHaveBeenCalledTimes(1))
  expect(selections).toEqual([])
})

it('opens and closes the chats of a workspace with its arrow, and the arrow does not change the workspace in use (FR-048.e)', async () => {
  const selections = recordSelections()
  const { onNewChat } = mount()
  const user = userEvent.setup()
  await waitFor(() => expect(listedIds()).toHaveLength(4))
  await user.click(screen.getByRole('button', { name: 'Hide the chats of Default' }))
  expect(listedIds()).toEqual([])
  await user.click(screen.getByRole('button', { name: 'Show the chats of Project' }))
  expect(listedIds()).toEqual(['other'])
  await user.click(screen.getByRole('button', { name: 'Show the chats of Default' }))
  expect(listedIds().toSorted()).toEqual(['damaged', 'empty', 'newer', 'older', 'other'])
  expect(screen.getByRole('button', { name: 'Default - default' })).toHaveAttribute('aria-current', 'location')
  expect(selections).toEqual([])
  expect(onNewChat).not.toHaveBeenCalled()
})

it('keeps the workspace of the open chat open when another workspace is chosen, so the chat stays in view (FR-071.e)', async () => {
  recordSelections()
  mount({ open: { currentSessionId: 'older' } })
  const user = userEvent.setup()
  await waitFor(() => expect(listedIds()).toContain('older'))
  await user.click(screen.getByRole('button', { name: 'Project' }))
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Project' })).toHaveAttribute('aria-current', 'location'),
  )
  expect(document.querySelector('[data-session-id=older]')).toHaveAttribute('aria-current', 'true')
  expect(within(workspaceRow('Project')).getByRole('button', { name: 'Hide the chats of Project' })).toBeInTheDocument()
})

it('marks the row of the workspace whose page is open, and leaves the new chat of that page out of the list', async () => {
  mount({ open: { currentSessionId: 'empty', onPage: true } })
  await waitFor(() => expect(listedIds()).toEqual(['newer', 'damaged', 'older']))
  expect(workspaceRow('Default - default')).toHaveAttribute('data-on-page', 'true')
  expect(workspaceRow('Project')).not.toHaveAttribute('data-on-page')
  cleanup()
  document.body.replaceChildren()
  mount({ open: { currentSessionId: 'older', onPage: false } })
  await waitFor(() => expect(listedIds()).toContain('older'))
  expect(workspaceRow('Default - default')).not.toHaveAttribute('data-on-page')
})

it('keeps the choice to open or close a workspace when the page loads again', async () => {
  mount()
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Show the chats of Project' }))
  cleanup()
  document.body.replaceChildren()
  mount()
  expect(await screen.findByRole('button', { name: 'Hide the chats of Project' })).toHaveAttribute(
    'aria-expanded',
    'true',
  )
})

it('shows the workspaces in one row and the chats of the workspace in use in another on a narrow screen', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: true,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }))
  const selections = recordSelections()
  const { onOpen, onNewChat } = mount()
  const user = userEvent.setup()
  expect(await screen.findByRole('button', { name: 'Default - default' })).toHaveAttribute('aria-current', 'location')
  await waitFor(() => expect(listedIds()).toEqual(['newer', 'damaged', 'empty', 'older']))
  expect(screen.queryByRole('button', { name: /^(Hide|Show) the chats of/ })).toBeNull()
  await user.click(document.querySelector('[data-session-id=older]') as HTMLElement)
  expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'older' }))
  await user.click(screen.getByRole('button', { name: 'Project' }))
  await waitFor(() => expect(selections).toEqual([{ id: 'w1', expectedVersion: 4 }]))
  await waitFor(() => expect(onNewChat).toHaveBeenCalledTimes(1))
})

it('locks the chats while a chat opens and the workspace controls while a request is open, each by its own rule', async () => {
  mount({ busy: true, open: { locked: true } })
  await screen.findByRole('button', { name: 'Default - default' })
  for (const button of screen.getAllByRole('button'))
    if (button.dataset.part !== 'toggle') expect(button).toBeDisabled()
  cleanup()
  document.body.replaceChildren()
  mount({ busy: true, open: { locked: false } })
  await waitFor(() => expect(listedIds()).toContain('older'))
  expect(actionsOfInUse()).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Add workspace' })).toBeDisabled()
  expect(document.querySelector('[data-session-id=older]')).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Default - default' })).toBeEnabled()
})

it('keeps a refused folder out of the list and says why in the dialog', async () => {
  server.use(
    http.post(`${origin}/api/workspaces`, () =>
      HttpResponse.json(
        { error: { code: 'WORKSPACE_FOLDER_REFUSED', detail: { reason: 'drive-root', allowInside: true } } },
        { status: 400 },
      ),
    ),
  )
  mount()
  const user = userEvent.setup()
  const add = await screen.findByRole('button', { name: 'Add workspace' })
  await waitFor(() => expect(add).toBeEnabled())
  await user.click(add)
  const dialog = document.querySelector('.workspace-dialog') as HTMLDialogElement
  expect(dialog.open).toBe(true)
  await user.type(within(dialog).getByLabelText('Folder path'), 'C:\\')
  await user.click(within(dialog).getByRole('button', { name: 'Add workspace' }))
  await waitFor(() =>
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'This folder cannot be a project folder: it is the root folder of a drive. You can select a folder inside it.',
    ),
  )
  expect(dialog.open).toBe(true)
})

it('closes the add dialog without a write when no folder is given (UC-013 A9)', async () => {
  const writes: string[] = []
  server.use(
    http.post(`${origin}/api/workspaces`, () => {
      writes.push('add')
      return HttpResponse.json(twoWorkspaces)
    }),
  )
  mount()
  const user = userEvent.setup()
  const add = await screen.findByRole('button', { name: 'Add workspace' })
  await waitFor(() => expect(add).toBeEnabled())
  await user.click(add)
  const dialog = document.querySelector('.workspace-dialog') as HTMLDialogElement
  await user.click(within(dialog).getByRole('button', { name: 'Add workspace' }))
  expect(dialog.open).toBe(false)
  expect(writes).toEqual([])
})

it('renames the workspace in use with the version it read and keeps the others', async () => {
  let body: unknown
  server.use(
    http.put(`${origin}/api/workspaces/default`, async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({
        ...twoWorkspaces,
        version: 5,
        workspaces: [{ ...defaultWorkspace, name: 'New name' }, projectWorkspace],
      })
    }),
  )
  mount()
  const user = userEvent.setup()
  await user.click(await inUseActions())
  await user.click(screen.getByRole('menuitem', { name: 'Rename' }))
  const dialog = document.querySelector('.workspace-dialog') as HTMLDialogElement
  const field = within(dialog).getByLabelText('Workspace name') as HTMLInputElement
  expect(field.value).toBe('Default')
  await user.clear(field)
  await user.type(field, 'New name')
  await user.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(body).toEqual({ name: 'New name', expectedVersion: 4 }))
  await waitFor(() => expect(dialog.open).toBe(false))
  expect(await screen.findByRole('button', { name: 'New name - default' })).toHaveAttribute('aria-current', 'location')
  expect(screen.getByRole('button', { name: 'Project' })).toBeInTheDocument()
})

it('lets the default workspace be renamed but not moved or removed (FR-072.c, FR-083.d)', async () => {
  mount()
  const user = userEvent.setup()
  await user.click(await inUseActions())
  expect(screen.getByRole('menuitem', { name: 'Rename' })).not.toHaveAttribute('aria-disabled')
  expect(screen.getByRole('menuitem', { name: 'Change folder' })).toHaveAttribute('aria-disabled', 'true')
  expect(screen.getByRole('menuitem', { name: 'Remove workspace' })).toHaveAttribute('aria-disabled', 'true')
  await user.click(screen.getByRole('menuitem', { name: 'Remove workspace' }))
  await user.click(screen.getByRole('menuitem', { name: 'Change folder' }))
  expect(document.querySelector('.workspace-dialog')).not.toHaveAttribute('open')
})

it('moves through the actions menu with the arrow keys and closes it on Escape, with the focus back on its button', async () => {
  server.use(http.get(`${origin}/api/workspaces`, () => HttpResponse.json({ ...twoWorkspaces, selectedId: 'w1' })))
  mount()
  const user = userEvent.setup()
  const actions = await inUseActions()
  await waitFor(() => expect(actions).toBeEnabled())
  await user.click(actions)
  expect(actions).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('menuitem', { name: 'Rename' })).toHaveFocus()
  await user.keyboard('{ArrowDown}')
  expect(screen.getByRole('menuitem', { name: 'Change folder' })).toHaveFocus()
  await user.keyboard('{ArrowDown}')
  expect(screen.getByRole('menuitem', { name: 'Remove workspace' })).toHaveFocus()
  await user.keyboard('{ArrowDown}')
  expect(screen.getByRole('menuitem', { name: 'Rename' })).toHaveFocus()
  await user.keyboard('{ArrowUp}')
  expect(screen.getByRole('menuitem', { name: 'Remove workspace' })).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(actions).toHaveAttribute('aria-expanded', 'false')
  expect(actions).toHaveFocus()
})

it('asks before it removes a workspace, and Cancel or Close sends no write (FR-073)', async () => {
  const writes: string[] = []
  server.use(
    http.get(`${origin}/api/workspaces`, () => HttpResponse.json({ ...twoWorkspaces, selectedId: 'w1' })),
    http.delete(`${origin}/api/workspaces/w1`, () => {
      writes.push('remove')
      return HttpResponse.json(twoWorkspaces)
    }),
  )
  mount()
  const user = userEvent.setup()
  const dialog = () => document.querySelector('.workspace-dialog') as HTMLDialogElement
  await user.click(await inUseActions())
  await user.click(screen.getByRole('menuitem', { name: 'Remove workspace' }))
  expect(dialog().open).toBe(true)
  expect(within(dialog()).getByRole('heading', { name: 'Remove workspace “Project”?' })).toBeInTheDocument()
  expect(dialog()).toHaveTextContent('DeckAgent keeps the project folder and all its files.')
  expect(dialog()).toHaveTextContent('move to the default workspace')
  await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
  expect(dialog().open).toBe(false)
  expect(writes).toEqual([])
  await user.click(actionsOfInUse())
  await user.click(screen.getByRole('menuitem', { name: 'Remove workspace' }))
  await user.click(within(dialog()).getByRole('button', { name: 'Close' }))
  expect(dialog().open).toBe(false)
  expect(writes).toEqual([])
})

it('reads the list again after a stale write and names the cause', async () => {
  let reads = 0
  server.use(
    http.get(`${origin}/api/workspaces`, () => {
      reads++
      return HttpResponse.json({ ...twoWorkspaces, selectedId: 'w1' })
    }),
    http.delete(`${origin}/api/workspaces/w1`, () =>
      HttpResponse.json({ error: { code: 'WORKSPACES_STALE' } }, { status: 409 }),
    ),
  )
  mount()
  const user = userEvent.setup()
  await user.click(await inUseActions())
  await user.click(screen.getByRole('menuitem', { name: 'Remove workspace' }))
  const dialog = document.querySelector('.workspace-dialog') as HTMLDialogElement
  await user.click(within(dialog).getByRole('button', { name: 'Remove workspace' }))
  await waitFor(() =>
    expect(within(dialog).getByRole('alert')).toHaveTextContent('The workspace list changed in a different place.'),
  )
  expect(dialog.open).toBe(true)
  await waitFor(() => expect(reads).toBe(2))
})

it('keeps the name in the remove question when the list refreshes under the dialog', async () => {
  let gone = false
  server.use(
    http.get(`${origin}/api/workspaces`, () =>
      HttpResponse.json(
        gone
          ? { ...twoWorkspaces, version: 6, workspaces: [defaultWorkspace] }
          : { ...twoWorkspaces, selectedId: 'w1' },
      ),
    ),
    http.delete(`${origin}/api/workspaces/w1`, () => {
      gone = true
      return HttpResponse.json({ error: { code: 'WORKSPACE_NOT_FOUND' } }, { status: 404 })
    }),
  )
  mount()
  const user = userEvent.setup()
  await user.click(await inUseActions())
  await user.click(screen.getByRole('menuitem', { name: 'Remove workspace' }))
  const dialog = document.querySelector('.workspace-dialog') as HTMLDialogElement
  await user.click(within(dialog).getByRole('button', { name: 'Remove workspace' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Project' })).toBeNull())
  expect(within(dialog).getByRole('alert')).toHaveTextContent('This workspace is no longer set up.')
  expect(within(dialog).getByRole('heading', { name: 'Remove workspace “Project”?' })).toBeInTheDocument()
})

it('names the workspace and the next step when its folder cannot be read, and opens the folder dialog (FR-074)', async () => {
  server.use(
    http.get(`${origin}/api/workspaces`, () =>
      HttpResponse.json({
        ...twoWorkspaces,
        selectedId: 'w1',
        workspaces: [defaultWorkspace, { ...projectWorkspace, folderStatus: 'unreadable' }],
      }),
    ),
  )
  mount()
  const user = userEvent.setup()
  expect(await screen.findByRole('button', { name: 'Project - check the folder' })).toHaveAttribute(
    'aria-current',
    'location',
  )
  const notice = document.querySelector('.workspace-notice') as HTMLElement
  expect(notice).toHaveTextContent('Workspace “Project”: DeckAgent cannot read the files of the project folder.')
  expect(notice).toHaveTextContent('Put the folder back, give read permission again, or select a different folder.')
  await user.click(within(notice).getByRole('button', { name: 'Change folder' }))
  const dialog = document.querySelector('.workspace-dialog') as HTMLDialogElement
  expect(dialog.open).toBe(true)
  expect((within(dialog).getByLabelText('Folder path') as HTMLInputElement).value).toBe('C:\\du-an')
})

it('takes over the folder now at the place of the project folder only when the user chooses it (FR-142)', async () => {
  let body: unknown
  server.use(
    http.get(`${origin}/api/workspaces`, () =>
      HttpResponse.json({
        ...twoWorkspaces,
        selectedId: 'w1',
        workspaces: [defaultWorkspace, { ...projectWorkspace, folderStatus: 'different-folder' }],
      }),
    ),
    http.put(`${origin}/api/workspaces/w1/folder`, async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ ...twoWorkspaces, selectedId: 'w1', version: 5 })
    }),
  )
  mount()
  const user = userEvent.setup()
  const notice = await waitFor(() => {
    const node = document.querySelector('.workspace-notice') as HTMLElement
    expect(node).toHaveTextContent('a different folder is now at the location of the project folder')
    return node
  })
  expect(body).toBeUndefined()
  await user.click(within(notice).getByRole('button', { name: 'Use this folder' }))
  await waitFor(() => expect(body).toEqual({ folder: 'C:\\du-an', expectedVersion: 4 }))
})

it('shows the first step only while the default workspace is the only workspace', async () => {
  const hint = 'Add a folder to keep the chats of a project together.'
  mount()
  await screen.findByRole('button', { name: 'Project' })
  expect(screen.getByText(hint)).not.toBeVisible()
  cleanup()
  document.body.replaceChildren()
  server.use(
    http.get(`${origin}/api/workspaces`, () => HttpResponse.json({ ...twoWorkspaces, workspaces: [defaultWorkspace] })),
  )
  mount()
  await screen.findByRole('button', { name: 'Default - default' })
  expect(screen.getByText(hint)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Add workspace' })).toBeEnabled()
})

it('opens the menu of a workspace that is not in use and renames that workspace, not the one in use', async () => {
  let path = ''
  let body: unknown
  server.use(
    http.put(`${origin}/api/workspaces/:id`, async ({ request, params }) => {
      path = String(params.id)
      body = await request.json()
      return HttpResponse.json({
        ...twoWorkspaces,
        version: 5,
        workspaces: [defaultWorkspace, { ...projectWorkspace, name: 'New project' }],
      })
    }),
  )
  mount()
  const user = userEvent.setup()
  const actions = await screen.findByRole('button', { name: 'Workspace actions: Project' })
  await user.click(actions)
  expect(actions).toHaveAttribute('aria-expanded', 'true')
  await user.click(screen.getByRole('menuitem', { name: 'Rename' }))
  const dialog = document.querySelector('.workspace-dialog') as HTMLDialogElement
  const field = within(dialog).getByLabelText('Workspace name') as HTMLInputElement
  expect(field.value).toBe('Project')
  await user.clear(field)
  await user.type(field, 'New project')
  await user.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(body).toEqual({ name: 'New project', expectedVersion: 4 }))
  expect(path).toBe('w1')
  // The workspace in use stays the workspace in use.
  expect(screen.getByRole('button', { name: 'Default - default' })).toHaveAttribute('aria-current', 'location')
})

it('marks a workspace whose folder cannot be read with a word beside the mark, not with color alone', async () => {
  server.use(
    http.get(`${origin}/api/workspaces`, () =>
      HttpResponse.json({
        ...twoWorkspaces,
        workspaces: [defaultWorkspace, { ...projectWorkspace, folderStatus: 'unreadable' }],
      }),
    ),
  )
  mount()
  const row = await screen.findByRole('button', { name: 'Project - check the folder' })
  expect(row).toHaveTextContent('Check folder')
  expect(screen.getByRole('button', { name: 'Default - default' })).not.toHaveTextContent('Check folder')
})

it('says in the remove question how many listed chats move to the default workspace', async () => {
  server.use(
    http.get(`${origin}/api/workspaces`, () => HttpResponse.json({ ...twoWorkspaces, selectedId: 'w1' })),
    http.get(`${origin}/api/sessions`, () =>
      HttpResponse.json([
        chat('a', { workspaceId: 'w1' }),
        chat('b', { workspaceId: 'w1' }),
        // An empty chat is in the count only when the list shows it.
        chat('empty', { workspaceId: 'w1', messageCount: 0 }),
        chat('old-empty', { workspaceId: 'w1', messageCount: 0, updatedAt: '2026-10-01T00:00:00.000Z' }),
        chat('c', { workspaceId: 'default' }),
      ]),
    ),
  )
  mount()
  const user = userEvent.setup()
  await user.click(await inUseActions())
  await user.click(screen.getByRole('menuitem', { name: 'Remove workspace' }))
  const dialog = document.querySelector('.workspace-dialog') as HTMLDialogElement
  // The count is the number of chats that the sidebar lists under the workspace.
  const listed = document.querySelectorAll('[data-workspace-id=w1] [data-session-id]').length
  expect(listed).toBeGreaterThanOrEqual(2)
  await waitFor(() => expect(dialog).toHaveTextContent(`${listed} chats move to the default workspace.`))
})

it('ties the error of the workspace dialog to its field', async () => {
  server.use(
    http.post(`${origin}/api/workspaces`, () =>
      HttpResponse.json(
        { error: { code: 'WORKSPACE_FOLDER_REFUSED', detail: { reason: 'drive-root', allowInside: true } } },
        { status: 400 },
      ),
    ),
  )
  mount()
  const user = userEvent.setup()
  const add = await screen.findByRole('button', { name: 'Add workspace' })
  await waitFor(() => expect(add).toBeEnabled())
  await user.click(add)
  const dialog = document.querySelector('.workspace-dialog') as HTMLDialogElement
  const field = within(dialog).getByLabelText('Folder path') as HTMLInputElement
  expect(field).toHaveAttribute('aria-invalid', 'false')
  await user.type(field, 'C:\\khong-co')
  await user.click(within(dialog).getByRole('button', { name: 'Add workspace' }))
  await waitFor(() => expect(field).toHaveAttribute('aria-invalid', 'true'))
  expect(field).toHaveAccessibleDescription(within(dialog).getByRole('alert').textContent ?? '')
})
