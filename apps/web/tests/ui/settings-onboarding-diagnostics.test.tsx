// Checks the unified Settings sections, onboarding checklist, starter prompts, diagnostic rescan and export,
// and the actionable requests-unavailable banner CTA.
// Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary. jsdom lacks modal dialog methods, object URLs,
// and the Notification API, so the tests give small fakes for those browser boundaries.
import '@testing-library/jest-dom/vitest'
import type { SystemInfoResponse, WebPreferences, WebSettings } from '@deckagent/host-contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { MemoryRouter } from 'react-router'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { configureApiClient } from '../../src/api/client.ts'
import { ToastProvider } from '../../src/contexts/toast-context.tsx'
import { SHORTCUT_REGISTRY } from '../../src/hooks/use-global-shortcuts.ts'
import { SettingsDialog } from '../../src/pages/settings/settings-page.tsx'
import { AppRoutes } from '../../src/routes.tsx'
import { diagnosticsSettingsText, generalSettingsText, onboardingText, settingsShellText } from '../../src/text.ts'

const origin = 'http://localhost:4321'

const baseSettings: WebSettings = {
  providers: [],
  builtIns: [],
  providersVersion: 1,
  preferencesVersion: 2,
  persistentKeys: true,
  runtime: { available: true },
}

const basePreferences: WebPreferences = {
  theme: 'light',
  background: 'none',
  sendKey: 'enter',
  notifications: { desktop: false, sound: false },
  defaultModel: null,
  onboardingDismissed: false,
  version: 2,
}

const baseSystemInfo: SystemInfoResponse = {
  appVersion: '1.0.0',
  nodeVersion: 'v22.19.0',
  platform: 'win32',
  dataRoot: 'C:\\deckagent-data',
  runtime: { available: true },
  storageBytes: { databases: 0, attachments: 0, decks: 0, runtime: 0, total: 0 },
}

const workspaceList = {
  workspaces: [{ id: 'default', name: 'Default', folder: null, isDefault: true, folderStatus: 'none' }],
  selectedId: 'default',
  version: 0,
}

const river = {
  id: 'river',
  displayName: 'River',
  protocol: 'chat-completions' as const,
  baseUrl: 'https://example.com/v1',
  models: ['fast', 'deep'],
  hasKey: true,
  keyAvailable: true,
  builtIn: false,
}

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
  http.get(`${origin}/api/settings`, () => HttpResponse.json(baseSettings)),
  http.get(`${origin}/api/preferences`, () => HttpResponse.json(basePreferences)),
  http.put(`${origin}/api/preferences`, () => HttpResponse.json(basePreferences)),
  http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList)),
  http.get(`${origin}/api/sessions`, () => HttpResponse.json([])),
  http.post(`${origin}/api/sessions`, () => HttpResponse.json(emptyChat)),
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
  http.get(`${origin}/api/changes`, () => new HttpResponse(null, { status: 401 })),
  http.get(`${origin}/api/sessions/:id/changes`, () => new HttpResponse(null, { status: 401 })),
  http.get(`${origin}/api/system/info`, () => HttpResponse.json(baseSystemInfo)),
  http.post(`${origin}/api/settings/runtime/check`, () => HttpResponse.json({ available: true })),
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

afterEach(() => {
  cleanup()
  server.resetHandlers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Reflect.deleteProperty(URL, 'createObjectURL')
  Reflect.deleteProperty(URL, 'revokeObjectURL')
})

afterAll(() => server.close())

function renderSettings(path: string) {
  configureApiClient({ origin, token: 'test-token' })
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <MemoryRouter initialEntries={[{ pathname: path, state: { background: '/' } }]}>
          <SettingsDialog />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

function renderApp() {
  configureApiClient({ origin, token: 'test-token' })
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

it('saves send key, notifications and default model from General, and toggles fullscreen', async () => {
  let preferences: WebPreferences = {
    ...basePreferences,
    version: 2,
    sendKey: 'enter',
    notifications: { desktop: false, sound: false },
    defaultModel: null,
  }
  let reads = 0
  const bodies: unknown[] = []
  server.use(
    http.get(`${origin}/api/settings`, () => HttpResponse.json({ ...baseSettings, providers: [river] })),
    http.get(`${origin}/api/preferences`, () => {
      reads++
      return HttpResponse.json(preferences)
    }),
    http.put(`${origin}/api/preferences`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      bodies.push(body)
      const { expectedVersion: _expectedVersion, ...change } = body
      preferences = {
        ...preferences,
        ...(change as Partial<WebPreferences>),
        version: preferences.version + 1,
      }
      return HttpResponse.json(preferences)
    }),
  )
  const requestPermission = vi.fn().mockResolvedValue('granted')
  vi.stubGlobal('Notification', { permission: 'default', requestPermission })

  renderSettings('/settings/general')
  const user = userEvent.setup()
  await waitFor(() => expect(reads).toBe(1))

  const dialog = document.querySelector('dialog.settings-dialog') as HTMLDialogElement
  expect(dialog).toHaveAttribute('data-fullscreen', 'false')
  await user.click(screen.getByRole('button', { name: settingsShellText.fullscreen }))
  expect(dialog).toHaveAttribute('data-fullscreen', 'true')
  await user.click(screen.getByRole('button', { name: settingsShellText.restore }))
  expect(dialog).toHaveAttribute('data-fullscreen', 'false')

  await user.click(await screen.findByRole('button', { name: 'Ctrl/Cmd+Enter' }))
  await waitFor(() => expect(bodies).toContainEqual({ sendKey: 'mod-enter', expectedVersion: 2 }))
  await waitFor(() => expect(reads).toBe(2))

  await user.click(screen.getByRole('checkbox', { name: 'Desktop notifications' }))
  await waitFor(() => expect(requestPermission).toHaveBeenCalledTimes(1))
  await waitFor(() =>
    expect(bodies).toContainEqual({ notifications: { desktop: true, sound: false }, expectedVersion: 3 }),
  )
  await waitFor(() => expect(reads).toBe(3))

  await user.click(screen.getByRole('checkbox', { name: 'Notification sound' }))
  await waitFor(() =>
    expect(bodies).toContainEqual({ notifications: { desktop: true, sound: true }, expectedVersion: 4 }),
  )
  await waitFor(() => expect(reads).toBe(4))

  const select = screen.getByLabelText('Default model')
  await user.selectOptions(select, JSON.stringify({ provider: 'river', model: 'fast' }))
  await waitFor(() =>
    expect(bodies).toContainEqual({ defaultModel: { provider: 'river', model: 'fast' }, expectedVersion: 5 }),
  )
  await waitFor(() => expect(reads).toBe(5))

  await user.click(screen.getByRole('button', { name: 'Clear default' }))
  await waitFor(() => expect(bodies).toContainEqual({ defaultModel: null, expectedVersion: 6 }))
})

it('shows a toast and restores the saved value when a General preference save fails', async () => {
  server.use(
    http.get(`${origin}/api/settings`, () => HttpResponse.json({ ...baseSettings, providers: [river] })),
    http.put(`${origin}/api/preferences`, () =>
      HttpResponse.json({ error: { code: 'PREFERENCES_STALE' } }, { status: 409 }),
    ),
  )
  renderSettings('/settings/general')
  const user = userEvent.setup()
  const modEnter = await screen.findByRole('button', { name: 'Ctrl/Cmd+Enter' })
  await user.click(modEnter)
  expect(await screen.findByText(generalSettingsText.saveFailed)).toBeVisible()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Enter' })).toHaveAttribute('aria-pressed', 'true'))
})

it('rescans runtime, copies the data path and exports the diagnostics zip from About & Diagnostics', async () => {
  const info: SystemInfoResponse = {
    appVersion: '1.4.0',
    nodeVersion: 'v22.19.0',
    platform: 'win32',
    dataRoot: 'C:\\Users\\test\\deckagent-data',
    runtime: {
      available: false,
      reason: 'RUNTIME_UNAVAILABLE',
      detail: {
        executablePath: 'C:\\old\\opencode.exe',
        version: '0.1.0',
        searchedLocations: ['C:\\a', 'C:\\b'],
        fixHint: 'Install the OpenCode CLI.',
      },
    },
    storageBytes: {
      databases: 1_048_576,
      attachments: 524_288,
      decks: 2_048,
      runtime: 3_145_728,
      total: 5_242_880,
    },
  }
  const rescanned = {
    available: true,
    detail: { executablePath: 'C:\\new\\opencode.exe', version: '1.9.5' },
  }
  let rescans = 0
  let exports = 0
  server.use(
    http.get(`${origin}/api/system/info`, () => HttpResponse.json(info)),
    http.post(`${origin}/api/settings/runtime/check`, () => {
      rescans++
      return HttpResponse.json(rescanned)
    }),
    http.get(`${origin}/api/diagnostics/export`, () => {
      exports++
      return new HttpResponse(new Uint8Array([80, 75, 3, 4]), {
        status: 200,
        headers: {
          'content-type': 'application/zip',
          'content-disposition': 'attachment; filename="deckagent-diagnostics.zip"',
        },
      })
    }),
  )
  const writeText = vi.fn().mockResolvedValue(undefined)
  const createObjectURL = vi.fn(() => 'blob:diagnostics')
  const revokeObjectURL = vi.fn()
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL })
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL })
  const clicked: { download?: string; href?: string }[] = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push({ download: this.download, href: this.href })
  })

  renderSettings('/settings/diagnostics')
  const user = userEvent.setup()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  expect(await screen.findByText('1.4.0')).toBeVisible()
  expect(screen.getByText('v22.19.0')).toBeVisible()
  expect(screen.getByText('win32')).toBeVisible()
  expect(screen.getByText('C:\\Users\\test\\deckagent-data')).toBeVisible()
  expect(screen.getByText('1.0 MB')).toBeVisible()
  expect(screen.getByText('512.0 KB')).toBeVisible()
  expect(screen.getByText('2.0 KB')).toBeVisible()
  expect(screen.getByText('3.0 MB')).toBeVisible()
  expect(screen.getByText('5.0 MB')).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Copy path' }))
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('C:\\Users\\test\\deckagent-data'))
  expect(await screen.findByText(diagnosticsSettingsText.copySuccess)).toBeVisible()

  expect(screen.getByText('C:\\old\\opencode.exe')).toBeVisible()
  expect(screen.getByText('C:\\a')).toBeVisible()
  expect(screen.getByText('C:\\b')).toBeVisible()
  expect(screen.getByText('Install the OpenCode CLI.')).toBeVisible()
  await user.click(screen.getByRole('button', { name: diagnosticsSettingsText.runtime.rescan }))
  await waitFor(() => expect(rescans).toBe(1))
  expect(await screen.findByText('C:\\new\\opencode.exe')).toBeVisible()
  expect(screen.getByText('1.9.5')).toBeVisible()
  expect(screen.queryByText('Install the OpenCode CLI.')).toBeNull()

  await user.click(screen.getByRole('button', { name: diagnosticsSettingsText.export.label }))
  await waitFor(() => expect(exports).toBe(1))
  await waitFor(() => expect(vi.mocked(HTMLAnchorElement.prototype.click)).toHaveBeenCalled())
  expect(createObjectURL).toHaveBeenCalledTimes(1)
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:diagnostics')
  expect(clicked[0]).toEqual({ download: 'deckagent-diagnostics.zip', href: 'blob:diagnostics' })
  expect(await screen.findByText(diagnosticsSettingsText.export.success)).toBeVisible()
})

it('lists every registry shortcut in the Shortcuts section', async () => {
  renderSettings('/settings/shortcuts')
  const terms = await screen.findAllByRole('term')
  expect(terms).toHaveLength(SHORTCUT_REGISTRY.length)
  expect(terms[0]?.textContent).toBe('Control or Command plus KCtrl+K')
  expect(terms.at(-1)?.textContent).toBe('Left arrow or Right arrow←/→')
  expect(screen.getByText(SHORTCUT_REGISTRY[0]!.action)).toBeVisible()
})

it('falls back from an unknown section to models when no provider is configured, otherwise General', async () => {
  renderSettings('/settings/unknown-section')
  expect(await screen.findByText('Add a provider and a model to send requests.')).toBeVisible()
  cleanup()

  server.use(http.get(`${origin}/api/settings`, () => HttpResponse.json({ ...baseSettings, providers: [river] })))
  renderSettings('/settings/unknown-section')
  expect(await screen.findByRole('heading', { name: 'General' })).toBeVisible()
})

it('shows the onboarding checklist and four starter prompts on an empty workspace, and Add provider opens Models', async () => {
  server.use(
    http.get(`${origin}/api/preferences`, () => HttpResponse.json({ ...basePreferences, onboardingDismissed: false })),
    http.get(`${origin}/api/settings`, () =>
      HttpResponse.json({
        ...baseSettings,
        providers: [],
        runtime: { available: false, reason: 'RUNTIME_UNAVAILABLE' },
      }),
    ),
  )
  renderApp()
  const user = userEvent.setup()
  const card = await screen.findByRole('region', { name: onboardingText.heading })
  const runtimeStep = card.querySelector('[data-onboarding-step="runtime"]') as HTMLElement
  const providerStep = card.querySelector('[data-onboarding-step="provider"]') as HTMLElement
  const workspaceStep = card.querySelector('[data-onboarding-step="workspace"]') as HTMLElement
  expect(runtimeStep).toHaveAttribute('data-state', 'pending')
  expect(runtimeStep).toHaveTextContent(onboardingText.steps.runtime.label)
  expect(runtimeStep).toHaveTextContent(onboardingText.steps.runtime.pending)
  expect(providerStep).toHaveAttribute('data-state', 'pending')
  expect(providerStep).toHaveTextContent(onboardingText.steps.provider.label)
  expect(providerStep).toHaveTextContent(onboardingText.steps.provider.pending)
  expect(workspaceStep).toHaveAttribute('data-state', 'pending')
  expect(workspaceStep).toHaveTextContent(onboardingText.steps.workspace.label)
  expect(workspaceStep).toHaveTextContent(onboardingText.steps.workspace.pending)
  expect(within(card).getByRole('button', { name: onboardingText.rescanRuntime })).toBeVisible()
  expect(within(card).getByRole('button', { name: onboardingText.chooseFolder })).toBeVisible()

  const prompts = within(card)
    .getAllByRole('button')
    .map(button => button.textContent)
    .filter(value => (onboardingText.starterPrompts as readonly string[]).includes(value ?? ''))
  expect(prompts).toEqual([...onboardingText.starterPrompts])

  await user.click(within(card).getByRole('button', { name: onboardingText.addProvider }))
  const settingsDialog = await screen.findByRole('dialog', { name: settingsShellText.title })
  expect(within(settingsDialog).getByRole('button', { name: settingsShellText.sections.models })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(within(settingsDialog).getByText('Add a provider and a model to send requests.')).toBeVisible()
})

it('fills and focuses the Composer from a starter prompt, and dismisses onboarding with a persistent preference', async () => {
  let preferences: WebPreferences = { ...basePreferences, version: 2, onboardingDismissed: false }
  const bodies: unknown[] = []
  server.use(
    http.get(`${origin}/api/preferences`, () => HttpResponse.json(preferences)),
    http.put(`${origin}/api/preferences`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      bodies.push(body)
      const { expectedVersion: _expectedVersion, ...change } = body
      preferences = {
        ...preferences,
        ...(change as Partial<WebPreferences>),
        version: preferences.version + 1,
      }
      return HttpResponse.json(preferences)
    }),
  )
  renderApp()
  const user = userEvent.setup()
  const card = await screen.findByRole('region', { name: onboardingText.heading })
  const prompt = onboardingText.starterPrompts[1]
  await user.click(within(card).getByRole('button', { name: prompt }))
  const composer = screen.getByLabelText('Request text')
  expect(composer).toHaveValue(prompt)
  expect(composer).toHaveFocus()

  await user.click(within(card).getByRole('button', { name: onboardingText.dismiss }))
  await waitFor(() => expect(bodies).toEqual([{ onboardingDismissed: true, expectedVersion: 2 }]))
  await waitFor(() => expect(screen.queryByRole('region', { name: onboardingText.heading })).toBeNull())
})

it('shows a Check Runtime CTA in requests-unavailable that opens Diagnostics when the runtime is missing', async () => {
  server.use(
    http.get(`${origin}/api/settings`, () =>
      HttpResponse.json({
        ...baseSettings,
        providers: [river],
        runtime: { available: false, reason: 'RUNTIME_UNAVAILABLE' },
      }),
    ),
  )
  renderApp()
  const user = userEvent.setup()
  const note = document.querySelector('.requests-unavailable') as HTMLElement
  expect(note).not.toHaveAttribute('hidden')
  const cta = await within(note).findByRole('button', { name: 'Check Runtime' })
  expect(cta).toBeEnabled()
  await user.click(cta)
  const settingsDialog = await screen.findByRole('dialog', { name: settingsShellText.title })
  expect(within(settingsDialog).getByRole('button', { name: settingsShellText.sections.diagnostics })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(await within(settingsDialog).findByRole('heading', { name: diagnosticsSettingsText.heading })).toBeVisible()
})

it('shows a Settings toast through AppRoutes without a manual ToastProvider', async () => {
  configureApiClient({ origin, token: 'test-token' })
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/settings/diagnostics']}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: diagnosticsSettingsText.copyPath }))
  expect(await screen.findByText(diagnosticsSettingsText.copySuccess)).toBeVisible()
})

it('shows an Open Models & Runtimes CTA in requests-unavailable that opens Models when no provider is configured', async () => {
  server.use(
    http.get(`${origin}/api/settings`, () =>
      HttpResponse.json({ ...baseSettings, providers: [], runtime: { available: true } }),
    ),
  )
  renderApp()
  const user = userEvent.setup()
  const note = document.querySelector('.requests-unavailable') as HTMLElement
  expect(note).not.toHaveAttribute('hidden')
  const cta = await within(note).findByRole('button', { name: 'Open Models & Runtimes' })
  await user.click(cta)
  const settingsDialog = await screen.findByRole('dialog', { name: settingsShellText.title })
  expect(within(settingsDialog).getByRole('button', { name: settingsShellText.sections.models })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(within(settingsDialog).getByText('Add a provider and a model to send requests.')).toBeVisible()
})
