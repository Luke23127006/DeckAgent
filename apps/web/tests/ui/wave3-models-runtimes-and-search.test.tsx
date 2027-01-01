// Checks the Wave 3 Models & Runtimes, General, Search & Sources, ModelPicker and Onboarding UI: the three runtime
// cards and per-runtime Rescan body, Azure apiVersion and Anthropic Base URL reset, Allowed LAN hosts saves, Default
// model runtimeId preservation and Utility model saves, Tavily freeOnly with SearXNG and Test search, favorite stars
// with a claude-code selection preserving runtimeId, and onboarding readiness from a ready CLI subscription runtime.
// Environment: Vitest with jsdom and Testing Library. MSW replaces the Host HTTP boundary; jsdom has no modal dialog,
// so showModal only sets the open attribute. There is no fake clock.
// Run: corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/ui/wave3-models-runtimes-and-search.test.tsx
// Expected values come from the Wave 3 Task 11 requirements and the Host HTTP contract.
import '@testing-library/jest-dom/vitest'
import type {
  ModelSelection,
  ProviderTemplate,
  RuntimeStatusView,
  WebPreferences,
  WebSettings,
} from '@deckagent/host-contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { MemoryRouter } from 'react-router'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { configureApiClient } from '../../src/api/client.ts'
import { ModelPicker } from '../../src/components/model-picker.tsx'
import { OnboardingCard } from '../../src/components/onboarding-card.tsx'
import { SettingsDialog } from '../../src/pages/settings/settings-page.tsx'
import { modelPickerText, onboardingText, runtimesText } from '../../src/text.ts'

const origin = 'http://localhost:4321'

const builtIns: readonly ProviderTemplate[] = [
  { id: 'openai', displayName: 'OpenAI', protocol: 'responses', baseUrl: 'https://api.openai.com/v1', needs: ['key'] },
  {
    id: 'anthropic',
    displayName: 'Anthropic',
    protocol: 'anthropic-messages',
    baseUrl: 'https://api.anthropic.com/v1',
    needs: ['key'],
  },
  {
    id: 'google',
    displayName: 'Google Gemini',
    protocol: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    needs: ['key'],
  },
  {
    id: 'deepseek',
    displayName: 'DeepSeek',
    protocol: 'chat-completions',
    baseUrl: 'https://api.deepseek.com',
    needs: ['key'],
  },
  {
    id: 'openrouter',
    displayName: 'OpenRouter',
    protocol: 'chat-completions',
    baseUrl: 'https://openrouter.ai/api/v1',
    needs: ['key'],
  },
  {
    id: 'azure',
    displayName: 'Azure OpenAI',
    protocol: 'azure',
    baseUrl: 'https://your-resource.openai.azure.com/openai',
    apiVersion: '2024-10-21',
    needs: ['key', 'baseUrl', 'apiVersion'],
  },
  {
    id: 'ollama',
    displayName: 'Ollama',
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:11434/v1',
    needs: [],
    keyless: true,
  },
  {
    id: 'lmstudio',
    displayName: 'LM Studio',
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:1234/v1',
    needs: [],
    keyless: true,
  },
  {
    id: 'vllm',
    displayName: 'vLLM',
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:8000/v1',
    needs: [],
    keyless: true,
  },
  { id: 'xai', displayName: 'xAI', protocol: 'chat-completions', baseUrl: 'https://api.x.ai/v1', needs: ['key'] },
  {
    id: 'mistral',
    displayName: 'Mistral',
    protocol: 'chat-completions',
    baseUrl: 'https://api.mistral.ai/v1',
    needs: ['key'],
  },
  {
    id: 'groq',
    displayName: 'Groq',
    protocol: 'chat-completions',
    baseUrl: 'https://api.groq.com/openai/v1',
    needs: ['key'],
  },
]

const runtimes: readonly RuntimeStatusView[] = [
  {
    id: 'opencode',
    label: 'OpenCode (API Keys)',
    kind: 'byok',
    available: true,
    authStatus: 'not-applicable',
    detail: { executablePath: 'C:\\opencode\\opencode.exe', version: '1.19.5' },
  },
  {
    id: 'claude-code',
    label: 'Claude Code (Subscription)',
    kind: 'cli-subscription',
    available: true,
    authStatus: 'ok',
    detail: { executablePath: 'C:\\claude\\claude.exe', version: '2.0.0' },
    models: [
      { id: 'sonnet', label: 'Claude Sonnet', capabilities: { contextWindow: 200_000 } },
      { id: 'default', label: 'Claude Code default' },
    ],
  },
  {
    id: 'codex',
    label: 'Codex CLI (Subscription)',
    kind: 'cli-subscription',
    available: true,
    authStatus: 'missing',
    authHint: 'Run `codex login` in a terminal, then click Rescan.',
    detail: { executablePath: 'C:\\codex\\codex.exe', version: '1.0.0' },
    models: [{ id: 'gpt-5.4', label: 'GPT-5.4' }],
  },
]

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

function baseSettings(overrides: Partial<WebSettings> = {}): WebSettings {
  return {
    providers: [river],
    builtIns,
    providersVersion: 5,
    preferencesVersion: 3,
    persistentKeys: true,
    runtime: { available: true, detail: { executablePath: 'C:\\opencode\\opencode.exe', version: '1.19.5' } },
    runtimes,
    allowedLocalHosts: [],
    ...overrides,
  }
}

function basePreferences(overrides: Partial<WebPreferences> = {}): WebPreferences {
  return {
    theme: 'light',
    background: 'none',
    sendKey: 'enter',
    notifications: { desktop: false, sound: false },
    defaultModel: null,
    utilityModel: null,
    allowedLocalHosts: [],
    favoriteModels: [],
    onboardingDismissed: false,
    version: 2,
    ...overrides,
  }
}

const server = setupServer()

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

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

function renderSettings(
  path: string,
  settings: WebSettings | (() => WebSettings),
  preferences: WebPreferences | (() => WebPreferences) = basePreferences(),
) {
  configureApiClient({ origin, token: 'test-token' })
  const currentSettings = typeof settings === 'function' ? settings : () => settings
  const currentPreferences = typeof preferences === 'function' ? preferences : () => preferences
  server.use(
    http.get(`${origin}/api/settings`, () => HttpResponse.json(currentSettings())),
    http.get(`${origin}/api/preferences`, () => HttpResponse.json(currentPreferences())),
  )
  return render(
    <QueryClientProvider client={client()}>
      <MemoryRouter initialEntries={[{ pathname: path, state: { background: '/' } }]}>
        <SettingsDialog />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

it('shows the three runtime cards in Models & Runtimes and posts the runtime id on Rescan', async () => {
  const checkBodies: unknown[] = []
  server.use(
    http.post(`${origin}/api/settings/runtime/check`, async ({ request }) => {
      checkBodies.push(await request.json())
      return HttpResponse.json({ runtime: baseSettings().runtime, runtimes })
    }),
  )
  renderSettings('/settings/models', baseSettings())
  const user = userEvent.setup()

  expect(await screen.findByRole('heading', { name: runtimesText.heading })).toBeVisible()
  const opencode = screen.getByText('OpenCode (API Keys)').closest('[data-runtime-card]') as HTMLElement
  const claude = screen.getByText('Claude Code (Subscription)').closest('[data-runtime-card]') as HTMLElement
  const codex = screen.getByText('Codex CLI (Subscription)').closest('[data-runtime-card]') as HTMLElement
  expect(opencode).toBeVisible()
  expect(claude).toBeVisible()
  expect(codex).toBeVisible()
  expect(within(opencode).getByText('Ready')).toBeVisible()
  expect(within(opencode).getByText('1.19.5')).toBeVisible()
  expect(within(opencode).getByText('C:\\opencode\\opencode.exe')).toBeVisible()
  expect(within(claude).getByText('Ready')).toBeVisible()
  expect(within(codex).getByText('Sign-in required')).toBeVisible()
  expect(within(codex).getByText('Run `codex login` in a terminal, then click Rescan.')).toBeVisible()

  await user.click(within(codex).getByRole('button', { name: runtimesText.rescan }))
  await waitFor(() => expect(checkBodies).toEqual([{ runtimeId: 'codex' }]))
})

it('saves Azure apiVersion and resets an overridden built-in Anthropic Base URL', async () => {
  const savedAnthropic = {
    id: 'anthropic',
    displayName: 'Anthropic',
    protocol: 'anthropic-messages' as const,
    baseUrl: 'https://proxy.example.com/v1',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    models: ['claude-sonnet-4'],
    hasKey: true,
    keyAvailable: true,
    builtIn: true,
  }
  const bodies: unknown[] = []
  renderSettings('/settings/models', baseSettings({ providers: [savedAnthropic] }))
  const user = userEvent.setup()
  server.use(
    http.put(`${origin}/api/providers/:id`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({ saved: true })
    }),
  )

  const urlInput = await screen.findByLabelText('Base URL')
  expect(urlInput).toHaveValue('https://proxy.example.com/v1')
  await user.click(screen.getByRole('button', { name: 'Reset default' }))
  expect(urlInput).toHaveValue('https://api.anthropic.com/v1')
  await user.click(screen.getByRole('button', { name: 'Save provider' }))
  await waitFor(() => expect(bodies).toHaveLength(1))
  expect(bodies[0]).toMatchObject({
    protocol: 'anthropic-messages',
    baseUrl: 'https://api.anthropic.com/v1',
    expectedVersion: 5,
  })

  await user.click(screen.getByRole('button', { name: /^Azure OpenAI/ }))
  const versionInput = await screen.findByLabelText('API version')
  expect(versionInput).toHaveValue('2024-10-21')
  await user.clear(versionInput)
  await user.type(versionInput, '2025-01-01')
  await user.type(screen.getByLabelText('API key'), 'azure-key')
  await user.click(screen.getByRole('button', { name: 'Save provider' }))
  await waitFor(() => expect(bodies).toHaveLength(2))
  expect(bodies[1]).toMatchObject({
    protocol: 'azure',
    apiVersion: '2025-01-01',
    baseUrl: 'https://your-resource.openai.azure.com/openai',
    new: true,
  })
})

it('saves exact Allowed LAN hosts through the preferences mutation', async () => {
  let preferences = basePreferences({ allowedLocalHosts: [], version: 2 })
  const bodies: unknown[] = []
  server.use(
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
  renderSettings('/settings/models', baseSettings({ allowedLocalHosts: [] }), () => preferences)
  const user = userEvent.setup()

  const input = await screen.findByLabelText('Host name or IP address')
  const addHost = screen.getByRole('button', { name: 'Add host' })
  await waitFor(() => expect(addHost).toBeEnabled())
  await user.type(input, '192.168.1.50')
  await user.click(addHost)
  await waitFor(() => expect(bodies).toHaveLength(1))
  expect(bodies[0]).toEqual({ allowedLocalHosts: ['192.168.1.50'], expectedVersion: 2 })
  await waitFor(() => expect(screen.getByText('192.168.1.50')).toBeVisible())
  expect(screen.getByRole('button', { name: 'Remove 192.168.1.50' })).toBeVisible()
})

it('saves a Default model with runtimeId claude-code and saves or clears the Utility model', async () => {
  let preferences = basePreferences({ defaultModel: null, utilityModel: null, version: 5 })
  const bodies: unknown[] = []
  server.use(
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
  renderSettings('/settings/general', baseSettings(), () => preferences)
  const user = userEvent.setup()

  const defaultSelect = await screen.findByLabelText('Default model')
  await waitFor(() => expect(defaultSelect).toBeEnabled())
  await user.selectOptions(
    defaultSelect,
    JSON.stringify({ runtimeId: 'claude-code', provider: 'claude-code', model: 'sonnet' }),
  )
  await waitFor(() =>
    expect(bodies).toContainEqual({
      defaultModel: { runtimeId: 'claude-code', provider: 'claude-code', model: 'sonnet' },
      expectedVersion: 5,
    }),
  )
  await waitFor(() =>
    expect(defaultSelect).toHaveValue(
      JSON.stringify({
        runtimeId: 'claude-code',
        provider: 'claude-code',
        model: 'sonnet',
      }),
    ),
  )

  const utilitySelect = screen.getByLabelText('Utility / Small model')
  await waitFor(() => expect(utilitySelect).toBeEnabled())
  await user.selectOptions(utilitySelect, JSON.stringify({ provider: 'river', model: 'deep' }))
  await waitFor(() =>
    expect(bodies).toContainEqual({
      utilityModel: { provider: 'river', model: 'deep' },
      expectedVersion: 6,
    }),
  )
  await waitFor(() => expect(utilitySelect).toBeEnabled())
  await user.selectOptions(utilitySelect, '')
  await waitFor(() =>
    expect(bodies).toContainEqual({
      utilityModel: null,
      expectedVersion: 7,
    }),
  )
})

it('shows an opencode-runtime defaultModel as selected in General settings', async () => {
  const openai = {
    id: 'openai',
    displayName: 'OpenAI',
    protocol: 'responses' as const,
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-5'],
    modelDescriptors: [
      {
        id: 'gpt-5',
        capabilities: { supportsReasoning: true, reasoningOptions: ['default', 'low', 'high'] },
      },
    ],
    hasKey: true,
    keyAvailable: true,
    builtIn: false,
  }
  renderSettings(
    '/settings/general',
    baseSettings({ providers: [openai] }),
    basePreferences({ defaultModel: { runtimeId: 'opencode', provider: 'openai', model: 'gpt-5' } }),
  )
  const defaultSelect = await screen.findByLabelText('Default model')
  await waitFor(() => expect(defaultSelect).toBeEnabled())
  expect(defaultSelect).toHaveValue(JSON.stringify({ provider: 'openai', model: 'gpt-5' }))
})

it('marks an opencode-runtime BYOK selection as selected with reasoning effort in ModelPicker', async () => {
  const openai = {
    id: 'openai',
    displayName: 'OpenAI',
    protocol: 'responses' as const,
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-5'],
    modelDescriptors: [
      {
        id: 'gpt-5',
        capabilities: { supportsReasoning: true, reasoningOptions: ['default', 'low', 'high'] },
      },
    ],
    hasKey: true,
    keyAvailable: true,
    builtIn: false,
  }
  configureApiClient({ origin, token: 'test-token' })
  server.use(http.get(`${origin}/api/preferences`, () => HttpResponse.json(basePreferences())))
  render(
    <QueryClientProvider client={client()}>
      <ModelPicker
        settings={baseSettings({ providers: [openai] })}
        selection={{ runtimeId: 'opencode', provider: 'openai', model: 'gpt-5' }}
        disabled={false}
        running={false}
        chatId="chat-1"
        onChoose={() => {}}
        onManage={() => {}}
        onAdd={() => {}}
      />
    </QueryClientProvider>,
  )
  expect(screen.getByLabelText(modelPickerText.selected)).toHaveValue(
    JSON.stringify({ provider: 'openai', model: 'gpt-5' }),
  )
  expect(screen.getByRole('button', { name: modelPickerText.choose })).toHaveTextContent('gpt-5')
  expect(screen.getByRole('combobox', { name: modelPickerText.reasoningEffort })).toHaveValue('default')
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: modelPickerText.choose }))
  expect(await screen.findByTitle('gpt-5')).toHaveAttribute('aria-pressed', 'true')
})

it('saves Tavily freeOnly, switches to SearXNG and runs Test search with latency status', async () => {
  let settings: WebSettings = baseSettings({
    providers: [river],
    preferencesVersion: 4,
    research: { provider: 'tavily', configured: true, environmentKey: false, freeOnly: true, hasKey: true },
  })
  const saveBodies: unknown[] = []
  const testBodies: unknown[] = []
  server.use(
    http.get(`${origin}/api/settings`, () => HttpResponse.json(settings)),
    http.put(`${origin}/api/research`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      saveBodies.push(body)
      const provider = body.provider === 'searxng' ? 'searxng' : 'tavily'
      settings = {
        ...settings,
        preferencesVersion: settings.preferencesVersion + 1,
        research: {
          provider,
          configured: true,
          environmentKey: false,
          freeOnly: provider === 'tavily' ? body.freeOnly === true : false,
          ...(typeof body.baseUrl === 'string' ? { baseUrl: body.baseUrl } : {}),
        },
      }
      return HttpResponse.json({ saved: true })
    }),
    http.post(`${origin}/api/research/test`, async ({ request }) => {
      testBodies.push(await request.json())
      return HttpResponse.json({ ok: true, latencyMs: 37 })
    }),
  )
  renderSettings('/settings/search', () => settings, basePreferences({ version: 4 }))
  const user = userEvent.setup()

  const freeOnly = await screen.findByRole('checkbox', { name: 'Restrict to free Researcher plan only' })
  expect(freeOnly).toBeChecked()
  await user.click(freeOnly)
  expect(freeOnly).not.toBeChecked()
  await user.type(screen.getByLabelText('Tavily API key'), 'tvly-private')
  await user.click(screen.getByRole('button', { name: 'Check and save the key' }))
  await waitFor(() => expect(saveBodies).toHaveLength(1))
  expect(saveBodies[0]).toEqual({ key: 'tvly-private', freeOnly: false, expectedVersion: 4 })

  await user.selectOptions(screen.getByLabelText('Search provider'), 'searxng')
  expect(await screen.findByRole('heading', { name: 'Public sources - SearXNG' })).toBeVisible()
  await user.type(screen.getByLabelText('Base URL'), 'http://127.0.0.1:8888')
  await user.click(screen.getByRole('button', { name: 'Test search' }))
  await waitFor(() => expect(testBodies).toEqual([{ provider: 'searxng', baseUrl: 'http://127.0.0.1:8888' }]))
  expect(await screen.findByText('Search connection works (37 ms)')).toBeVisible()
  expect(screen.getByText('Search connection works (37 ms)').closest('[role="status"]')).not.toBeNull()
  await user.click(screen.getByRole('button', { name: 'Save search settings' }))
  await waitFor(() => expect(saveBodies).toHaveLength(2))
  expect(saveBodies[1]).toEqual({ provider: 'searxng', baseUrl: 'http://127.0.0.1:8888', expectedVersion: 5 })
})

function PickerHarness(props: {
  readonly settings: WebSettings
  readonly onChoose: (selection: ModelSelection) => void
}) {
  return (
    <ModelPicker
      settings={props.settings}
      selection={undefined}
      disabled={false}
      running={false}
      chatId="chat-1"
      onChoose={props.onChoose}
      onManage={() => {}}
      onAdd={() => {}}
    />
  )
}

it('toggles a favorite star and selects a claude-code model with its runtimeId', async () => {
  let preferences = basePreferences({ favoriteModels: [], version: 3 })
  const favoriteBodies: unknown[] = []
  server.use(
    http.get(`${origin}/api/preferences`, () => HttpResponse.json(preferences)),
    http.put(`${origin}/api/preferences`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      favoriteBodies.push(body)
      const { expectedVersion: _expectedVersion, ...change } = body
      preferences = {
        ...preferences,
        ...(change as Partial<WebPreferences>),
        version: preferences.version + 1,
      }
      return HttpResponse.json(preferences)
    }),
  )
  const onChoose = vi.fn()
  configureApiClient({ origin, token: 'test-token' })
  const settings = baseSettings({
    providers: [
      {
        id: 'openai',
        displayName: 'OpenAI',
        protocol: 'responses',
        baseUrl: 'https://api.openai.com/v1',
        models: ['gpt-4o'],
        modelDescriptors: [{ id: 'gpt-4o', capabilities: { contextWindow: 128_000 } }],
        hasKey: true,
        keyAvailable: true,
        builtIn: false,
      },
    ],
  })
  render(
    <QueryClientProvider client={client()}>
      <PickerHarness settings={settings} onChoose={onChoose} />
    </QueryClientProvider>,
  )
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Select model' }))
  await screen.findByText('API Providers (OpenCode)')
  expect(screen.getByText('Subscription Runtimes')).toBeVisible()
  expect(screen.getByText('Sign in required')).toBeVisible()

  const addFavorite = screen.getByRole('button', { name: 'Add gpt-4o to favorites' })
  await waitFor(() => expect(addFavorite).toBeEnabled())
  await user.click(addFavorite)
  await waitFor(() => expect(favoriteBodies).toHaveLength(1))
  expect(favoriteBodies[0]).toEqual({
    favoriteModels: [{ provider: 'openai', model: 'gpt-4o' }],
    expectedVersion: 3,
  })
  await waitFor(() => expect(screen.getByText('Favorites')).toBeVisible())
  expect(screen.getByRole('button', { name: 'Remove gpt-4o from favorites' })).toBeInTheDocument()

  const sonnet = screen.getByTitle('sonnet')
  await user.click(sonnet)
  expect(onChoose).toHaveBeenLastCalledWith({
    runtimeId: 'claude-code',
    provider: 'claude-code',
    model: 'sonnet',
  })
})

it('marks onboarding model and runtime steps ready with 0 BYOK providers and a ready claude-code runtime', async () => {
  const settings = baseSettings({
    providers: [],
    runtime: { available: false, reason: 'RUNTIME_UNAVAILABLE' },
    runtimes,
  })
  const workspaceList = {
    workspaces: [{ id: 'default', name: 'Default', folder: null, isDefault: true, folderStatus: 'none' }],
    selectedId: 'default',
    version: 0,
  }
  configureApiClient({ origin, token: 'test-token' })
  server.use(
    http.get(`${origin}/api/settings`, () => HttpResponse.json(settings)),
    http.get(`${origin}/api/preferences`, () => HttpResponse.json(basePreferences())),
    http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaceList)),
    http.get(`${origin}/api/sessions`, () => HttpResponse.json([])),
  )
  render(
    <QueryClientProvider client={client()}>
      <MemoryRouter initialEntries={['/']}>
        <OnboardingCard />
      </MemoryRouter>
    </QueryClientProvider>,
  )

  const card = await screen.findByRole('region', { name: onboardingText.heading })
  const runtimeStep = card.querySelector('[data-onboarding-step="runtime"]') as HTMLElement
  const providerStep = card.querySelector('[data-onboarding-step="provider"]') as HTMLElement
  expect(runtimeStep).toHaveAttribute('data-state', 'done')
  expect(runtimeStep).toHaveTextContent(onboardingText.steps.runtime.ready)
  expect(providerStep).toHaveAttribute('data-state', 'done')
  expect(providerStep).toHaveTextContent(onboardingText.steps.provider.ready)
  expect(within(card).queryByRole('button', { name: onboardingText.addProvider })).toBeNull()
})
