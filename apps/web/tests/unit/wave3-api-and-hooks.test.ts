// Checks the Wave 3 Browser API and conversation gates: the `mcp` change-feed prefix, the MCP client fetch and
// decoder functions, approval decisions with refusal guidance and linked folders, the multi-runtime sendBlocked gate
// and the exhaustive error text map. Runs in Vitest with jsdom and MSW at the HTTP boundary; the only fake is the
// Host HTTP server, so apiFetch and apiJson run unchanged.
// Run: corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/unit/wave3-api-and-hooks.test.ts
// Expected values come from the Wave 3 Task 10 requirements and the Host HTTP contract.
import type { ModelSelection, WebPreferences, WebSettings, WebSession } from '@deckagent/host-contracts'
import { QueryClient } from '@tanstack/react-query'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest'
import { queryKeyPrefixesForNotice } from '../../src/api/changes.ts'
import { CLIENT_ERROR_CODES, configureApiClient } from '../../src/api/client.ts'
import { saveDraft } from '../../src/api/drafts.ts'
import {
  completeMcpOAuth,
  disconnectMcpOAuth,
  listMcpServers,
  listMcpTemplates,
  mcpKeys,
  removeMcpServer,
  saveMcpServer,
  startMcpOAuth,
  testMcpServer,
} from '../../src/api/mcp.ts'
import { preferencesKeys } from '../../src/api/preferences.ts'
import { providersKeys } from '../../src/api/providers.ts'
import { decideApproval, enqueueRequest, sendRequest } from '../../src/api/requests.ts'
import { Conversation, sendBlocked } from '../../src/hooks/use-conversation.ts'
import type { ConversationDeck } from '../../src/hooks/use-conversation.ts'
import { conversationText, errorText } from '../../src/text.ts'

const origin = 'http://127.0.0.1:4321'
const server = setupServer()

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

const serverView = {
  id: 'docs',
  label: 'Docs server',
  transport: 'stdio',
  enabled: true,
  authMode: 'none',
  oauthStatus: 'not-required',
  command: 'npx',
  args: ['-y', 'docs-mcp'],
  timeoutMs: 30_000,
}

it("maps the 'mcp' change notice to the MCP and settings query prefixes", () => {
  expect(queryKeyPrefixesForNotice({ topic: 'mcp', key: 'host', version: 7 })).toEqual([['mcp'], ['settings']])
  expect(mcpKeys.all).toEqual(['mcp'])
  expect(mcpKeys.servers).toEqual(['mcp', 'servers'])
  expect(mcpKeys.templates).toEqual(['mcp', 'templates'])
})

it('mcp.ts lists, saves, tests, removes and completes OAuth with decoded responses', async () => {
  configureApiClient({ origin, token: 'secret-token' })
  const bodies: unknown[] = []
  const paths: string[] = []
  let saveBody: unknown
  let completeBody: unknown

  server.use(
    http.get(`${origin}/api/mcp/servers`, ({ request }) => {
      expect(request.headers.get('authorization')).toBe('Bearer secret-token')
      paths.push('list')
      return HttpResponse.json({ servers: [serverView], version: 4 })
    }),
    http.get(`${origin}/api/mcp/templates`, ({ request }) => {
      expect(request.headers.get('authorization')).toBe('Bearer secret-token')
      paths.push('templates')
      return HttpResponse.json({
        templates: [
          {
            id: 'local-docs',
            label: 'Docs',
            description: 'Read local docs',
            category: 'docs',
            transport: 'stdio',
            authMode: 'none',
            command: 'npx',
            args: ['-y', 'docs-mcp'],
          },
        ],
      })
    }),
    http.put(`${origin}/api/mcp/servers/docs`, async ({ request }) => {
      saveBody = await request.json()
      paths.push('save')
      return HttpResponse.json(serverView)
    }),
    http.post(`${origin}/api/mcp/servers/docs/test`, () => {
      paths.push('test')
      return HttpResponse.json({
        ok: true,
        latencyMs: 42,
        tools: [{ name: 'search_docs', description: 'Search docs', readOnlyHint: true }],
      })
    }),
    http.post(`${origin}/api/mcp/servers/docs/oauth/start`, () => {
      paths.push('oauth-start')
      return HttpResponse.json({
        authorizeUrl: 'https://auth.example/authorize?state=s1',
        state: 's1',
        redirectUri: 'http://127.0.0.1:4321/api/mcp/oauth/callback',
      })
    }),
    http.post(`${origin}/api/mcp/servers/docs/oauth/complete`, async ({ request }) => {
      completeBody = await request.json()
      paths.push('oauth-complete')
      return HttpResponse.json({ ...serverView, authMode: 'oauth', oauthStatus: 'connected' })
    }),
    http.post(`${origin}/api/mcp/servers/docs/oauth/disconnect`, () => {
      paths.push('oauth-disconnect')
      return HttpResponse.json({ ...serverView, authMode: 'oauth', oauthStatus: 'disconnected' })
    }),
    http.delete(`${origin}/api/mcp/servers/docs`, async ({ request }) => {
      bodies.push(await request.json())
      paths.push('remove')
      return HttpResponse.json({ deleted: true, id: 'docs' })
    }),
  )

  const listed = await listMcpServers()
  expect(listed.version).toBe(4)
  expect(listed.servers[0]?.id).toBe('docs')
  expect(listed.servers[0]?.envKeys).toBeUndefined()

  const templates = await listMcpTemplates()
  expect(templates.templates[0]?.id).toBe('local-docs')

  const saved = await saveMcpServer('docs', {
    transport: 'stdio',
    label: 'Docs server',
    enabled: true,
    expectedVersion: 3,
    command: 'npx',
    args: ['-y', 'docs-mcp'],
  })
  expect(saveBody).toEqual({
    transport: 'stdio',
    label: 'Docs server',
    enabled: true,
    expectedVersion: 3,
    command: 'npx',
    args: ['-y', 'docs-mcp'],
  })
  expect(saved.label).toBe('Docs server')

  const tested = await testMcpServer('docs')
  expect(tested.ok).toBe(true)
  expect(tested.latencyMs).toBe(42)
  expect(tested.tools[0]?.readOnlyHint).toBe(true)

  const oauth = await startMcpOAuth('docs')
  expect(oauth.state).toBe('s1')
  expect(oauth.authorizeUrl).toContain('auth.example')

  const completed = await completeMcpOAuth('docs', { code: 'code-1', state: 's1' })
  expect(completeBody).toEqual({ code: 'code-1', state: 's1' })
  expect(completed.oauthStatus).toBe('connected')

  const disconnected = await disconnectMcpOAuth('docs')
  expect(disconnected.oauthStatus).toBe('disconnected')

  const removed = await removeMcpServer('docs', 6)
  expect(bodies).toEqual([{ expectedVersion: 6 }])
  expect(removed).toEqual({ deleted: true, id: 'docs' })
  expect(paths).toEqual([
    'list',
    'templates',
    'save',
    'test',
    'oauth-start',
    'oauth-complete',
    'oauth-disconnect',
    'remove',
  ])
})

it('decideApproval sends guidance with refuse and accepts link-folder, and requests pass mode and URL refs', async () => {
  configureApiClient({ origin, token: 'secret-token' })
  const approvalBodies: unknown[] = []
  let requestBody: unknown
  let queuedBody: unknown
  let draftBody: unknown

  server.use(
    http.post(`${origin}/api/requests/req-1/approvals/app-1/decision`, async ({ request }) => {
      approvalBodies.push(await request.json())
      return HttpResponse.json({
        approvalId: 'app-1',
        requestId: 'req-1',
        operation: 'web-fetch',
        target: 'https://example.com',
        reason: 'Read a page',
        state: approvalBodies.length === 2 ? 'allowed' : 'refused',
        ...(approvalBodies.length === 1 ? { guidance: 'Use the saved file instead.' } : {}),
      })
    }),
    http.post(`${origin}/api/requests`, async ({ request }) => {
      requestBody = await request.json()
      return HttpResponse.json(
        { requestId: 'req-1', sessionId: 'chat-1', status: 'active', text: '', sequence: 0 },
        { status: 202 },
      )
    }),
    http.post(`${origin}/api/sessions/chat-1/queue`, async ({ request }) => {
      queuedBody = await request.json()
      return HttpResponse.json(
        {
          requestId: 'req-2',
          sessionId: 'chat-1',
          input: 'Queued',
          queueOrder: 1,
          createdAt: '2026-12-31T00:00:00.000Z',
        },
        { status: 201 },
      )
    }),
    http.put(`${origin}/api/sessions/chat-1/draft`, async ({ request }) => {
      draftBody = await request.json()
      return HttpResponse.json({ sessionId: 'chat-1', text: 'Draft', revision: 2, attachmentIds: [], attachments: [] })
    }),
  )

  const refused = await decideApproval('req-1', 'app-1', {
    decision: 'refuse',
    guidance: 'Use the saved file instead.',
  })
  expect(approvalBodies[0]).toEqual({ decision: 'refuse', guidance: 'Use the saved file instead.' })
  expect(refused.state).toBe('refused')
  expect(refused.guidance).toBe('Use the saved file instead.')

  const linked = await decideApproval('req-1', 'app-1', { decision: 'link-folder' })
  expect(approvalBodies[1]).toEqual({ decision: 'link-folder' })
  expect(linked.decisionScope).toBeUndefined()
  expect(linked.state).toBe('allowed')

  const urlRef = { kind: 'url' as const, url: 'https://example.com/page', label: 'Page' }
  await sendRequest({
    sessionId: 'chat-1',
    input: 'Read this',
    mode: 'research',
    mcpServerIds: ['docs'],
    contextRefs: [urlRef],
  })
  expect(requestBody).toMatchObject({
    sessionId: 'chat-1',
    mode: 'research',
    mcpServerIds: ['docs'],
    contextRefs: [urlRef],
  })

  await enqueueRequest('chat-1', {
    sessionId: 'chat-1',
    input: 'Queued',
    mode: 'plan',
    mcpServerIds: ['docs'],
    contextRefs: [urlRef],
  })
  expect(queuedBody).toMatchObject({
    sessionId: 'chat-1',
    mode: 'plan',
    mcpServerIds: ['docs'],
    contextRefs: [urlRef],
  })

  await saveDraft('chat-1', 'Draft', 1, undefined, [urlRef], false, 'research', ['docs'])
  expect(draftBody).toEqual({
    text: 'Draft',
    expectedRevision: 1,
    contextRefs: [urlRef],
    publicResearch: false,
    mode: 'research',
    mcpServerIds: ['docs'],
  })
})

it('sendBlocked accepts ready CLI runtimes, blocks missing CLI auth and keeps BYOK gating', () => {
  const baseSettings: WebSettings = {
    providers: [],
    builtIns: [],
    providersVersion: 1,
    preferencesVersion: 1,
    persistentKeys: true,
    runtime: { available: false, reason: 'RUNTIME_UNAVAILABLE' },
  }
  const claudeRuntime = {
    id: 'claude-code',
    label: 'Claude Code (Subscription)',
    kind: 'cli-subscription' as const,
    available: true,
    authStatus: 'ok' as const,
    models: [{ id: 'sonnet', label: 'Claude Sonnet' }],
  }
  const codexRuntime = {
    id: 'codex',
    label: 'Codex CLI (Subscription)',
    kind: 'cli-subscription' as const,
    available: true,
    authStatus: 'missing' as const,
    authHint: 'Run `codex login` in a terminal, then click Rescan.',
    models: [{ id: 'gpt-5.4', label: 'GPT-5.4' }],
  }
  const claudeSelection: ModelSelection = { runtimeId: 'claude-code', provider: 'claude-code', model: 'sonnet' }
  const codexSelection: ModelSelection = { runtimeId: 'codex', provider: 'codex', model: 'gpt-5.4' }

  expect(
    sendBlocked(undefined, { ...baseSettings, runtimes: [claudeRuntime, codexRuntime] }, claudeSelection),
  ).toBeUndefined()

  const claudeChat: WebSession = {
    sessionId: 'chat-1',
    workspaceId: 'default',
    createdAt: '2026-12-31T00:00:00.000Z',
    updatedAt: '2026-12-31T00:00:00.000Z',
    messageCount: 1,
    readable: true,
    selectable: false,
    selection: claudeSelection,
  }
  expect(sendBlocked(claudeChat, { ...baseSettings, runtimes: [claudeRuntime, codexRuntime] })).toBeUndefined()

  const missing = sendBlocked(undefined, { ...baseSettings, runtimes: [claudeRuntime, codexRuntime] }, codexSelection)
  expect(missing).toContain('Codex CLI (Subscription) needs sign-in.')
  expect(missing).toContain('Run `codex login` in a terminal, then click Rescan.')
  expect(missing).toContain('DeckAgent keeps the draft.')

  const byokSettings: WebSettings = {
    ...baseSettings,
    runtime: { available: true },
    providers: [
      {
        id: 'river',
        displayName: 'River',
        protocol: 'chat-completions',
        baseUrl: 'https://example.com/v1',
        models: ['fast'],
        hasKey: true,
        keyAvailable: true,
        builtIn: false,
      },
    ],
  }
  expect(sendBlocked(undefined, byokSettings, { provider: 'river', model: 'fast' })).toBeUndefined()

  const missingModel = sendBlocked(undefined, byokSettings, { provider: 'river', model: 'missing' })
  expect(missingModel).toBe(
    'This chat has no selected model. Select a model to send requests. DeckAgent keeps the draft.',
  )

  const readyCliOnly: WebSettings = {
    ...baseSettings,
    runtime: { available: true },
    providers: [],
    runtimes: [claudeRuntime, codexRuntime],
  }
  expect(sendBlocked(undefined, readyCliOnly, undefined)).toBe(conversationText.noModel)
  expect(sendBlocked(undefined, readyCliOnly, undefined)).not.toBe(conversationText.noProviders)
  const noModelsByok: WebSettings = {
    ...readyCliOnly,
    providers: [{ ...byokSettings.providers[0]!, models: [] }],
  }
  expect(sendBlocked(undefined, noModelsByok, undefined)).toBe(conversationText.noModel)
})

const baseDeck: ConversationDeck = {
  briefVersion: undefined,
  preparingDeck: false,
  deck: undefined,
  openChat: () => {},
  openWorkflow: async () => {},
  refreshWorkflow: async () => {},
  requestRevision: () => {},
  command: () => undefined,
  hasAnswers: () => false,
  clearAnswers: () => {},
}

const preferencesWith = (defaultModel: ModelSelection | null): WebPreferences => ({
  theme: 'light',
  background: 'none',
  notifications: { desktop: false, sound: false },
  sendKey: 'enter',
  defaultModel,
  utilityModel: null,
  allowedLocalHosts: [],
  favoriteModels: [],
  onboardingDismissed: false,
  version: 1,
})

it('hydrates an unsent chat from a selectable preferences.defaultModel and keeps explicit or empty choices', async () => {
  const providerSettings: WebSettings['providers'][number] = {
    id: 'openai',
    displayName: 'OpenAI',
    protocol: 'responses',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-5', 'gpt-4o'],
    hasKey: true,
    keyAvailable: true,
    builtIn: false,
  }
  const settings: WebSettings = {
    providers: [providerSettings],
    builtIns: [],
    providersVersion: 1,
    preferencesVersion: 1,
    persistentKeys: true,
    runtime: { available: true },
  }
  const defaultModel: ModelSelection = { runtimeId: 'opencode', provider: 'openai', model: 'gpt-5' }
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cache.setQueryData(providersKeys.settings, settings)
  cache.setQueryData(preferencesKeys.all, preferencesWith(defaultModel))
  const conversation = new Conversation(cache, () => baseDeck, { openSettings: () => {}, missingChat: () => {} })
  await conversation.newChat()
  expect(conversation.selectedModel).toEqual(defaultModel)
  expect(sendBlocked(undefined, settings, conversation.selectedModel)).toBeUndefined()

  await conversation.chooseModel({ provider: 'openai', model: 'gpt-4o' })
  conversation.hydrateDefaultModel()
  expect(conversation.selectedModel).toEqual({ provider: 'openai', model: 'gpt-4o' })

  const emptyCache = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  emptyCache.setQueryData(providersKeys.settings, settings)
  emptyCache.setQueryData(preferencesKeys.all, preferencesWith(null))
  const withoutDefault = new Conversation(emptyCache, () => baseDeck, {
    openSettings: () => {},
    missingChat: () => {},
  })
  await withoutDefault.newChat()
  expect(withoutDefault.selectedModel).toBeUndefined()

  const claudeRuntime = {
    id: 'claude-code',
    label: 'Claude Code (Subscription)',
    kind: 'cli-subscription' as const,
    available: true,
    authStatus: 'ok' as const,
    models: [{ id: 'sonnet', label: 'Claude Sonnet' }],
  }
  const cliSettings: WebSettings = {
    ...settings,
    providers: [],
    runtime: { available: false, reason: 'RUNTIME_UNAVAILABLE' },
    runtimes: [claudeRuntime],
  }
  const cliModel: ModelSelection = { runtimeId: 'claude-code', provider: 'claude-code', model: 'sonnet' }
  const cliCache = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cliCache.setQueryData(providersKeys.settings, cliSettings)
  cliCache.setQueryData(preferencesKeys.all, preferencesWith(cliModel))
  const cliConversation = new Conversation(cliCache, () => baseDeck, {
    openSettings: () => {},
    missingChat: () => {},
  })
  await cliConversation.newChat()
  expect(cliConversation.selectedModel).toEqual(cliModel)
  expect(sendBlocked(undefined, cliSettings, cliConversation.selectedModel)).toBeUndefined()
})

it('errorText has a non-empty entry for every CLIENT_ERROR_CODES member and no extras', () => {
  const missing = CLIENT_ERROR_CODES.filter(code => {
    const value = errorText[code]
    return typeof value !== 'string' || value.trim().length === 0
  })
  expect(missing).toEqual([])
  expect(Object.keys(errorText).toSorted()).toEqual([...CLIENT_ERROR_CODES].toSorted())
  for (const code of [
    'MCP_INVALID_CONFIG',
    'MCP_OAUTH_FAILED',
    'WORKSPACE_LINKED_FOLDER_LIMIT',
    'PLAN_MODE_READ_ONLY',
    'TOOL_NAME_CONFLICT',
    'URL_BLOCKED',
    'URL_FETCH_LIMIT_EXCEEDED',
  ] as const) {
    expect(errorText[code].length).toBeGreaterThan(10)
  }
})
