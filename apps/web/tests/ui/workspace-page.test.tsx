// Checks the page of a workspace: the title with the folder, and the list of the chats below the composer (UC-006, UC-012).
// Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary; the date is fixed to 30 November 2026.
// Run: corepack pnpm@11.28.5 test:web
// Expected values follow the page that the user asked for: the chats newest first, each with the date of its last change,
// "Nov 3" for a date in this year and "Jun 15, 2025" for another year.
import '@testing-library/jest-dom/vitest'
import type { WebSession, WorkspaceView } from '@deckagent/host-contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { configureApiClient } from '../../src/api/client.ts'
import { WorkspaceRecents, WorkspaceTitle } from '../../src/components/workspace-page.tsx'
import type { OpenChatState } from '../../src/hooks/use-chats.ts'

const origin = 'http://localhost:4321'

function chat(sessionId: string, fields: Partial<WebSession> = {}): WebSession {
  return {
    sessionId,
    createdAt: '2026-11-01T12:00:00.000Z',
    updatedAt: '2026-11-01T12:00:00.000Z',
    messageCount: 1,
    selectable: true,
    workspaceId: 'w1',
    readable: true,
    title: sessionId,
    ...fields,
  }
}

const project: WorkspaceView = {
  id: 'w1',
  name: 'Q3 report',
  folder: 'D:\\Work\\Documents\\Truong\\HCMUS\\NamBon\\HocKyMot\\2026\\BaoCaoQuy3-ChoKhachHang',
  isDefault: false,
  folderStatus: 'available',
}

const defaultWorkspace: WorkspaceView = {
  id: 'default',
  name: 'Default',
  folder: null,
  isDefault: true,
  folderStatus: 'none',
}

const chats = [
  chat('budget', { title: 'Third-quarter budget', updatedAt: '2026-11-03T12:00:00.000Z' }),
  chat('plan', { title: 'Plan', updatedAt: '2026-11-20T12:00:00.000Z' }),
  chat('old', { title: 'From last year', updatedAt: '2025-06-15T12:00:00.000Z' }),
  chat('draft', { messageCount: 0, title: undefined, updatedAt: '2026-11-29T12:00:00.000Z' }),
  chat('damaged', { readable: false, updatedAt: '2026-11-10T12:00:00.000Z' }),
  chat('elsewhere', { workspaceId: 'default', title: 'Another chat' }),
]

const server = setupServer(http.get(`${origin}/api/sessions`, () => HttpResponse.json(chats)))

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-30T12:00:00.000Z'))
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  vi.useRealTimers()
})

afterAll(() => server.close())

function mountRecents(workspace: WorkspaceView, options: { locked?: boolean; open?: Partial<OpenChatState> } = {}) {
  configureApiClient({ origin, token: 'test-token' })
  const onOpen = vi.fn()
  const open: OpenChatState = { currentSessionId: 'draft', locked: false, draftIds: [], onPage: true, ...options.open }
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WorkspaceRecents workspace={workspace} open={open} locked={options.locked ?? false} onOpen={onOpen} />
    </QueryClientProvider>,
  )
  return { onOpen }
}

const recentIds = () =>
  [...document.querySelectorAll<HTMLElement>('[data-recent-id]')].map(item => item.dataset.recentId)

it('shows the name of the workspace, and its folder in a short form with the full path as the tooltip', () => {
  render(<WorkspaceTitle workspace={project} />)
  expect(screen.getByRole('heading', { level: 1, name: 'Q3 report' })).toBeInTheDocument()
  const folder = screen.getByText('D:\\…\\BaoCaoQuy3-ChoKhachHang')
  expect(folder.parentElement).toHaveAttribute(
    'title',
    'D:\\Work\\Documents\\Truong\\HCMUS\\NamBon\\HocKyMot\\2026\\BaoCaoQuy3-ChoKhachHang',
  )
})

it('shows a short folder in full', () => {
  render(<WorkspaceTitle workspace={{ ...project, folder: 'D:\\Work\\BaoCao' }} />)
  expect(screen.getByText('D:\\Work\\BaoCao')).toBeInTheDocument()
})

it('says that the default workspace has no project folder', () => {
  render(<WorkspaceTitle workspace={defaultWorkspace} />)
  expect(screen.getByRole('heading', { level: 1, name: 'Default' })).toBeInTheDocument()
  expect(screen.getByText('No project folder')).toBeInTheDocument()
})

it('lists the chats of the workspace newest first, each with the date of its last change, and leaves out the new chat of the page', async () => {
  mountRecents(project)
  await waitFor(() => expect(recentIds()).toEqual(['plan', 'damaged', 'budget', 'old']))
  const row = (id: string) => document.querySelector(`[data-recent-id=${id}]`) as HTMLElement
  expect(within(row('plan')).getByText('Nov 20')).toBeInTheDocument()
  expect(within(row('budget')).getByText('Nov 3')).toBeInTheDocument()
  expect(within(row('old')).getByText('Jun 15, 2025')).toBeInTheDocument()
  expect(within(row('damaged')).getByText('Unreadable chat')).toBeInTheDocument()
  expect(row('damaged')).toHaveAttribute('data-unreadable', 'true')
  expect(screen.getByRole('heading', { name: 'Recents' })).toBeInTheDocument()
})

it('opens the chat that the user presses', async () => {
  const { onOpen } = mountRecents(project)
  await waitFor(() => expect(recentIds()).toHaveLength(4))
  await userEvent
    .setup({ advanceTimers: vi.advanceTimersByTime })
    .click(document.querySelector('[data-recent-id=budget]') as HTMLElement)
  expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'budget' }))
})

it('says that a workspace has no chat yet', async () => {
  mountRecents({ ...project, id: 'empty-workspace' })
  expect(await screen.findByText('No chats yet.')).toBeInTheDocument()
  expect(recentIds()).toEqual([])
})

it('locks every chat while a chat opens', async () => {
  mountRecents(project, { locked: true })
  await waitFor(() => expect(recentIds()).toHaveLength(4))
  for (const item of document.querySelectorAll('[data-recent-id]')) expect(item).toBeDisabled()
})
