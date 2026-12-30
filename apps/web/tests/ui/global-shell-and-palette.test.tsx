// What this file checks: the global shell primitives and flows: ConfirmDialog without window.confirm, ToastProvider
// and ToastViewport with the missing-chat toast, HostConnectionBanner reconnect/auth states, run notifications and
// document.title transitions, the Cmd/Ctrl+K command palette with IME guard and keyboard navigation, and the
// Keyboard shortcuts dialog plus AccountMenu menuitem keyboard navigation.
// Environment: Vitest with jsdom and Testing Library. MSW replaces only the Host HTTP boundary. jsdom has no modal
// dialog methods, so the shims give showModal and close the HTML standard open state and close event.
// How to run: corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/ui/global-shell-and-palette.test.tsx
// Expected result: every case passes, and no test calls window.confirm.
import '@testing-library/jest-dom/vitest'
import type { ChatSearchResponse, WebPreferences, WebSession, WorkspaceList } from '@deckagent/host-contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { chatsKeys } from '../../src/api/chats.ts'
import { configureApiClient } from '../../src/api/client.ts'
import { HostConnectionBanner } from '../../src/components/host-connection-banner.tsx'
import { ToastViewport } from '../../src/components/toast-viewport.tsx'
import { ConfirmDialogProvider, useConfirmDialog } from '../../src/contexts/confirm-dialog-context.tsx'
import { ToastProvider, useToast } from '../../src/contexts/toast-context.tsx'
import { useChangeFeed } from '../../src/hooks/use-change-feed.ts'
import { SHORTCUT_REGISTRY } from '../../src/hooks/use-global-shortcuts.ts'
import { requestNotificationPermissionOnce, useRunNotifications } from '../../src/hooks/use-run-notifications.ts'
import { SettingsDialog } from '../../src/pages/settings/settings-page.tsx'
import { AppRoutes } from '../../src/routes.tsx'
import { shortcutsText } from '../../src/text.ts'

const origin = 'http://127.0.0.1:4321'

const emptySettings = {
  providers: [],
  builtIns: [],
  providersVersion: 0,
  preferencesVersion: 0,
  persistentKeys: true,
  runtime: { available: true },
}

function workspace(id: string, name: string, fields: Record<string, unknown> = {}) {
  return {
    id,
    name,
    folder: null,
    isDefault: id === 'default',
    folderStatus: 'none',
    ...fields,
  }
}

function workspaceList(selectedId = 'default', workspaces = [workspace('default', 'Default')]): WorkspaceList {
  return { workspaces, selectedId, version: 4 }
}

function chat(sessionId: string, fields: Partial<WebSession> = {}): WebSession {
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
    title: sessionId,
    ...fields,
  }
}

function changeStream(request: Request): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      request.signal.addEventListener('abort', () => {
        try {
          controller.close()
        } catch {
          /* Stream already closed. */
        }
      })
    },
  })
}

const server = setupServer(
  http.get(`${origin}/api/settings`, () => HttpResponse.json(emptySettings)),
  http.get(`${origin}/api/preferences`, () =>
    HttpResponse.json({ theme: 'light', background: 'none', version: 1 } satisfies WebPreferences),
  ),
  http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList())),
  http.get(`${origin}/api/sessions`, () => HttpResponse.json([])),
  http.get(
    `${origin}/api/changes`,
    ({ request }) => new HttpResponse(changeStream(request), { headers: { 'content-type': 'text/event-stream' } }),
  ),
  http.get(
    `${origin}/api/sessions/:id/changes`,
    ({ request }) => new HttpResponse(changeStream(request), { headers: { 'content-type': 'text/event-stream' } }),
  ),
  http.get(`${origin}/api/sessions/:id/history`, () => HttpResponse.json([])),
  http.get(`${origin}/api/sessions/:id/requests`, () => HttpResponse.json([])),
  http.get(`${origin}/api/sessions/:id/activities`, () => HttpResponse.json([])),
  http.get(`${origin}/api/sessions/:id/draft`, ({ params }) =>
    HttpResponse.json({ sessionId: String(params.id), text: '', revision: 0, attachments: [] }),
  ),
  http.get(`${origin}/api/sessions/:id/brief`, ({ params }) =>
    HttpResponse.json({ sessionId: String(params.id), brief: null, version: 0 }),
  ),
  http.get(`${origin}/api/sessions/:id/outlines`, ({ params }) =>
    HttpResponse.json({ sessionId: String(params.id), version: 0, proposals: [] }),
  ),
  http.get(`${origin}/api/sessions/:id/deck`, ({ params }) =>
    HttpResponse.json({ sessionId: String(params.id), revision: 0, slides: [] }),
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
  configureApiClient({ origin, token: 'shell-token' })
  document.title = 'DeckAgent'
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  Reflect.deleteProperty(document, 'hidden')
  document.title = 'DeckAgent'
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

afterAll(() => server.close())

function renderWithClient(ui: ReactNode, options: { readonly path?: string; readonly state?: unknown } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter
        initialEntries={[
          { pathname: options.path ?? '/', ...(options.state === undefined ? {} : { state: options.state }) },
        ]}
      >
        {ui}
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function ConfirmHarness() {
  const { confirm } = useConfirmDialog()
  const [result, setResult] = useState('')
  return (
    <>
      <button
        type="button"
        onClick={() => {
          void confirm({
            title: 'Delete item?',
            description: 'This removes the item.',
            confirmLabel: 'Delete',
            destructive: true,
          }).then(value => setResult(String(value)))
        }}
      >
        Ask
      </button>
      <output data-testid="result">{result}</output>
    </>
  )
}

function FeedHarness() {
  const feed = useChangeFeed({ retryBaseMs: 10, retryMaxMs: 20 })
  return (
    <HostConnectionBanner connectionState={feed.connectionState} attempt={feed.attempt} onReconnect={feed.reconnect} />
  )
}

function NotificationsHarness() {
  useRunNotifications()
  const location = useLocation()
  return <div data-testid="location">{location.pathname}</div>
}

describe('ConfirmDialog', () => {
  it('resolves confirm and cancel without calling window.confirm', async () => {
    const nativeConfirm = vi.spyOn(window, 'confirm')
    const user = userEvent.setup()
    renderWithClient(
      <ConfirmDialogProvider>
        <ConfirmHarness />
      </ConfirmDialogProvider>,
    )

    await user.click(screen.getByRole('button', { name: 'Ask' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete item?' })
    expect(within(dialog).getByText('This removes the item.')).toBeVisible()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.getByTestId('result')).toHaveTextContent('false'))

    await user.click(screen.getByRole('button', { name: 'Ask' }))
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Delete item?' })).getByRole('button', { name: 'Delete' }),
    )
    await waitFor(() => expect(screen.getByTestId('result')).toHaveTextContent('true'))

    await user.click(screen.getByRole('button', { name: 'Ask' }))
    await screen.findByRole('dialog', { name: 'Delete item?' })
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.getByTestId('result')).toHaveTextContent('false'))
    expect(nativeConfirm).not.toHaveBeenCalled()
  })

  it('uses the ConfirmDialog for the provider delete in the settings dialog', async () => {
    const river = {
      id: 'river',
      displayName: 'River',
      protocol: 'chat-completions',
      baseUrl: 'https://example.com/v1',
      models: ['old'],
      hasKey: true,
      keyAvailable: true,
      builtIn: false,
    }
    let deleted: unknown
    server.use(
      http.get(`${origin}/api/settings`, () => HttpResponse.json({ ...emptySettings, providers: [river] })),
      http.delete(`${origin}/api/providers/river`, async ({ request }) => {
        deleted = await request.json()
        return HttpResponse.json({ saved: true })
      }),
    )
    const nativeConfirm = vi.spyOn(window, 'confirm')
    const user = userEvent.setup()
    renderWithClient(<SettingsDialog />, { path: '/settings' })
    await screen.findByRole('heading', { name: 'River' })
    await user.click(screen.getByRole('button', { name: 'Delete configuration' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete this provider?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete provider' }))
    await waitFor(() => expect(deleted).toEqual({ expectedVersion: 0 }))
    expect(nativeConfirm).not.toHaveBeenCalled()
  })
})

describe('ToastProvider and ToastViewport', () => {
  it('shows an accessible toast, runs its action and dismisses it', async () => {
    const action = vi.fn()
    function ActionHarness() {
      const toast = useToast()
      return (
        <button
          type="button"
          onClick={() => toast.push({ kind: 'success', title: 'Done', action: { label: 'Open', onClick: action } })}
        >
          Push
        </button>
      )
    }
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <ActionHarness />
        <ToastViewport />
      </ToastProvider>,
    )
    await user.click(screen.getByRole('button', { name: 'Push' }))
    const toast = await screen.findByRole('status')
    expect(toast).toHaveTextContent('Done')
    const viewport = document.querySelector('[data-slot="toast-viewport"]')
    expect(viewport?.contains(toast)).toBe(true)
    await user.click(within(toast).getByRole('button', { name: 'Open' }))
    expect(action).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())

    await user.click(screen.getByRole('button', { name: 'Push' }))
    const second = await screen.findByRole('status')
    await user.click(within(second).getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
  })

  it('shows the missing-chat notice as a toast outside the h-dvh layout', async () => {
    renderWithClient(<AppRoutes />, { path: '/', state: { missingChat: true } })
    const text = 'This chat does not exist. The main screen is open now.'
    const toast = await screen.findByText(text)
    const viewport = document.querySelector('[data-slot="toast-viewport"]')
    expect(viewport).toContainElement(toast)
    const heightNode = document.querySelector('.h-dvh')
    expect(heightNode?.contains(viewport)).toBe(false)
  })
})

describe('HostConnectionBanner', () => {
  it('shows Reconnect while reconnecting and hides after a successful stream', async () => {
    let requests = 0
    let mode: 'fail' | 'stream' | 'auth' = 'fail'
    server.use(
      http.get(`${origin}/api/changes`, ({ request }) => {
        requests += 1
        if (mode === 'auth') return new HttpResponse(null, { status: 401 })
        if (mode === 'fail') return new HttpResponse(null, { status: 500 })
        const encoder = new TextEncoder()
        return new HttpResponse(
          new ReadableStream({
            start(controller) {
              controller.enqueue(
                encoder.encode('event: change\ndata: {"topic":"workspaces","key":"host","version":2}\n\n'),
              )
              request.signal.addEventListener('abort', () => {
                try {
                  controller.close()
                } catch {
                  /* Stream already closed. */
                }
              })
            },
          }),
          { headers: { 'content-type': 'text/event-stream' } },
        )
      }),
    )
    const rendered = renderWithClient(<FeedHarness />)
    const reconnect = await screen.findByRole('button', { name: 'Reconnect' }, { timeout: 2000 })
    expect(screen.getByRole('status')).toHaveTextContent('Reconnecting to DeckAgent')
    const before = requests
    mode = 'stream'
    fireEvent.click(reconnect)
    await waitFor(() => expect(requests).toBeGreaterThan(before))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Reconnect' })).toBeNull())
    expect(document.querySelector('[data-slot="host-connection-banner"]')).toBeNull()
    rendered.unmount()

    mode = 'auth'
    renderWithClient(<FeedHarness />)
    const alert = await screen.findByRole('alert', {}, { timeout: 2000 })
    expect(alert).toHaveTextContent('This connection is no longer valid')
    expect(screen.queryByRole('button', { name: 'Reconnect' })).toBeNull()
  })
})

describe('useRunNotifications', () => {
  it('updates document.title and fires notifications with click-to-navigate', async () => {
    let audioContexts = 0
    class FakeAudioContext {
      currentTime = 0
      destination = {}

      createOscillator() {
        return {
          type: 'sine',
          frequency: { value: 0 },
          connect() {},
          start() {},
          stop() {},
        }
      }

      createGain() {
        return {
          gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
          connect() {},
        }
      }

      constructor() {
        audioContexts += 1
      }
    }
    class FakeNotification {
      static permission: NotificationPermission = 'default'
      static requestPermission = vi.fn(async () => 'granted' as NotificationPermission)
      static instances: FakeNotification[] = []
      onclick: (() => void) | null = null
      readonly title: string
      readonly options: NotificationOptions | undefined

      constructor(title: string, options?: NotificationOptions) {
        this.title = title
        this.options = options
        FakeNotification.instances.push(this)
      }
    }
    vi.stubGlobal('Notification', FakeNotification)
    vi.stubGlobal('AudioContext', FakeAudioContext)
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {})
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    client.setQueryData<WebPreferences>(['preferences'], {
      theme: 'light',
      background: 'none',
      version: 1,
      notifications: { desktop: true, sound: true },
    })
    client.setQueryData<readonly WebSession[]>(chatsKeys.list, [
      chat('chat-1', { title: 'Water plan', activeRequestStatus: 'active' }),
    ])

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/chats/other-chat']}>
          <NotificationsHarness />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    await waitFor(() => expect(document.title).toBe('Working… · DeckAgent'))
    requestNotificationPermissionOnce()
    requestNotificationPermissionOnce()
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1)
    FakeNotification.permission = 'granted'

    act(() => {
      client.setQueryData<readonly WebSession[]>(chatsKeys.list, [
        chat('chat-1', { title: 'Water plan', activeRequestStatus: 'waiting_approval' }),
      ])
    })
    await waitFor(() => expect(document.title).toBe('Needs approval · DeckAgent'))
    expect(FakeNotification.instances).toHaveLength(1)
    expect(FakeNotification.instances[0]?.title).toBe('Needs approval')
    expect(FakeNotification.instances[0]?.options?.body).toContain('Water plan')
    expect(audioContexts).toBeGreaterThan(0)
    FakeNotification.instances[0]?.onclick?.()
    expect(focus).toHaveBeenCalled()
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/chats/chat-1'))

    act(() => {
      client.setQueryData<readonly WebSession[]>(chatsKeys.list, [chat('chat-1', { title: 'Water plan' })])
    })
    await waitFor(() => expect(document.title).toBe('DeckAgent'))
    expect(FakeNotification.instances).toHaveLength(2)
    expect(FakeNotification.instances[1]?.title).toBe('Request finished')
  })
})

describe('CommandPalette', () => {
  it('opens with Ctrl+K, guards IME, searches chats and executes workspace and command items', async () => {
    const workspaces = workspaceList('default', [
      workspace('default', 'Default'),
      workspace('w1', 'Water studio', { folder: 'C:\\water' }),
    ])
    const searchBodies: unknown[] = []
    let selectedBody: unknown
    server.use(
      http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaces)),
      http.get(`${origin}/api/sessions`, () =>
        HttpResponse.json([chat('chat-2', { title: 'Water plan', workspaceId: 'w1' })]),
      ),
      http.put(`${origin}/api/workspaces/selected`, async ({ request }) => {
        selectedBody = await request.json()
        return HttpResponse.json({ ...workspaces, selectedId: 'w1', version: 5 })
      }),
      http.post(`${origin}/api/sessions/search`, async ({ request }) => {
        const body = await request.json()
        searchBodies.push(body)
        const response: ChatSearchResponse = {
          matches: [
            {
              sessionId: 'chat-2',
              title: 'Water plan',
              workspaceId: 'w1',
              updatedAt: '2026-11-27T00:00:00.000Z',
              snippets: [{ messageSequence: 1, text: 'Bring water to the table' }],
            },
          ],
          total: 1,
        }
        return HttpResponse.json(response)
      }),
    )
    const user = userEvent.setup()
    renderWithClient(<AppRoutes />)

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true, keyCode: 229 })
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true, isComposing: true })
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const dialog = await screen.findByRole('dialog', { name: 'Command palette' })
    const input = within(dialog).getByRole('combobox', { name: 'Command palette' })
    await waitFor(() => expect(input).toHaveFocus())
    expect(within(dialog).getByText('New chat')).toBeVisible()
    expect(within(dialog).getByText('Export diagnostics')).toBeVisible()

    await user.type(input, 'water')
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 })
    expect(screen.getByRole('dialog', { name: 'Command palette' })).toBeVisible()
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(screen.getByRole('dialog', { name: 'Command palette' })).toBeVisible()
    expect(selectedBody).toBeUndefined()

    await waitFor(() => expect(searchBodies).toEqual([{ words: 'water' }]))
    const snippet = await screen.findByText('Bring water to the table')
    expect(snippet).toBeVisible()
    const workspaceOption = within(dialog).getByRole('option', { name: /Switch to Water studio/ })
    expect(workspaceOption).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowDown}')
    expect(within(dialog).getByRole('option', { name: /Open Water plan/ })).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowUp}')
    expect(workspaceOption).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(selectedBody).toEqual({ id: 'w1', expectedVersion: 4 }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull())

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const again = await screen.findByRole('dialog', { name: 'Command palette' })
    const search = within(again).getByRole('combobox', { name: 'Command palette' })
    await user.type(search, 'Open Settings')
    await user.click(within(again).getByRole('option', { name: 'Open Settings' }))
    await waitFor(() => expect(document.querySelector('dialog.settings-dialog[open]')).not.toBeNull())
  })

  it('closes with Escape', async () => {
    renderWithClient(<AppRoutes />)
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const dialog = await screen.findByRole('dialog', { name: 'Command palette' })
    const input = within(dialog).getByRole('combobox', { name: 'Command palette' })
    await waitFor(() => expect(input).toHaveFocus())
    await userEvent.setup().keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull())
  })
})

describe('Shortcuts and AccountMenu', () => {
  it('navigates AccountMenu menuitems with arrow keys and lists every registry shortcut', async () => {
    const user = userEvent.setup()
    renderWithClient(<AppRoutes />)
    const trigger = await screen.findByRole('button', { name: 'Settings' })
    await user.click(trigger)
    const menu = screen.getByRole('menu', { name: 'Settings and tools' })
    expect(menu).toBeVisible()
    const items = within(menu).getAllByRole('menuitem')
    expect(items.map(item => item.textContent)).toEqual([
      'General settings',
      'Models & Runtimes',
      'About & Diagnostics',
      'Keyboard shortcuts',
      'Connect again / read history',
    ])
    await waitFor(() => expect(items[0]).toHaveFocus())
    await user.keyboard('{ArrowDown}')
    expect(items[1]).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(items[2]).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(items[1]).toHaveFocus()
    await user.click(items[3])
    const dialog = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })
    const terms = within(dialog).getAllByRole('term')
    expect(terms).toHaveLength(SHORTCUT_REGISTRY.length)
    const termText = terms.map(term => term.textContent)
    expect(termText).toContain('Control or Command plus KCtrl+K')
    expect(termText).toContain('Control or Command plus SCtrl+S')
    expect(within(dialog).getByText(shortcutsText.registry.commandPalette.action)).toBeVisible()
    expect(within(dialog).getByText(shortcutsText.registry.saveDeck.action)).toBeVisible()
  })

  it('opens the shortcuts dialog from the question mark key when focus is not in a field', async () => {
    const user = userEvent.setup()
    renderWithClient(<AppRoutes />)
    await screen.findByRole('button', { name: 'Settings' })
    const textarea = screen.getByLabelText('Request text')
    fireEvent.keyDown(textarea, { key: '?', shiftKey: true })
    expect(screen.queryByRole('dialog', { name: 'Keyboard shortcuts' })).toBeNull()
    fireEvent.keyDown(document.body, { key: '?', shiftKey: true })
    await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Keyboard shortcuts' })).toBeNull())
  })
})
