// Checks provider writes, the Tavily key of public sources, credential handling, stale recovery, and theme persistence.
// Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary.
// The theme reveal test also fakes `document.startViewTransition` and `Element.animate`, which jsdom lacks.
// Checked by breaking the code once: with the view transition path turned off, the reveal test failed; with the
// theme painted only after the Host answers, the "before the Host answers" test failed.
// Run: corepack pnpm@11.28.5 test:web
// Expected values follow the existing settings HTTP contract and the Phase 3 requirements.
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { MemoryRouter } from 'react-router'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { configureApiClient } from '../src/api/client.ts'
import { SettingsPage } from '../src/pages/settings/settings-page.tsx'

const origin = 'http://localhost:4321'

const settings = {
  providers: [],
  builtIns: [],
  providersVersion: 3,
  preferencesVersion: 2,
  persistentKeys: true,
  runtime: { available: true },
}

const server = setupServer(
  http.get(`${origin}/api/settings`, () => HttpResponse.json(settings)),
  http.get(`${origin}/api/preferences`, () => HttpResponse.json({ theme: 'light', background: 'none', version: 2 })),
)

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  })
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  document.documentElement.classList.remove('dark')
})

afterAll(() => server.close())

function mount(state?: unknown) {
  configureApiClient({ origin, token: 'test-token' })
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[{ pathname: '/settings', state }]}>
        <SettingsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

it('creates a provider with a version and clears the credential after submission', async () => {
  let body: unknown
  server.use(
    http.put(`${origin}/api/providers/river`, async ({ request }) => {
      expect(request.headers.get('authorization')).toBe('Bearer test-token')
      body = await request.json()
      return HttpResponse.json({ saved: true })
    }),
  )
  mount()
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Provider ID'), 'river')
  await user.type(screen.getByLabelText('Display name'), 'River')
  await user.type(screen.getByLabelText('Base URL'), 'https://example.com/v1')
  await user.type(screen.getByLabelText('API key'), 'private-test-key')
  await user.type(screen.getByLabelText('Model ID'), 'deepseek\ndeepseek')
  await user.click(screen.getByRole('button', { name: 'Save provider' }))
  await waitFor(() =>
    expect(body).toEqual({
      displayName: 'River',
      protocol: 'chat-completions',
      baseUrl: 'https://example.com/v1',
      models: ['deepseek'],
      key: 'private-test-key',
      new: true,
      expectedVersion: 3,
    }),
  )
  expect(screen.getByLabelText('API key')).toHaveValue('')
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('The configuration is saved'))
})

it('rejects malformed settings responses', async () => {
  server.use(http.get(`${origin}/api/settings`, () => HttpResponse.json({ ...settings, providersVersion: -1 })))
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('The data from the Host cannot be read')
})

it('saves theme using the read version and applies the saved theme', async () => {
  let saved = false
  server.use(
    http.put(`${origin}/api/preferences`, async ({ request }) => {
      expect(await request.json()).toEqual({ theme: 'dark', expectedVersion: 2 })
      saved = true
      return HttpResponse.json({ theme: 'dark', background: 'none', version: 3 })
    }),
    http.get(`${origin}/api/preferences`, () =>
      HttpResponse.json({ theme: saved ? 'dark' : 'light', background: 'none', version: saved ? 3 : 2 }),
    ),
  )
  mount()
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Dark' }))
  await waitFor(() => expect(document.documentElement).toHaveClass('dark'))
})

it('shows the chosen theme before the Host answers the write', async () => {
  let answer: () => void = () => {}
  const answered = new Promise<void>(resolve => {
    answer = resolve
  })
  server.use(
    http.put(`${origin}/api/preferences`, async () => {
      await answered
      return HttpResponse.json({ theme: 'dark', background: 'none', version: 3 })
    }),
  )
  mount()
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Dark' }))
  await waitFor(() => expect(document.documentElement).toHaveClass('dark'))
  expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true')
  answer()
})

it('opens the new theme as a circle from the pressed point', async () => {
  // jsdom has no view transitions. The fake runs the update at once, as a browser does after its snapshot.
  const animate = vi.fn()
  Object.defineProperty(document, 'startViewTransition', {
    configurable: true,
    value: (update: () => void) => {
      update()
      return { ready: Promise.resolve(), updateCallbackDone: Promise.resolve(), finished: Promise.resolve() }
    },
  })
  Object.defineProperty(document.documentElement, 'animate', { configurable: true, value: animate })
  server.use(
    http.put(`${origin}/api/preferences`, () => HttpResponse.json({ theme: 'dark', background: 'none', version: 3 })),
  )
  try {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Dark' }), { clientX: 40, clientY: 30, detail: 1 })
    await waitFor(() => expect(animate).toHaveBeenCalledTimes(1))
    // jsdom's viewport is 1024 × 768, so the farthest corner from (40, 30) is 1230 px away.
    expect(animate.mock.calls[0]?.[0]).toEqual({
      clipPath: ['circle(0px at 40px 30px)', 'circle(1230px at 40px 30px)'],
    })
    expect(animate.mock.calls[0]?.[1]).toMatchObject({ pseudoElement: '::view-transition-new(root)' })
    expect(document.documentElement).toHaveClass('dark')
  } finally {
    Reflect.deleteProperty(document, 'startViewTransition')
    Reflect.deleteProperty(document.documentElement, 'animate')
  }
})

it('updates an existing provider without sending a blank key, then explicitly removes its key', async () => {
  const provider = {
    id: 'river',
    displayName: 'River',
    protocol: 'chat-completions',
    baseUrl: 'https://example.com/v1',
    models: ['old'],
    hasKey: true,
    keyAvailable: true,
    builtIn: false,
  }
  const bodies: unknown[] = []
  server.use(
    http.get(`${origin}/api/settings`, () => HttpResponse.json({ ...settings, providers: [provider] })),
    http.put(`${origin}/api/providers/river`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({ saved: true })
    }),
  )
  mount()
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: /River/ }))
  expect(screen.getByLabelText('Provider ID')).toBeDisabled()
  expect(screen.getByLabelText('API protocol')).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Save provider' }))
  await waitFor(() => expect(bodies).toHaveLength(1))
  expect(bodies[0]).toEqual({
    displayName: 'River',
    protocol: 'chat-completions',
    baseUrl: 'https://example.com/v1',
    models: ['old'],
    expectedVersion: 3,
  })
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save provider' })).toBeEnabled())
  await user.click(screen.getByLabelText('Remove the saved key'))
  await user.click(screen.getByRole('button', { name: 'Save provider' }))
  await waitFor(() => expect(bodies).toHaveLength(2))
  expect(bodies[1]).toEqual({
    displayName: 'River',
    protocol: 'chat-completions',
    baseUrl: 'https://example.com/v1',
    models: ['old'],
    key: '',
    expectedVersion: 3,
  })
})

it('reads fresh settings after a stale write and never retries the write', async () => {
  let reads = 0
  let writes = 0
  server.use(
    http.get(`${origin}/api/settings`, () => {
      reads++
      return HttpResponse.json({ ...settings, providersVersion: writes ? 4 : 3 })
    }),
    http.put(`${origin}/api/providers/river`, () => {
      writes++
      return HttpResponse.json({ error: { code: 'PROVIDERS_STALE' } }, { status: 409 })
    }),
  )
  mount()
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Provider ID'), 'river')
  await user.type(screen.getByLabelText('Display name'), 'River')
  await user.type(screen.getByLabelText('Base URL'), 'https://example.com/v1')
  await user.click(screen.getByRole('button', { name: 'Save provider' }))
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('The provider list changed'))
  expect(writes).toBe(1)
  expect(reads).toBe(2)
  expect(screen.getByLabelText('Provider ID')).toHaveValue('')
})

it('loads a catalog, adds a model, and deletes the selected provider with the read version', async () => {
  const provider = {
    id: 'river',
    displayName: 'River',
    protocol: 'chat-completions',
    baseUrl: 'https://example.com/v1',
    models: [],
    hasKey: false,
    keyAvailable: false,
    builtIn: false,
  }
  let deleted: unknown
  server.use(
    http.get(`${origin}/api/settings`, () => HttpResponse.json({ ...settings, providers: [provider] })),
    http.get(`${origin}/api/providers/river/catalog`, () => HttpResponse.json(['catalog-model'])),
    http.delete(`${origin}/api/providers/river`, async ({ request }) => {
      deleted = await request.json()
      return HttpResponse.json({ saved: true })
    }),
  )
  mount()
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: /River/ }))
  await user.click(screen.getByRole('button', { name: 'Get model catalog' }))
  await user.click(await screen.findByRole('button', { name: 'catalog-model' }))
  expect(screen.getByLabelText('Model ID')).toHaveValue('catalog-model')
  const original = window.confirm
  window.confirm = () => true
  try {
    await user.click(screen.getByRole('button', { name: 'Delete configuration' }))
    await waitFor(() => expect(deleted).toEqual({ expectedVersion: 3 }))
  } finally {
    window.confirm = original
  }
})

it('keeps the saved theme when the Host refuses a preference write', async () => {
  server.use(
    http.put(`${origin}/api/preferences`, () =>
      HttpResponse.json({ error: { code: 'PREFERENCES_STALE' } }, { status: 409 }),
    ),
  )
  mount()
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Dark' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('The display settings changed')
  expect(document.documentElement).not.toHaveClass('dark')
  expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true')
})

it('clears a rejected credential and shows only the stable error text', async () => {
  server.use(
    http.put(`${origin}/api/providers/river`, () =>
      HttpResponse.json(
        {
          error: { code: 'PROVIDER_KEY_REFUSED', message: 'private-test-key' },
        },
        { status: 400 },
      ),
    ),
  )
  mount()
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Provider ID'), 'river')
  await user.type(screen.getByLabelText('Display name'), 'River')
  await user.type(screen.getByLabelText('Base URL'), 'https://example.com/v1')
  await user.type(screen.getByLabelText('API key'), 'private-test-key')
  await user.click(screen.getByRole('button', { name: 'Save provider' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('The provider refused the key')
  expect(screen.getByLabelText('API key')).toHaveValue('')
  expect(document.body).not.toHaveTextContent('private-test-key')
})

it('follows system theme changes and removes the listener when settings unmounts', async () => {
  const original = window.matchMedia
  let matches = false
  const listeners = new Set<() => void>()
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: () => ({
      get matches() {
        return matches
      },
      addEventListener: (_name: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_name: string, listener: () => void) => listeners.delete(listener),
    }),
  })
  server.use(
    http.get(`${origin}/api/preferences`, () => HttpResponse.json({ theme: 'system', background: 'none', version: 2 })),
  )
  try {
    const rendered = mount()
    await screen.findByRole('button', { name: 'System', pressed: true })
    expect(document.documentElement).not.toHaveClass('dark')
    matches = true
    for (const listener of listeners) listener()
    expect(document.documentElement).toHaveClass('dark')
    rendered.unmount()
    expect(listeners.size).toBe(0)
  } finally {
    window.matchMedia = original
  }
})

it('keeps the draft guard when the selected provider is clicked again', async () => {
  mount()
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Provider ID'), 'river')
  const original = window.confirm
  let confirmations = 0
  window.confirm = () => {
    confirmations += 1
    return true
  }
  try {
    await user.click(screen.getByRole('button', { name: 'Custom model API' }))
    expect(confirmations).toBe(0)
    await user.click(screen.getByRole('button', { name: 'Back to chat' }))
    expect(confirmations).toBe(1)
  } finally {
    window.confirm = original
  }
})

const research = (configured: boolean, environmentKey = false) => ({
  provider: 'tavily',
  configured,
  environmentKey,
  freeOnly: true,
})

it('opens at the Tavily key when a chat asks to set up public sources, and lists Tavily with the providers', async () => {
  mount({ section: 'research' })
  expect(await screen.findByRole('heading', { name: 'Public sources - Tavily' })).toBeVisible()
  const item = screen.getByRole('button', { name: /^Tavily/ })
  expect(item).toHaveAttribute('aria-pressed', 'true')
  expect(item).toHaveTextContent('Not set up')
  expect(screen.queryByLabelText('Provider ID')).toBeNull()
})

it('checks and saves the Tavily key like a provider key, with the read version, and clears the field', async () => {
  let body: unknown
  let saved = false
  server.use(
    http.get(`${origin}/api/settings`, () =>
      HttpResponse.json({ ...settings, research: research(saved), preferencesVersion: saved ? 3 : 2 }),
    ),
    http.put(`${origin}/api/research`, async ({ request }) => {
      body = await request.json()
      saved = true
      return HttpResponse.json({ saved: true })
    }),
  )
  mount()
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: /^Tavily/ }))
  const key = screen.getByLabelText('Tavily API key')
  await user.type(key, 'tvly-private')
  await user.click(screen.getByRole('button', { name: 'Check and save the key' }))
  await waitFor(() => expect(body).toEqual({ key: 'tvly-private', expectedVersion: 2 }))
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('DeckAgent checked and saved the key'))
  expect(key).toHaveValue('')
  expect(screen.getByRole('button', { name: /^Tavily/ })).toHaveTextContent('Key saved')
})

it('uses the key of the environment, and removes the configuration after a confirmation', async () => {
  const bodies: unknown[] = []
  let configured = false
  server.use(
    http.get(`${origin}/api/settings`, () =>
      HttpResponse.json({ ...settings, research: research(configured, configured) }),
    ),
    http.put(`${origin}/api/research`, async ({ request }) => {
      bodies.push(await request.json())
      configured = true
      return HttpResponse.json({ saved: true })
    }),
    http.delete(`${origin}/api/research`, async ({ request }) => {
      bodies.push(await request.json())
      configured = false
      return HttpResponse.json({ removed: true })
    }),
  )
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  try {
    mount({ section: 'research' })
    const user = userEvent.setup()
    expect(screen.queryByRole('button', { name: 'Remove the research configuration' })).toBeNull()
    await user.click(await screen.findByRole('button', { name: 'Check the key from .env' }))
    await waitFor(() => expect(screen.getByRole('button', { name: /^Tavily/ })).toHaveTextContent('Key from .env'))
    await user.click(screen.getByRole('button', { name: 'Remove the research configuration' }))
    expect(confirm).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getByRole('button', { name: /^Tavily/ })).toHaveTextContent('Not set up'))
    expect(bodies).toEqual([{ useEnvironment: true, expectedVersion: 2 }, { expectedVersion: 2 }])
  } finally {
    confirm.mockRestore()
  }
})

it('says that the settings changed in a different place, reads them again and never sends the key again', async () => {
  let writes = 0
  server.use(
    http.put(`${origin}/api/research`, () => {
      writes++
      return HttpResponse.json({ error: { code: 'PREFERENCES_STALE' } }, { status: 409 })
    }),
  )
  mount({ section: 'research' })
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Tavily API key'), 'tvly-private')
  await user.click(screen.getByRole('button', { name: 'Check and save the key' }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('changed in a different place'))
  expect(writes).toBe(1)
})
