// Checks the Wave 3 MCP settings pane, 4-mode composer mode chip, MCP and URL references in the composer menu,
// the readable ToolRow labels and the migrated ResearchDialog. Runs in Vitest and jsdom; MSW replaces only the Host
// HTTP boundary. The dialog shim gives showModal and close the standard open state and close event.
// Run: pnpm --filter @deckagent/local-web exec vitest run --configLoader native tests/ui/wave3-mcp-and-composer.test.tsx
import '@testing-library/jest-dom/vitest'
import type {
  ComposerMode,
  DeckChange,
  McpServerView,
  McpTemplate,
  ResearchSource,
  StoredActivity,
  WebPreferences,
  WebSettings,
} from '@deckagent/host-contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { useReducer, useRef, useState } from 'react'
import { MemoryRouter } from 'react-router'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { configureApiClient } from '../../src/api/client.ts'
import { ComposerMenu } from '../../src/components/composer-menu.tsx'
import { ModeChip } from '../../src/components/deck-workflow.tsx'
import { ResearchDialog } from '../../src/components/research-controls.tsx'
import type { ResearchDialogHandle } from '../../src/components/research-controls.tsx'
import { ToolRow } from '../../src/components/tool-row.tsx'
import { DeckScreens } from '../../src/hooks/use-deck-screens.ts'
import type { DeckApi } from '../../src/hooks/use-deck-model.ts'
import { SettingsDialog } from '../../src/pages/settings/settings-page.tsx'
import { composerMenuText, mcpSettingsText, researchText, urlRefText } from '../../src/text.ts'

const origin = 'http://localhost:4321'

const settings: WebSettings = {
  providers: [],
  builtIns: [],
  providersVersion: 0,
  preferencesVersion: 0,
  persistentKeys: true,
  runtime: { available: true },
}

const preferences: WebPreferences = { theme: 'light', background: 'none', version: 1 }

const templates: readonly McpTemplate[] = [
  {
    id: 'notion',
    label: 'Notion',
    description: 'Search and update Notion pages and databases.',
    category: 'docs',
    transport: 'http',
    authMode: 'oauth',
    url: 'https://mcp.notion.com/mcp',
  },
  {
    id: 'figma',
    label: 'Figma',
    description: 'Read Figma design context.',
    category: 'design',
    transport: 'http',
    authMode: 'oauth',
    url: 'https://mcp.figma.com/mcp',
  },
  {
    id: 'linear',
    label: 'Linear',
    description: 'Read and manage Linear issues.',
    category: 'issues',
    transport: 'http',
    authMode: 'oauth',
    url: 'https://mcp.linear.app/mcp',
  },
  {
    id: 'github',
    label: 'GitHub',
    description: 'Use the GitHub MCP server with a personal access token.',
    category: 'code',
    transport: 'http',
    authMode: 'none',
    url: 'https://api.githubcopilot.com/mcp/',
    headerFields: [{ key: 'Authorization', label: 'Personal Access Token', secret: true, required: true }],
  },
  {
    id: 'custom-remote',
    label: 'Custom remote server',
    description: 'Connect to a remote MCP server.',
    category: 'web',
    transport: 'http',
    authMode: 'oauth',
  },
  {
    id: 'custom-stdio',
    label: 'Custom local server',
    description: 'Launch a local MCP server process over stdio.',
    category: 'local',
    transport: 'stdio',
    authMode: 'none',
    command: 'npx',
    args: ['-y', '<package>'],
  },
]

function notionServer(overrides: Partial<McpServerView> = {}): McpServerView {
  return {
    id: 'notion',
    label: 'Notion',
    templateId: 'notion',
    transport: 'http',
    enabled: true,
    authMode: 'oauth',
    oauthStatus: 'disconnected',
    url: 'https://mcp.notion.com/mcp',
    timeoutMs: 60_000,
    toolCount: 2,
    ...overrides,
  }
}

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
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  vi.restoreAllMocks()
})

afterAll(() => server.close())

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

function useBaseSettingsHandlers() {
  server.use(
    http.get(`${origin}/api/settings`, () => HttpResponse.json(settings)),
    http.get(`${origin}/api/preferences`, () => HttpResponse.json(preferences)),
  )
}

function renderSettings() {
  configureApiClient({ origin, token: 'test-token' })
  return render(
    <QueryClientProvider client={client()}>
      <MemoryRouter initialEntries={[{ pathname: '/settings/mcp', state: { background: '/' } }]}>
        <SettingsDialog />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

it('saves the Notion template and runs Test & List Tools with a Read-only badge', async () => {
  useBaseSettingsHandlers()
  let servers: McpServerView[] = []
  let version = 0
  const saveBodies: unknown[] = []
  server.use(
    http.get(`${origin}/api/mcp/servers`, () => HttpResponse.json({ servers, version })),
    http.get(`${origin}/api/mcp/templates`, () => HttpResponse.json({ templates })),
    http.put(`${origin}/api/mcp/servers/:id`, async ({ request, params }) => {
      const body = (await request.json()) as Record<string, unknown>
      saveBodies.push(body)
      const saved = notionServer({
        id: String(params.id),
        label: String(body.label),
        transport: body.transport === 'stdio' ? 'stdio' : body.transport === 'sse' ? 'sse' : 'http',
        enabled: body.enabled === true,
        authMode: body.authMode === 'none' ? 'none' : 'oauth',
        url: typeof body.url === 'string' ? body.url : undefined,
        timeoutMs: typeof body.timeoutMs === 'number' ? body.timeoutMs : 60_000,
      })
      servers = [saved]
      version += 1
      return HttpResponse.json(saved)
    }),
    http.post(`${origin}/api/mcp/servers/notion/test`, () =>
      HttpResponse.json({
        ok: true,
        latencyMs: 42,
        tools: [
          { name: 'search_pages', description: 'Search Notion pages', readOnlyHint: true },
          { name: 'create_page', description: 'Create a page' },
        ],
      }),
    ),
  )
  renderSettings()
  const user = userEvent.setup()

  expect(await screen.findByRole('button', { name: /^Notion/ })).toBeInTheDocument()
  for (const template of templates) {
    expect(screen.getByRole('button', { name: new RegExp(`^${template.label}`) })).toBeInTheDocument()
  }
  await user.click(screen.getByRole('button', { name: /^Notion/ }))
  expect(screen.getByLabelText(mcpSettingsText.labels.serverId)).toHaveValue('notion')
  expect(screen.getByLabelText(mcpSettingsText.labels.name)).toHaveValue('Notion')
  expect(screen.getByLabelText(mcpSettingsText.labels.url)).toHaveValue('https://mcp.notion.com/mcp')
  expect(screen.getByLabelText(mcpSettingsText.labels.authMode)).toHaveValue('oauth')
  expect(screen.getByLabelText(mcpSettingsText.labels.timeoutSeconds)).toHaveValue(60)

  await user.click(screen.getByRole('button', { name: mcpSettingsText.actions.save }))
  await waitFor(() => expect(saveBodies).toHaveLength(1))
  expect(saveBodies[0]).toEqual({
    transport: 'http',
    label: 'Notion',
    templateId: 'notion',
    enabled: true,
    timeoutMs: 60_000,
    expectedVersion: 0,
    url: 'https://mcp.notion.com/mcp',
    authMode: 'oauth',
    headers: {},
    secretHeaderKeys: [],
  })

  const testButton = await screen.findByRole('button', { name: mcpSettingsText.actions.test })
  await waitFor(() => expect(testButton).toBeEnabled())
  await user.click(testButton)
  expect(await screen.findByText('Connected (42 ms, 2 tools)')).toBeVisible()
  expect(screen.getByText('search_pages')).toBeVisible()
  expect(screen.getByText(mcpSettingsText.readOnly)).toBeVisible()
})

it('connects OAuth and completes the manual code paste-back to Connected', async () => {
  useBaseSettingsHandlers()
  let current = notionServer()
  const completeBodies: unknown[] = []
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  server.use(
    http.get(`${origin}/api/mcp/servers`, () => HttpResponse.json({ servers: [current], version: 1 })),
    http.get(`${origin}/api/mcp/templates`, () => HttpResponse.json({ templates })),
    http.post(`${origin}/api/mcp/servers/notion/oauth/start`, () =>
      HttpResponse.json({
        authorizeUrl: 'https://auth.example/authorize',
        state: 'state-123',
        redirectUri: 'http://localhost/callback',
      }),
    ),
    http.post(`${origin}/api/mcp/servers/notion/oauth/complete`, async ({ request }) => {
      completeBodies.push(await request.json())
      current = notionServer({ oauthStatus: 'connected' })
      return HttpResponse.json(current)
    }),
  )
  renderSettings()
  const user = userEvent.setup()

  const connect = await screen.findByRole('button', { name: mcpSettingsText.actions.connect })
  await user.click(connect)
  await waitFor(() =>
    expect(open).toHaveBeenCalledWith('https://auth.example/authorize', '_blank', 'noopener,noreferrer'),
  )
  const code = await screen.findByLabelText(mcpSettingsText.oauthCode)
  await user.type(code, 'code-from-callback')
  await user.click(screen.getByRole('button', { name: mcpSettingsText.actions.complete }))
  await waitFor(() => expect(completeBodies).toEqual([{ code: 'code-from-callback', state: 'state-123' }]))
  await waitFor(() =>
    expect(screen.getAllByText(mcpSettingsText.oauthBadges.connected ?? 'Connected').length).toBeGreaterThan(0),
  )
  expect(screen.getByRole('button', { name: mcpSettingsText.actions.disconnect })).toBeVisible()
})

it('deletes a server only after the in-app ConfirmDialog', async () => {
  useBaseSettingsHandlers()
  let servers: McpServerView[] = [notionServer()]
  const deletes: unknown[] = []
  const nativeConfirm = vi.spyOn(window, 'confirm')
  server.use(
    http.get(`${origin}/api/mcp/servers`, () => HttpResponse.json({ servers, version: 1 })),
    http.get(`${origin}/api/mcp/templates`, () => HttpResponse.json({ templates })),
    http.delete(`${origin}/api/mcp/servers/:id`, async ({ request, params }) => {
      deletes.push(await request.json())
      servers = []
      return HttpResponse.json({ deleted: true, id: String(params.id) })
    }),
  )
  renderSettings()
  const user = userEvent.setup()

  await user.click(await screen.findByRole('button', { name: mcpSettingsText.actions.remove }))
  const confirm = await screen.findByRole('dialog', { name: mcpSettingsText.removeConfirmTitle })
  expect(nativeConfirm).not.toHaveBeenCalled()
  await user.click(within(confirm).getByRole('button', { name: mcpSettingsText.removeConfirmLabel }))
  await waitFor(() => expect(deletes).toEqual([{ expectedVersion: 1 }]))
  expect(await screen.findByText(mcpSettingsText.noServers)).toBeVisible()
})

it('submits saved blank non-secret env rows so unchanged values stay and removed rows stay deleted', async () => {
  useBaseSettingsHandlers()
  const existing: McpServerView = {
    id: 'local-keep',
    label: 'Local keep',
    transport: 'stdio',
    enabled: true,
    authMode: 'none',
    oauthStatus: 'not-required',
    command: 'node',
    args: ['server.js'],
    envKeys: ['MODE', 'KEEP'],
    secretEnvKeys: ['API_TOKEN'],
    timeoutMs: 60_000,
    toolCount: 1,
  }
  const saveBodies: unknown[] = []
  server.use(
    http.get(`${origin}/api/mcp/servers`, () => HttpResponse.json({ servers: [existing], version: 1 })),
    http.get(`${origin}/api/mcp/templates`, () => HttpResponse.json({ templates })),
    http.put(`${origin}/api/mcp/servers/:id`, async ({ request }) => {
      saveBodies.push(await request.json())
      return HttpResponse.json(existing)
    }),
  )
  renderSettings()
  const user = userEvent.setup()
  const secretValue = await screen.findByLabelText('Environment variables value 1')
  expect(secretValue).toHaveValue('')
  await user.type(secretValue, 'next-secret')
  const removeButtons = screen.getAllByRole('button', { name: mcpSettingsText.actions.removeRow })
  expect(removeButtons).toHaveLength(3)
  await user.click(removeButtons[2] as HTMLElement)
  await user.click(screen.getByRole('button', { name: mcpSettingsText.actions.save }))
  await waitFor(() => expect(saveBodies).toHaveLength(1))
  expect(saveBodies[0]).toMatchObject({
    transport: 'stdio',
    env: { API_TOKEN: 'next-secret', MODE: '' },
    secretEnvKeys: ['API_TOKEN'],
  })
})

it('clears all env rows and secret keys when the last rows are deleted', async () => {
  useBaseSettingsHandlers()
  const existing: McpServerView = {
    id: 'local-clear',
    label: 'Local clear',
    transport: 'stdio',
    enabled: true,
    authMode: 'none',
    oauthStatus: 'not-required',
    command: 'node',
    args: ['server.js'],
    envKeys: ['MODE'],
    secretEnvKeys: ['API_TOKEN'],
    timeoutMs: 60_000,
    toolCount: 1,
  }
  const saveBodies: unknown[] = []
  server.use(
    http.get(`${origin}/api/mcp/servers`, () => HttpResponse.json({ servers: [existing], version: 1 })),
    http.get(`${origin}/api/mcp/templates`, () => HttpResponse.json({ templates })),
    http.put(`${origin}/api/mcp/servers/:id`, async ({ request }) => {
      saveBodies.push(await request.json())
      return HttpResponse.json(existing)
    }),
  )
  renderSettings()
  const user = userEvent.setup()
  await screen.findByLabelText('Environment variables value 1')
  let removeButtons = screen.getAllByRole('button', { name: mcpSettingsText.actions.removeRow })
  expect(removeButtons).toHaveLength(2)
  await user.click(removeButtons[1] as HTMLElement)
  removeButtons = screen.getAllByRole('button', { name: mcpSettingsText.actions.removeRow })
  expect(removeButtons).toHaveLength(1)
  await user.click(removeButtons[0] as HTMLElement)
  await user.click(screen.getByRole('button', { name: mcpSettingsText.actions.save }))
  await waitFor(() => expect(saveBodies).toHaveLength(1))
  expect(saveBodies[0]).toMatchObject({ env: {}, secretEnvKeys: [] })
})

it('clears all header rows and secret keys when the last rows are deleted', async () => {
  useBaseSettingsHandlers()
  const existing: McpServerView = {
    id: 'remote-clear',
    label: 'Remote clear',
    transport: 'http',
    enabled: true,
    authMode: 'none',
    oauthStatus: 'not-required',
    url: 'https://example.com/mcp',
    headerKeys: ['X-Mode'],
    secretHeaderKeys: ['X-Token'],
    timeoutMs: 60_000,
    toolCount: 1,
  }
  const saveBodies: unknown[] = []
  server.use(
    http.get(`${origin}/api/mcp/servers`, () => HttpResponse.json({ servers: [existing], version: 1 })),
    http.get(`${origin}/api/mcp/templates`, () => HttpResponse.json({ templates })),
    http.put(`${origin}/api/mcp/servers/:id`, async ({ request }) => {
      saveBodies.push(await request.json())
      return HttpResponse.json(existing)
    }),
  )
  renderSettings()
  const user = userEvent.setup()
  await screen.findByLabelText('Headers value 1')
  let removeButtons = screen.getAllByRole('button', { name: mcpSettingsText.actions.removeRow })
  expect(removeButtons).toHaveLength(2)
  await user.click(removeButtons[1] as HTMLElement)
  removeButtons = screen.getAllByRole('button', { name: mcpSettingsText.actions.removeRow })
  expect(removeButtons).toHaveLength(1)
  await user.click(removeButtons[0] as HTMLElement)
  await user.click(screen.getByRole('button', { name: mcpSettingsText.actions.save }))
  await waitFor(() => expect(saveBodies).toHaveLength(1))
  expect(saveBodies[0]).toMatchObject({ headers: {}, secretHeaderKeys: [] })
})

function ModeChipHarness() {
  const [mode, setMode] = useState<ComposerMode>('chat')
  return (
    <>
      <ModeChip mode={mode} busy={false} onModeChange={setMode} />
      <output data-testid="mode">{mode}</output>
    </>
  )
}

it('switches the mode chip across Chat, Deck, Plan and Research with readable descriptions', async () => {
  render(<ModeChipHarness />)
  const user = userEvent.setup()
  const choose = async (expected: string, item: RegExp) => {
    await user.click(screen.getByRole('button', { name: `Conversation mode: ${expected}` }))
    await user.click(await screen.findByRole('menuitemradio', { name: item }))
  }

  expect(screen.getByTestId('mode')).toHaveTextContent('chat')
  await user.click(screen.getByRole('button', { name: 'Conversation mode: Chat' }))
  for (const [label, description] of [
    ['Chat', 'Ask, write and discuss'],
    ['Deck', 'Answer questions, review the outline, build slides'],
    ['Plan', 'Read-only planning'],
    ['Research', 'Web search & URL fetch'],
  ] as const) {
    const item = screen.getByRole('menuitemradio', { name: new RegExp(`^${label}`) })
    expect(item).toHaveTextContent(description)
  }
  await user.click(screen.getByRole('menuitemradio', { name: /^Deck/ }))
  expect(screen.getByRole('button', { name: 'Conversation mode: Deck' })).toBeVisible()
  expect(screen.getByTestId('mode')).toHaveTextContent('deck')

  await choose('Deck', /^Plan/)
  expect(screen.getByRole('button', { name: 'Conversation mode: Plan' })).toBeVisible()
  expect(screen.getByTestId('mode')).toHaveTextContent('plan')

  await choose('Plan', /^Research/)
  expect(screen.getByRole('button', { name: 'Conversation mode: Research' })).toBeVisible()
  expect(screen.getByTestId('mode')).toHaveTextContent('research')
})

const idleDeck: DeckApi = {
  snapshot: async id => ({ sessionId: id, deckId: id, outlineId: null, version: 0, slides: [] }),
  content: async () => {
    throw new Error('NO_CONTENT')
  },
  async *watch(id, signal): AsyncGenerator<DeckChange> {
    yield { sessionId: id, deckId: id, version: 0 }
    await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
  },
}

function ComposerMenuHarness(props: { readonly onAddUrlRef: (url: string, label?: string) => void }) {
  const [, force] = useReducer((n: number) => n + 1, 0)
  const [mcpServerIds, setMcpServerIds] = useState<readonly string[]>([])
  const [urls, setUrls] = useState<readonly string[]>([])
  const deck = useRef<DeckScreens | undefined>(undefined)
  if (!deck.current) {
    const instance: DeckScreens = new DeckScreens(
      () => force(),
      idleDeck,
      async () => {
        throw new Error('NO_INTERVIEW')
      },
    )
    deck.current = instance
  }
  return (
    <>
      <ComposerMenu
        deck={deck.current}
        proposal={undefined}
        busy={false}
        files={{ disabled: false, onAdd: () => {} }}
        research={{
          configured: true,
          checked: false,
          disabled: false,
          sourcesDisabled: false,
          onChange: () => {},
          onSettings: () => {},
          onSources: () => {},
        }}
        mcpServerIds={mcpServerIds}
        onToggleMcpServer={serverId =>
          setMcpServerIds(current =>
            current.includes(serverId) ? current.filter(item => item !== serverId) : [...current, serverId],
          )
        }
        urlCount={urls.length}
        onAddUrlRef={(url, label) => {
          setUrls(current => [...current, url])
          props.onAddUrlRef(url, label)
        }}
      />
    </>
  )
}

it('toggles an MCP server, rejects http URLs, adds an https URL and shows icon plus text pills', async () => {
  configureApiClient({ origin, token: 'test-token' })
  server.use(http.get(`${origin}/api/mcp/servers`, () => HttpResponse.json({ servers: [notionServer()], version: 1 })))
  const onAddUrlRef = vi.fn()
  render(
    <QueryClientProvider client={client()}>
      <ComposerMenuHarness onAddUrlRef={onAddUrlRef} />
    </QueryClientProvider>,
  )
  const user = userEvent.setup()

  await user.click(screen.getByRole('button', { name: composerMenuText.open }))
  const mcp = await screen.findByRole('menuitemcheckbox', { name: 'Notion' })
  expect(mcp).not.toBeChecked()
  await user.click(mcp)
  expect(mcp).toBeChecked()
  const mcpPill = screen.getByRole('button', { name: composerMenuText.mcpPillLabel(1) })
  expect(mcpPill).toHaveTextContent('1 MCP')
  expect(mcpPill.querySelector('svg')).not.toBeNull()

  await user.click(screen.getByRole('menuitem', { name: composerMenuText.addUrl }))
  const dialog = await screen.findByRole('dialog', { name: urlRefText.title })
  const urlInput = within(dialog).getByLabelText(urlRefText.label)
  await user.type(urlInput, 'http://example.com/page')
  await user.click(within(dialog).getByRole('button', { name: urlRefText.add }))
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(urlRefText.invalid)
  expect(onAddUrlRef).not.toHaveBeenCalled()

  await user.clear(urlInput)
  await user.type(urlInput, 'https://example.com/page')
  await user.type(within(dialog).getByLabelText(urlRefText.labelField), 'Example page')
  await user.click(within(dialog).getByRole('button', { name: urlRefText.add }))
  await waitFor(() => expect(onAddUrlRef).toHaveBeenCalledWith('https://example.com/page', 'Example page'))
  const urlPill = screen.getByRole('button', { name: composerMenuText.urlPillLabel(1) })
  expect(urlPill).toHaveTextContent('1 URL')
  expect(urlPill.querySelector('svg')).not.toBeNull()
})

function ResearchHarness() {
  const ref = useRef<ResearchDialogHandle>(null)
  return (
    <>
      <button type="button" onClick={() => ref.current?.openSources()}>
        Open sources
      </button>
      <ResearchDialog ref={ref} chatId="chat-1" />
    </>
  )
}

it('renders readable MCP and fetch_url ToolRow labels and ResearchDialog provider badges with primitive buttons', async () => {
  const mcp: StoredActivity = {
    requestId: 'req-1',
    sequence: 1,
    id: 'tool-mcp',
    label: 'mcp__notion__search_pages',
    type: 'tool',
    status: 'completed',
  }
  const fetch: StoredActivity = {
    requestId: 'req-1',
    sequence: 2,
    id: 'tool-fetch',
    label: 'fetch_url',
    type: 'tool',
    status: 'completed',
  }
  const view = render(
    <div>
      <ToolRow activity={mcp} nowMs={0} />
      <ToolRow activity={fetch} nowMs={0} />
    </div>,
  )
  expect(screen.getByText('notion: search_pages')).toBeVisible()
  expect(screen.getByText('Fetch web page')).toBeVisible()
  expect(view.container.querySelector('[data-category="mcp"]')).not.toBeNull()

  configureApiClient({ origin, token: 'test-token' })
  const sources: readonly ResearchSource[] = [
    {
      title: 'Tavily result',
      url: 'https://example.com/tavily',
      content: 'Tavily excerpt',
      sourceId: 'src-1',
      retrievedAt: '2026-12-30T12:00:00.000Z',
      provider: 'tavily',
    },
    {
      title: 'Brave result',
      url: 'https://example.com/brave',
      content: 'Brave excerpt',
      sourceId: 'src-2',
      retrievedAt: '2026-12-30T12:01:00.000Z',
      provider: 'brave',
    },
    {
      title: 'Exa result',
      url: 'https://example.com/exa',
      content: 'Exa excerpt',
      sourceId: 'src-3',
      retrievedAt: '2026-12-30T12:02:00.000Z',
      provider: 'exa',
    },
    {
      title: 'SearXNG result',
      url: 'https://example.com/searxng',
      content: 'SearXNG excerpt',
      sourceId: 'src-4',
      retrievedAt: '2026-12-30T12:03:00.000Z',
      provider: 'searxng',
    },
    {
      title: 'Fetched page',
      url: 'https://example.com/page',
      content: 'Page excerpt',
      sourceId: 'src-5',
      retrievedAt: '2026-12-30T12:04:00.000Z',
      provider: 'web-fetch',
    },
  ]
  server.use(http.get(`${origin}/api/sessions/chat-1/research-sources`, () => HttpResponse.json(sources)))
  render(
    <QueryClientProvider client={client()}>
      <ResearchHarness />
    </QueryClientProvider>,
  )
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Open sources' }))
  const dialog = await screen.findByRole('dialog', { name: researchText.sources })
  expect(await within(dialog).findByText(researchText.found)).toBeVisible()
  for (const provider of ['tavily', 'brave', 'exa', 'searxng', 'web-fetch'] as const) {
    expect(within(dialog).getByText(researchText.sourceProviders[provider] ?? provider)).toBeVisible()
  }
  const buttons = within(dialog).getAllByRole('button')
  expect(buttons.length).toBeGreaterThan(0)
  for (const button of buttons) expect(button).toHaveAttribute('data-slot', 'button')
})
