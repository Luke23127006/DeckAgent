// Checks the settings dialog: provider writes, the model list, the Tavily key of public sources, credential handling,
// stale recovery, the first screen without providers, and the close guard. The theme switch has its own test file.
// Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary. jsdom has no modal dialog, so the showModal
// fake only sets the open attribute.
// Run: corepack pnpm@11.28.5 test:web
// Expected values follow the existing settings HTTP contract and the Phase 3 requirements.
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { MemoryRouter } from 'react-router'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { configureApiClient } from '../../src/api/client.ts'
import { SettingsDialog, settingsBackground } from '../../src/pages/settings/settings-page.tsx'

const origin = 'http://localhost:4321'

const settings = {
  providers: [],
  builtIns: [],
  providersVersion: 3,
  preferencesVersion: 2,
  persistentKeys: true,
  runtime: { available: true },
}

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

const server = setupServer(
  http.get(`${origin}/api/settings`, () => HttpResponse.json(settings)),
  http.get(`${origin}/api/preferences`, () => HttpResponse.json({ theme: 'light', background: 'none', version: 2 })),
)

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true
  }
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  })
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
})

afterAll(() => server.close())

function mount(state?: unknown, path = '/settings/models') {
  configureApiClient({ origin, token: 'test-token' })
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[{ pathname: path, state }]}>
        <SettingsDialog />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

/** Chooses the custom API on the first screen, which the dialog shows when no provider is saved. */
async function startCustom(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Custom model API' }))
  return screen.getByLabelText('Provider ID')
}

function dialog() {
  return document.querySelector('dialog.settings-dialog') as HTMLDialogElement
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
  await user.type(await startCustom(user), 'river')
  await user.type(screen.getByLabelText('Display name'), 'River')
  await user.type(screen.getByLabelText('Base URL'), 'https://example.com/v1')
  await user.type(screen.getByLabelText('API key'), 'private-test-key')
  // Enter adds the model to the list; the second one stays typed, and Save keeps it once.
  await user.type(screen.getByLabelText('Model ID'), 'deepseek{Enter}deepseek')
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

it('adds a model on Enter without saving, removes one, and saves the model ID that is still typed', async () => {
  const bodies: unknown[] = []
  server.use(
    http.get(`${origin}/api/settings`, () => HttpResponse.json({ ...settings, providers: [river] })),
    http.put(`${origin}/api/providers/river`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({ saved: true })
    }),
  )
  mount()
  const user = userEvent.setup()
  const field = await screen.findByLabelText('Model ID')
  await user.type(field, 'alpha{Enter}')
  expect(bodies).toHaveLength(0)
  const list = screen.getByRole('list', { name: 'Model IDs of this provider' })
  expect(
    within(list)
      .getAllByRole('listitem')
      .map(item => item.textContent),
  ).toEqual(['old', 'alpha'])
  await user.click(screen.getByRole('button', { name: 'Remove old' }))
  await user.type(field, 'beta')
  await user.click(screen.getByRole('button', { name: 'Save provider' }))
  await waitFor(() => expect(bodies).toHaveLength(1))
  expect(bodies[0]).toMatchObject({ models: ['alpha', 'beta'] })
})

it('rejects malformed settings responses', async () => {
  server.use(http.get(`${origin}/api/settings`, () => HttpResponse.json({ ...settings, providersVersion: -1 })))
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('The data from the Host cannot be read')
})

it('shows the providers to add in a narrow dialog when no provider is saved', async () => {
  server.use(
    http.get(`${origin}/api/settings`, () =>
      HttpResponse.json({
        ...settings,
        builtIns: [
          {
            id: 'openai',
            displayName: 'OpenAI',
            protocol: 'chat-completions',
            baseUrl: 'https://api.openai.com/v1',
            needs: ['key'],
          },
        ],
      }),
    ),
  )
  mount()
  const user = userEvent.setup()
  expect(await screen.findByText('Add a provider and a model to send requests.')).toBeVisible()
  expect(dialog()).toHaveAttribute('data-size', 'narrow')
  expect(screen.queryByLabelText('Provider ID')).toBeNull()
  await user.click(screen.getByRole('button', { name: /^OpenAI/ }))
  expect(dialog()).not.toHaveAttribute('data-size')
  expect(screen.getByRole('heading', { name: 'OpenAI' })).toBeVisible()
  expect(screen.getByLabelText('Base URL')).toHaveValue('https://api.openai.com/v1')
  expect(screen.getByRole('button', { name: 'Get model catalog' })).toBeEnabled()
})

it('opens at the first saved provider, with its connection in a closed disclosure', async () => {
  server.use(http.get(`${origin}/api/settings`, () => HttpResponse.json({ ...settings, providers: [river] })))
  mount()
  expect(await screen.findByRole('heading', { name: 'River' })).toBeVisible()
  expect(screen.getByRole('button', { name: /River/ })).toHaveAttribute('aria-pressed', 'true')
  const connection = screen.getByText('Connection').closest('details')
  expect(connection).not.toHaveAttribute('open')
  expect(connection).toContainElement(screen.getByLabelText('Base URL'))
})

it('updates an existing provider without sending a blank key, then explicitly removes its key', async () => {
  const bodies: unknown[] = []
  server.use(
    http.get(`${origin}/api/settings`, () => HttpResponse.json({ ...settings, providers: [river] })),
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
  await user.type(await startCustom(user), 'river')
  await user.type(screen.getByLabelText('Display name'), 'River')
  await user.type(screen.getByLabelText('Base URL'), 'https://example.com/v1')
  await user.click(screen.getByRole('button', { name: 'Save provider' }))
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('The provider list changed'))
  expect(writes).toBe(1)
  expect(reads).toBe(2)
  expect(screen.getByLabelText('Provider ID')).toHaveValue('')
})

it('loads a catalog, adds a model, and deletes the selected provider with the read version', async () => {
  const provider = { ...river, models: [], hasKey: false, keyAvailable: false }
  let deleted: unknown
  let catalogBody: unknown
  server.use(
    http.get(`${origin}/api/settings`, () => HttpResponse.json({ ...settings, providers: [provider] })),
    http.post(`${origin}/api/providers/catalog`, async ({ request }) => {
      catalogBody = await request.json()
      return HttpResponse.json({ models: [{ id: 'catalog-model' }] })
    }),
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
  expect(catalogBody).toEqual({ providerId: 'river' })
  expect(
    within(screen.getByRole('list', { name: 'Model IDs of this provider' })).getByRole('listitem'),
  ).toHaveTextContent('catalog-model')
  expect(screen.queryByRole('button', { name: 'catalog-model' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Delete configuration' }))
  const confirmDialog = await screen.findByRole('dialog', { name: 'Delete this provider?' })
  await user.click(within(confirmDialog).getByRole('button', { name: 'Delete provider' }))
  await waitFor(() => expect(deleted).toEqual({ expectedVersion: 3 }))
})

it('keeps a rejected credential and shows the error under the key field', async () => {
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
  await user.type(await startCustom(user), 'river')
  await user.type(screen.getByLabelText('Display name'), 'River')
  await user.type(screen.getByLabelText('Base URL'), 'https://example.com/v1')
  await user.type(screen.getByLabelText('API key'), 'private-test-key')
  await user.click(screen.getByRole('button', { name: 'Save provider' }))
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('The provider refused the key. Check the key, then try again.')
  const key = screen.getByLabelText('API key')
  expect(key).toHaveValue('private-test-key')
  expect(key).toHaveAttribute('aria-invalid', 'true')
  expect(key).toHaveAccessibleDescription(alert.textContent ?? '')
  expect(document.body).not.toHaveTextContent('private-test-key')
})

it('keeps the typed key and shows the rate-limit reason when a provider save fails', async () => {
  let writes = 0
  server.use(
    http.put(`${origin}/api/providers/river`, () => {
      writes++
      return HttpResponse.json(
        { error: { code: 'PROVIDER_CHECK_FAILED', detail: { reason: 'rate-limit' } } },
        { status: 400 },
      )
    }),
  )
  mount()
  const user = userEvent.setup()
  await user.type(await startCustom(user), 'river')
  await user.type(screen.getByLabelText('Display name'), 'River')
  await user.type(screen.getByLabelText('Base URL'), 'https://example.com/v1')
  await user.type(screen.getByLabelText('API key'), 'private-test-key')
  await user.click(screen.getByRole('button', { name: 'Save provider' }))
  await waitFor(() => expect(writes).toBe(1))
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('The provider rate limit is reached')
  expect(alert).not.toHaveTextContent('The provider check failed')
  expect(screen.getByLabelText('API key')).toHaveValue('private-test-key')
})

it('shows the mapped cause for certificate, protocol, and HTTP check failures', async () => {
  const reasons = [
    [{ reason: 'certificate' }, 'cannot verify the TLS certificate'],
    [{ reason: 'protocol' }, 'does not match the API protocol'],
    [{ reason: 'http-502' }, 'answered with HTTP 502'],
  ] as const
  for (const [detail, expected] of reasons) {
    cleanup()
    server.use(
      http.put(`${origin}/api/providers/river`, () =>
        HttpResponse.json({ error: { code: 'PROVIDER_CHECK_FAILED', detail } }, { status: 400 }),
      ),
    )
    mount()
    const user = userEvent.setup()
    await user.type(await startCustom(user), 'river')
    await user.type(screen.getByLabelText('Display name'), 'River')
    await user.type(screen.getByLabelText('Base URL'), 'https://example.com/v1')
    await user.click(screen.getByRole('button', { name: 'Save provider' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(expected)
  }
})

it('fetches a draft catalog with the typed credentials and filters it by ID or label', async () => {
  let body: unknown
  server.use(
    http.post(`${origin}/api/providers/catalog`, async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({
        models: [
          { id: 'gpt-4o', label: 'GPT-4o' },
          { id: 'anthropic-haiku', label: 'Claude Sonnet' },
        ],
      })
    }),
  )
  mount()
  const user = userEvent.setup()
  await user.type(await startCustom(user), 'river')
  await user.type(screen.getByLabelText('Display name'), 'River')
  await user.type(screen.getByLabelText('Base URL'), 'https://example.com/v1')
  await user.type(screen.getByLabelText('API key'), 'private-test-key')
  await user.click(screen.getByRole('button', { name: 'Get model catalog' }))
  await waitFor(() =>
    expect(body).toEqual({
      protocol: 'chat-completions',
      baseUrl: 'https://example.com/v1',
      key: 'private-test-key',
    }),
  )
  await screen.findByRole('button', { name: /gpt-4o/ })
  const search = screen.getByLabelText('Search models')
  await user.type(search, 'sonnet')
  expect(screen.queryByRole('button', { name: /gpt-4o/ })).toBeNull()
  expect(screen.getByRole('button', { name: /anthropic-haiku/ })).toBeInTheDocument()
  await user.clear(search)
  await user.type(search, 'gpt-4o')
  expect(screen.getByRole('button', { name: /gpt-4o/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /anthropic-haiku/ })).toBeNull()
  await user.clear(search)
  await user.type(search, 'missing-model')
  expect(screen.getByText('No models match the search')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Get model catalog' })).toBeEnabled()
})

it('trims pasted whitespace and zero-width characters from a draft key before a connection test', async () => {
  let body: unknown
  server.use(
    http.post(`${origin}/api/providers/test`, async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ ok: true, kind: 'ok', latencyMs: 20 })
    }),
  )
  mount()
  const user = userEvent.setup()
  await user.type(await startCustom(user), 'river')
  await user.type(screen.getByLabelText('Display name'), 'River')
  await user.type(screen.getByLabelText('Base URL'), 'https://example.com/v1')
  await user.type(screen.getByLabelText('API key'), '  sk-test-123\u200B ')
  await user.click(screen.getByRole('button', { name: 'Test connection' }))
  await waitFor(() =>
    expect(body).toEqual({
      protocol: 'chat-completions',
      baseUrl: 'https://example.com/v1',
      key: 'sk-test-123',
    }),
  )
})

it('tests a draft connection with its credentials and first model, then shows success and failure', async () => {
  const bodies: unknown[] = []
  let result: unknown = { ok: true, kind: 'ok', latencyMs: 142 }
  server.use(
    http.post(`${origin}/api/providers/test`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(result)
    }),
  )
  mount()
  const user = userEvent.setup()
  await user.type(await startCustom(user), 'river')
  await user.type(screen.getByLabelText('Display name'), 'River')
  await user.type(screen.getByLabelText('Base URL'), 'https://example.com/v1')
  await user.type(screen.getByLabelText('API key'), 'private-test-key')
  await user.type(screen.getByLabelText('Model ID'), 'deepseek{Enter}')
  const button = screen.getByRole('button', { name: 'Test connection' })
  expect(button).toBeEnabled()
  await user.click(button)
  expect(await screen.findByRole('status')).toHaveTextContent('Connected (142 ms)')
  expect(bodies[0]).toEqual({
    protocol: 'chat-completions',
    baseUrl: 'https://example.com/v1',
    key: 'private-test-key',
    model: 'deepseek',
  })
  result = { ok: false, kind: 'auth_failed', latencyMs: 80, detail: 'The key is invalid.' }
  await user.click(screen.getByRole('button', { name: 'Test connection' }))
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('The provider refused the key or the model')
  expect(alert).toHaveTextContent('80 ms')
  expect(alert).toHaveTextContent('Provider detail: The key is invalid.')
  expect(bodies[1]).toEqual({
    protocol: 'chat-completions',
    baseUrl: 'https://example.com/v1',
    key: 'private-test-key',
    model: 'deepseek',
  })
})

it('tests a saved clean provider by ID and disables draft-only controls without a Base URL', async () => {
  let body: unknown
  server.use(
    http.get(`${origin}/api/settings`, () => HttpResponse.json({ ...settings, providers: [river] })),
    http.post(`${origin}/api/providers/test`, async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ ok: false, kind: 'network_error', latencyMs: 12 })
    }),
  )
  mount()
  const user = userEvent.setup()
  await screen.findByRole('heading', { name: 'River' })
  await user.click(screen.getByRole('button', { name: 'Test connection' }))
  await waitFor(() => expect(body).toEqual({ providerId: 'river', model: 'old' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('cannot reach the provider')
})

it('requires a Base URL before a draft catalog or connection test', async () => {
  mount()
  const user = userEvent.setup()
  await startCustom(user)
  expect(screen.getByRole('button', { name: 'Get model catalog' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Test connection' })).toBeDisabled()
})

it('sends the same key on a retry after a failed save, then clears it on success', async () => {
  const bodies: unknown[] = []
  let attempts = 0
  server.use(
    http.put(`${origin}/api/providers/river`, async ({ request }) => {
      bodies.push(await request.json())
      attempts++
      if (attempts === 1)
        return HttpResponse.json(
          { error: { code: 'PROVIDER_CHECK_FAILED', detail: { reason: 'rate-limit' } } },
          { status: 400 },
        )
      return HttpResponse.json({ saved: true })
    }),
  )
  mount()
  const user = userEvent.setup()
  await user.type(await startCustom(user), 'river')
  await user.type(screen.getByLabelText('Display name'), 'River')
  await user.type(screen.getByLabelText('Base URL'), 'https://example.com/v1')
  await user.type(screen.getByLabelText('API key'), 'private-test-key')
  const save = screen.getByRole('button', { name: 'Save provider' })
  await user.click(save)
  expect(await screen.findByRole('alert')).toHaveTextContent('The provider rate limit is reached')
  expect(screen.getByLabelText('API key')).toHaveValue('private-test-key')
  await waitFor(() => expect(save).toBeEnabled())
  await user.click(save)
  await waitFor(() => expect(bodies).toHaveLength(2))
  expect(bodies[0]).toMatchObject({ key: 'private-test-key' })
  expect(bodies[1]).toMatchObject({ key: 'private-test-key' })
  await waitFor(() => expect(screen.getByLabelText('API key')).toHaveValue(''))
})

it('shows a catalog failure reason and keeps the draft key and controls usable', async () => {
  let calls = 0
  server.use(
    http.post(`${origin}/api/providers/catalog`, () => {
      calls++
      return HttpResponse.json(
        { error: { code: 'CATALOG_UNAVAILABLE', detail: { reason: 'refused' } } },
        { status: 400 },
      )
    }),
  )
  mount()
  const user = userEvent.setup()
  await user.type(await startCustom(user), 'river')
  await user.type(screen.getByLabelText('Display name'), 'River')
  await user.type(screen.getByLabelText('Base URL'), 'https://example.com/v1')
  await user.type(screen.getByLabelText('API key'), 'private-test-key')
  await user.click(screen.getByRole('button', { name: 'Get model catalog' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('The provider refused the key')
  expect(calls).toBe(1)
  expect(screen.getByLabelText('API key')).toHaveValue('private-test-key')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Get model catalog' })).toBeEnabled())
})

it('replaces a failed connection test with a successful result after a retry', async () => {
  let calls = 0
  server.use(
    http.post(`${origin}/api/providers/test`, () => {
      calls++
      if (calls === 1) return HttpResponse.json({ error: { code: 'PROVIDER_KEY_REQUIRED' } }, { status: 400 })
      return HttpResponse.json({ ok: true, kind: 'ok', latencyMs: 95 })
    }),
  )
  mount()
  const user = userEvent.setup()
  await user.type(await startCustom(user), 'river')
  await user.type(screen.getByLabelText('Display name'), 'River')
  await user.type(screen.getByLabelText('Base URL'), 'https://example.com/v1')
  const button = screen.getByRole('button', { name: 'Test connection' })
  await user.click(button)
  expect(await screen.findByRole('alert')).toHaveTextContent('The provider needs a key')
  await waitFor(() => expect(button).toBeEnabled())
  await user.click(button)
  expect(await screen.findByRole('status')).toHaveTextContent('Connected (95 ms)')
  expect(screen.queryByRole('alert')).toBeNull()
})

it('keeps the draft guard when the selected provider is clicked again, and on Escape', async () => {
  mount()
  const user = userEvent.setup()
  await user.type(await startCustom(user), 'river')
  const nativeConfirm = vi.spyOn(window, 'confirm')
  await user.click(screen.getByRole('button', { name: 'Custom model API' }))
  expect(screen.queryByRole('dialog', { name: 'Discard the unsaved changes?' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Back to chat' }))
  const first = await screen.findByRole('dialog', { name: 'Discard the unsaved changes?' })
  await user.click(within(first).getByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Discard the unsaved changes?' })).toBeNull())
  const cancel = new Event('cancel', { cancelable: true })
  fireEvent(dialog(), cancel)
  expect(cancel.defaultPrevented).toBe(true)
  const second = await screen.findByRole('dialog', { name: 'Discard the unsaved changes?' })
  await user.click(within(second).getByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Discard the unsaved changes?' })).toBeNull())
  expect(dialog()).toBeInTheDocument()
  expect(screen.getByLabelText('Provider ID')).toHaveValue('river')
  expect(nativeConfirm).not.toHaveBeenCalled()
})

it('closes on Escape without a question when nothing changed', async () => {
  server.use(http.get(`${origin}/api/settings`, () => HttpResponse.json({ ...settings, providers: [river] })))
  const nativeConfirm = vi.spyOn(window, 'confirm')
  mount()
  await screen.findByRole('heading', { name: 'River' })
  fireEvent(dialog(), new Event('cancel', { cancelable: true }))
  await waitFor(() => expect(dialog()).toBeNull())
  expect(screen.queryByRole('dialog', { name: 'Discard the unsaved changes?' })).toBeNull()
  expect(nativeConfirm).not.toHaveBeenCalled()
})

it('keeps the screen behind the dialog only when it is the home screen or a chat', () => {
  expect(settingsBackground({ background: '/chats/abc' })).toBe('/chats/abc')
  expect(settingsBackground({ background: '/' })).toBe('/')
  expect(settingsBackground({ background: '//evil.example' })).toBe('/')
  expect(settingsBackground({ background: '/settings' })).toBe('/')
  expect(settingsBackground(undefined)).toBe('/')
})

const research = (configured: boolean, environmentKey = false) => ({
  provider: 'tavily',
  configured,
  environmentKey,
  freeOnly: true,
})

it('opens at the Tavily key when a chat asks to set up public sources, and lists Tavily with the providers', async () => {
  mount(undefined, '/settings/search')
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
  const key = await screen.findByLabelText('Tavily API key')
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
  const nativeConfirm = vi.spyOn(window, 'confirm')
  mount(undefined, '/settings/search')
  const user = userEvent.setup()
  expect(screen.queryByRole('button', { name: 'Remove the research configuration' })).toBeNull()
  await user.click(await screen.findByRole('button', { name: 'Check the key from .env' }))
  await waitFor(() => expect(screen.getByRole('button', { name: /^Tavily/ })).toHaveTextContent('Key from .env'))
  await user.click(screen.getByRole('button', { name: 'Remove the research configuration' }))
  const confirmDialog = await screen.findByRole('dialog', { name: 'Remove the research configuration?' })
  await user.click(within(confirmDialog).getByRole('button', { name: 'Remove configuration' }))
  await waitFor(() => expect(screen.getByRole('button', { name: /^Tavily/ })).toHaveTextContent('Not set up'))
  expect(bodies).toEqual([{ useEnvironment: true, expectedVersion: 2 }, { expectedVersion: 2 }])
  expect(nativeConfirm).not.toHaveBeenCalled()
})

it('says that the settings changed in a different place, reads them again and never sends the key again', async () => {
  let writes = 0
  server.use(
    http.put(`${origin}/api/research`, () => {
      writes++
      return HttpResponse.json({ error: { code: 'PREFERENCES_STALE' } }, { status: 409 })
    }),
  )
  mount(undefined, '/settings/search')
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Tavily API key'), 'tvly-private')
  await user.click(screen.getByRole('button', { name: 'Check and save the key' }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('changed in a different place'))
  expect(writes).toBe(1)
})
