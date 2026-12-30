// What this file checks: the Keyboard shortcuts item of the Settings menu opens a dialog that lists the shortcuts of
// the app (each key with what it does), and the Close button and the close mark close it with the focus back on the
// Settings button.
// Environment: Vitest with jsdom and Testing Library. MSW replaces the Host HTTP API; there is no real Host, no fake
// clock and no browser. jsdom has no dialog element methods, so beforeAll gives showModal and close the open state and
// the close event of the HTML standard. Escape is handled by the browser itself, so it is checked in a real browser, not
// here.
// Break-once: with the menu item changed to open nothing, both tests failed (no dialog opened). With the close shim
// changed to leave `open` true, the second test failed at the check that the dialog is closed. With each change
// removed, both passed.
// How to run: corepack pnpm@11.28.5 test:web
// Expected result: both tests pass. The expected texts are the five shortcuts of the ticket that added the dialog.
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { MemoryRouter } from 'react-router'
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest'
import { configureApiClient } from '../../src/api/client.ts'
import { AppRoutes } from '../../src/routes.tsx'

const ORIGIN = 'http://127.0.0.1:4321'

const emptyChat = {
  sessionId: 'chat-1',
  workspaceId: 'default',
  createdAt: '2026-11-27T00:00:00.000Z',
  updatedAt: '2026-11-27T00:00:00.000Z',
  messageCount: 0,
  readable: true,
  selectable: false,
  hasSlides: false,
  hasDraft: false,
}

const server = setupServer(
  http.get(`${ORIGIN}/api/settings`, () =>
    HttpResponse.json({
      providers: [],
      providersVersion: 0,
      preferencesVersion: 0,
      persistentKeys: false,
      builtIns: [],
      runtime: { available: false },
    }),
  ),
  http.get(`${ORIGIN}/api/workspaces`, () =>
    HttpResponse.json({
      workspaces: [{ id: 'default', name: 'Default', folder: null, isDefault: true, folderStatus: 'none' }],
      selectedId: 'default',
      version: 0,
    }),
  ),
  http.get(`${ORIGIN}/api/sessions`, () => HttpResponse.json([])),
  http.post(`${ORIGIN}/api/sessions`, () => HttpResponse.json(emptyChat)),
  http.get(`${ORIGIN}/api/sessions/:id/history`, () => HttpResponse.json([])),
  http.get(`${ORIGIN}/api/sessions/:id/requests`, () => HttpResponse.json([])),
  http.get(`${ORIGIN}/api/sessions/:id/activities`, () => HttpResponse.json([])),
  http.get(`${ORIGIN}/api/sessions/:id/draft`, ({ params }) =>
    HttpResponse.json({ sessionId: String(params.id), text: '', revision: 0, attachments: [] }),
  ),
  http.get(`${ORIGIN}/api/sessions/:id/brief`, ({ params }) =>
    HttpResponse.json({ sessionId: String(params.id), brief: null, version: 0 }),
  ),
  http.get(`${ORIGIN}/api/sessions/:id/outlines`, ({ params }) =>
    HttpResponse.json({ sessionId: String(params.id), version: 0, proposals: [] }),
  ),
  http.get(`${ORIGIN}/api/sessions/:id/deck`, ({ params }) =>
    HttpResponse.json({ sessionId: String(params.id), revision: 0, slides: [] }),
  ),
  http.get(`${ORIGIN}/api/preferences`, () => HttpResponse.json({ theme: 'system', background: 'none', version: 0 })),
  http.get(`${ORIGIN}/api/changes`, () => new HttpResponse(null, { status: 401 })),
  http.get(`${ORIGIN}/api/sessions/:id/changes`, () => new HttpResponse(null, { status: 401 })),
)

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'bypass' })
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
})

afterAll(() => server.close())

/** Renders the home screen and opens the keyboard shortcuts from the Settings menu. */
async function openShortcuts() {
  configureApiClient({ origin: ORIGIN, token: 'shortcuts-token' })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  const settings = await screen.findByRole('button', { name: 'Settings' }, { timeout: 5000 })
  await user.click(settings)
  const menu = screen.getByRole('menu', { name: 'Settings and tools' })
  await user.click(within(menu).getByRole('menuitem', { name: 'Keyboard shortcuts' }))
  const dialog = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })
  return { user, settings, menu, dialog }
}

it('opens the keyboard shortcuts from the Settings menu with each key and what it does', async () => {
  const { menu, dialog } = await openShortcuts()

  expect(dialog).toHaveAttribute('open')
  expect(menu).not.toBeVisible()
  const rows = within(dialog)
    .getAllByRole('term')
    .map(term => [term.textContent, term.nextElementSibling?.textContent])
  expect(rows).toEqual([
    ['Control or Command plus KCtrl+K', 'Open the command paletteAnywhere'],
    ['Control or Command plus NCtrl+N', 'New chatAnywhere'],
    ['Control or Command plus BCtrl+B', 'Toggle the chat listChat screen'],
    ['Control or Command plus commaCtrl+,', 'Open SettingsAnywhere'],
    ['Question mark?', 'Open keyboard shortcutsAnywhere when not typing'],
    ['EscapeEsc', 'Close a dialog, or stop the active requestDialogs and chat'],
    ['Control or Command plus SCtrl+S', 'Save the deck editDeck editor'],
    ['EnterEnter', 'Send the requestComposer'],
    ['Shift plus EnterShift+Enter', 'Start a new lineComposer'],
    ['RR', 'Go to the first slideDeck panel'],
    ['Left arrow or Right arrow←/→', 'Go to the previous slide or the next slideDeck panel and present mode'],
  ])
})

it('closes with the Close button and with the close mark, and the focus goes back to the Settings button', async () => {
  const { user, settings, dialog } = await openShortcuts()

  const [mark, button] = within(dialog).getAllByRole('button', { name: 'Close' })
  if (!mark || !button) throw new Error('The dialog has no close mark and Close button')
  expect(button).toHaveTextContent('Close')
  await user.click(button)
  await waitFor(() => expect(dialog).not.toHaveAttribute('open'))
  expect(settings).toHaveFocus()

  await user.click(settings)
  await user.click(screen.getByRole('menuitem', { name: 'Keyboard shortcuts' }))
  await waitFor(() => expect(dialog).toHaveAttribute('open'))
  await user.click(mark)
  await waitFor(() => expect(dialog).not.toHaveAttribute('open'))
  expect(settings).toHaveFocus()
})
