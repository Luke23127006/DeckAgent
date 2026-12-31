/**
 * Tests: Wave 3 wire contracts and Zod decoders in `@deckagent/host-contracts` (modes, multi-scope approvals,
 * URL context references, Azure provider settings, LAN host allowlists, favorites/utility model, multi-provider
 * research configuration, MCP server payloads, and the `mcp` change topic).
 * Environment: compiled `@deckagent/host-contracts` `lib/index.js` in Node.js with zero external I/O.
 * Fault check: removing a schema constraint, boundary, or cross-field guard lets an invalid payload decode or
 * drops a preserved Wave 3 field; the assertions below fail.
 * Run: `pnpm build && node --test tests/unit/contracts/wave3-contracts.test.mjs` or `pnpm test:unit`.
 * Expected values source: Wave 3 Task 01 contract (`docs/active/feature/wave-3-ecosystem/plan/task-01-contracts-and-migrations.md`).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  approvalDecisions,
  approvalOperations,
  composerModes,
  decodeAgentRequest,
  decodeApprovalDecisionBody,
  decodeApprovalView,
  decodeChangeNotice,
  decodeChatDraft,
  decodeChatList,
  decodeChatPatchBody,
  decodeDraftSaveBody,
  decodeGrantRevokeBody,
  decodeLinkedFolderAddBody,
  decodeLinkedFolderRemoveBody,
  decodeMcpOAuthCompleteBody,
  decodeMcpOAuthStartResponse,
  decodeMcpServerDeleteBody,
  decodeMcpServerId,
  decodeMcpServerListResponse,
  decodeMcpServerSaveBody,
  decodeMcpTemplatesResponse,
  decodeMcpTestResponse,
  decodePreferences,
  decodePreferencesSaveBody,
  decodeProviderSaveBody,
  decodeResearchSaveBody,
  decodeResearchSources,
  decodeSettings,
  decodeWorkspaceFileListBody,
  decodeWorkspaceFilePreviewBody,
  decodeWorkspaceFileSearchBody,
  decodeWorkspaceList,
  isProviderBaseUrl,
  mcpAuthModes,
  mcpOAuthStatuses,
  mcpTransports,
  permissionModes,
  providerProtocols,
  RequestValidationError,
  researchSourceProviders,
  runtimeAuthStatuses,
  searchProviderKinds,
} from '@deckagent/host-contracts'

const sessionId = 'session-test-1'

function invalidRequest(error) {
  return error instanceof RequestValidationError && error.code === 'INVALID_REQUEST'
}

function isInvalidResponse(error) {
  return error instanceof Error && error.message === 'INVALID_RESPONSE'
}

test('Wave 3 constants list the documented values', () => {
  assert.deepEqual([...providerProtocols], ['chat-completions', 'responses', 'anthropic-messages', 'gemini', 'azure'])
  assert.deepEqual([...searchProviderKinds], ['tavily', 'brave', 'exa', 'searxng'])
  assert.deepEqual([...runtimeAuthStatuses], ['ok', 'missing', 'unknown', 'not-applicable'])
  assert.deepEqual([...composerModes], ['chat', 'deck', 'plan', 'research'])
  assert.deepEqual([...permissionModes], ['ask', 'auto-read'])
  assert.deepEqual([...approvalOperations], ['read-file', 'mcp-tool-call', 'web-fetch'])
  assert.deepEqual([...approvalDecisions], ['allow-once', 'allow-chat', 'allow-workspace', 'link-folder', 'refuse'])
  assert.deepEqual([...mcpTransports], ['stdio', 'http', 'sse'])
  assert.deepEqual([...mcpAuthModes], ['none', 'oauth'])
  assert.deepEqual([...mcpOAuthStatuses], ['not-required', 'disconnected', 'connected', 'expired', 'error'])
  assert.deepEqual([...researchSourceProviders], ['tavily', 'brave', 'exa', 'searxng', 'web-fetch'])
})

test('decodeAgentRequest accepts mode, mcpServerIds, and HTTPS url context references', () => {
  const request = decodeAgentRequest(
    {
      sessionId,
      input: 'Plan the migration',
      mode: 'plan',
      mcpServerIds: ['notion'],
      contextRefs: [
        { kind: 'url', url: 'https://example.com/spec', label: 'Spec' },
        { kind: 'url', url: 'https://example.org/docs' },
      ],
    },
    4,
  )
  assert.deepEqual(request, {
    sessionId,
    input: 'Plan the migration',
    mode: 'plan',
    mcpServerIds: ['notion'],
    contextRefs: [
      { kind: 'url', url: 'https://example.com/spec', label: 'Spec' },
      { kind: 'url', url: 'https://example.org/docs' },
    ],
  })
  assert.equal(
    decodeAgentRequest(
      {
        sessionId,
        input: 'Five URLs are allowed',
        contextRefs: Array.from({ length: 5 }, (_, index) => ({
          kind: 'url',
          url: `https://example.com/${index}`,
        })),
      },
      4,
    ).contextRefs.length,
    5,
  )

  for (const bad of [
    { sessionId, input: 'x', contextRefs: [{ kind: 'url', url: 'http://example.com' }] },
    { sessionId, input: 'x', contextRefs: [{ kind: 'url', url: 'file:///c:/a' }] },
    { sessionId, input: 'x', contextRefs: [{ kind: 'url', url: 'javascript:alert(1)' }] },
    { sessionId, input: 'x', contextRefs: [{ kind: 'url', url: 'https://user:pass@example.com/a' }] },
    {
      sessionId,
      input: 'x',
      contextRefs: Array.from({ length: 6 }, (_, index) => ({
        kind: 'url',
        url: `https://example.com/${index}`,
      })),
    },
    { sessionId, input: 'x', mode: 'unknown' },
    { sessionId, input: 'x', mcpServerIds: ['bad id'] },
    { sessionId, input: 'x', mcpServerIds: Array.from({ length: 21 }, (_, index) => `server-${index}`) },
  ]) {
    assert.throws(() => decodeAgentRequest(bad, 4), invalidRequest)
  }
})

test('decodeApprovalDecisionBody accepts all decisions and refusal guidance within the limit', () => {
  assert.deepEqual(decodeApprovalDecisionBody({ decision: 'allow-once' }), { decision: 'allow-once' })
  assert.deepEqual(decodeApprovalDecisionBody({ decision: 'allow-chat' }), { decision: 'allow-chat' })
  assert.deepEqual(decodeApprovalDecisionBody({ decision: 'allow-workspace' }), { decision: 'allow-workspace' })
  assert.deepEqual(decodeApprovalDecisionBody({ decision: 'link-folder' }), { decision: 'link-folder' })
  assert.deepEqual(decodeApprovalDecisionBody({ decision: 'refuse' }), { decision: 'refuse' })
  assert.deepEqual(decodeApprovalDecisionBody({ decision: 'refuse', guidance: '  Use Q3 only  ' }), {
    decision: 'refuse',
    guidance: 'Use Q3 only',
  })
  assert.deepEqual(decodeApprovalDecisionBody({ decision: 'refuse', guidance: 'g'.repeat(500) }), {
    decision: 'refuse',
    guidance: 'g'.repeat(500),
  })

  for (const bad of [
    { decision: 'refuse', guidance: 'g'.repeat(501) },
    { decision: 'allow-once', guidance: 'No' },
    { decision: 'allow-chat', guidance: 'No' },
    { decision: 'allow-workspace', guidance: 'No' },
    { decision: 'link-folder', guidance: 'No' },
    { decision: 'allow' },
    { decision: 'refuse', extra: true },
  ]) {
    assert.throws(() => decodeApprovalDecisionBody(bad), invalidRequest)
  }
})

test('decodeApprovalView preserves Wave 3 metadata, scope, and guidance', () => {
  const approval = {
    approvalId: 'approval-1',
    requestId: 'request-1',
    operation: 'mcp-tool-call',
    target: 'notion/search',
    reason: 'Call an MCP tool',
    state: 'allowed',
    metadata: { serverId: 'notion', toolName: 'search', readOnlyHint: true },
    decisionScope: 'allow-chat',
    guidance: 'Use the local files instead',
  }
  assert.deepEqual(decodeApprovalView(approval), approval)

  for (const bad of [
    { ...approval, operation: 'other' },
    { ...approval, decisionScope: 'refuse' },
    { ...approval, guidance: 'g'.repeat(501) },
    { ...approval, metadata: { serverId: 'notion', extra: true } },
    { ...approval, extra: true },
  ]) {
    assert.throws(() => decodeApprovalView(bad), isInvalidResponse)
  }
})

test('Azure provider save and LAN host allowlisting accept exact hosts only', () => {
  assert.deepEqual(
    decodeProviderSaveBody({
      protocol: 'azure',
      baseUrl: 'https://resource.openai.azure.com/openai',
      apiVersion: '2024-10-21',
      displayName: 'Azure',
      models: [],
      expectedVersion: 1,
    }),
    {
      provider: {
        protocol: 'azure',
        baseUrl: 'https://resource.openai.azure.com/openai',
        apiVersion: '2024-10-21',
        displayName: 'Azure',
        models: [],
      },
      expectedVersion: 1,
    },
  )
  assert.throws(
    () => decodeProviderSaveBody({ protocol: 'azure', apiVersion: 'bad version!', expectedVersion: 0 }),
    invalidRequest,
  )
  assert.throws(() => decodeProviderSaveBody({ protocol: 'unknown', expectedVersion: 0 }), invalidRequest)

  const lanUrl = 'http://192.168.1.50:11434/v1'
  assert.equal(isProviderBaseUrl(lanUrl), false)
  assert.equal(isProviderBaseUrl(lanUrl, ['192.168.1.50']), true)
  assert.equal(isProviderBaseUrl(lanUrl, ['*']), false)
  assert.equal(isProviderBaseUrl(lanUrl, ['192.168.1.51']), false)
  assert.equal(isProviderBaseUrl('http://127.0.0.1:11434/v1'), true)
  assert.equal(isProviderBaseUrl('http://[::1]:11434/v1'), true)
  assert.equal(isProviderBaseUrl('http://localhost:11434/v1'), true)
  assert.equal(isProviderBaseUrl('http://192.168.1.50/v1?x=1', ['192.168.1.50']), false)
  assert.equal(isProviderBaseUrl('http://claude:secret@192.168.1.50/v1', ['192.168.1.50']), false)
  assert.equal(isProviderBaseUrl('https://user:pass@example.com/v1'), false)
  assert.equal(isProviderBaseUrl('https://example.com/v1?query=1'), false)
  assert.equal(isProviderBaseUrl('https://example.com/v1#frag'), false)

  assert.deepEqual(
    decodeProviderSaveBody(
      { protocol: 'chat-completions', baseUrl: lanUrl, displayName: 'Ollama', models: [], expectedVersion: 0 },
      ['192.168.1.50'],
    ).provider.baseUrl,
    lanUrl,
  )
  assert.throws(
    () =>
      decodeProviderSaveBody({
        protocol: 'chat-completions',
        baseUrl: lanUrl,
        displayName: 'Ollama',
        models: [],
        expectedVersion: 0,
      }),
    invalidRequest,
  )
})

test('decodePreferencesSaveBody accepts utilityModel, allowedLocalHosts, and favoriteModels within bounds', () => {
  const selection = { runtimeId: 'opencode', provider: 'openai', model: 'gpt-4o', reasoningEffort: 'high' }
  const hosts = Array.from({ length: 20 }, (_, index) => `192.168.1.${index + 1}`)
  const favorites = Array.from({ length: 50 }, (_, index) => ({ provider: 'openai', model: `model-${index}` }))

  assert.deepEqual(
    decodePreferencesSaveBody({
      utilityModel: selection,
      allowedLocalHosts: hosts,
      favoriteModels: favorites,
      expectedVersion: 3,
    }),
    { utilityModel: selection, allowedLocalHosts: hosts, favoriteModels: favorites, expectedVersion: 3 },
  )
  assert.deepEqual(decodePreferencesSaveBody({ utilityModel: null, expectedVersion: 0 }), {
    utilityModel: null,
    expectedVersion: 0,
  })
  assert.deepEqual(
    decodePreferencesSaveBody({ allowedLocalHosts: ['localhost', '::1', 'search.local'], expectedVersion: 0 }),
    { allowedLocalHosts: ['localhost', '::1', 'search.local'], expectedVersion: 0 },
  )

  for (const bad of [
    { allowedLocalHosts: hosts.concat('192.168.1.21'), expectedVersion: 0 },
    { allowedLocalHosts: ['*'], expectedVersion: 0 },
    { allowedLocalHosts: ['192.168.1.*'], expectedVersion: 0 },
    { allowedLocalHosts: ['http://192.168.1.50'], expectedVersion: 0 },
    { allowedLocalHosts: ['192.168.1.50:11434'], expectedVersion: 0 },
    { allowedLocalHosts: ['host name'], expectedVersion: 0 },
    { favoriteModels: favorites.concat({ provider: 'openai', model: 'model-50' }), expectedVersion: 0 },
    { utilityModel: { provider: 'bad space', model: 'm' }, expectedVersion: 0 },
  ]) {
    assert.throws(() => decodePreferencesSaveBody(bad), invalidRequest)
  }
})

test('decodeResearchSaveBody supports all search providers and validates SearXNG URLs', () => {
  assert.deepEqual(
    decodeResearchSaveBody({ provider: 'tavily', key: 'tvly-key', freeOnly: false, expectedVersion: 1 }),
    { provider: 'tavily', key: 'tvly-key', freeOnly: false, expectedVersion: 1 },
  )
  assert.deepEqual(decodeResearchSaveBody({ provider: 'brave', key: 'brave-key', expectedVersion: 2 }), {
    provider: 'brave',
    key: 'brave-key',
    expectedVersion: 2,
  })
  assert.deepEqual(decodeResearchSaveBody({ provider: 'exa', useEnvironment: true, expectedVersion: 3 }), {
    provider: 'exa',
    useEnvironment: true,
    expectedVersion: 3,
  })
  assert.deepEqual(
    decodeResearchSaveBody({ provider: 'searxng', baseUrl: 'https://search.example.com', expectedVersion: 4 }),
    { provider: 'searxng', baseUrl: 'https://search.example.com', expectedVersion: 4 },
  )
  assert.deepEqual(
    decodeResearchSaveBody({ provider: 'searxng', baseUrl: 'http://192.168.1.50:8080', expectedVersion: 4 }, [
      '192.168.1.50',
    ]),
    { provider: 'searxng', baseUrl: 'http://192.168.1.50:8080', expectedVersion: 4 },
  )
  // Legacy payloads keep their exact shape.
  assert.deepEqual(decodeResearchSaveBody({ key: 'legacy', expectedVersion: 5 }), {
    key: 'legacy',
    expectedVersion: 5,
  })

  for (const bad of [
    { provider: 'unknown', key: 'k', expectedVersion: 0 },
    { provider: 'searxng', expectedVersion: 0 },
    { provider: 'searxng', baseUrl: 'http://example.com', expectedVersion: 0 },
    { provider: 'searxng', baseUrl: 'ftp://example.com', expectedVersion: 0 },
    { provider: 'searxng', baseUrl: 'https://user:pass@example.com', expectedVersion: 0 },
    { provider: 'searxng', baseUrl: 'https://example.com/search#frag', expectedVersion: 0 },
    { provider: 'searxng', baseUrl: 'http://192.168.1.50:8080', expectedVersion: 0 },
    { provider: 'tavily', key: 'k', useEnvironment: true, expectedVersion: 0 },
  ]) {
    assert.throws(() => decodeResearchSaveBody(bad), invalidRequest)
  }
})

test('decodeMcpServerSaveBody validates stdio/http/sse shapes, timeout bounds, and server IDs', () => {
  const stdio = {
    transport: 'stdio',
    label: 'Local tools',
    enabled: true,
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem'],
    env: { FILES_ROOT: 'C:/work', API_TOKEN: 'secret' },
    secretEnvKeys: ['API_TOKEN'],
    timeoutMs: 5000,
    expectedVersion: 0,
  }
  assert.deepEqual(decodeMcpServerSaveBody(stdio), stdio)

  const http = {
    transport: 'http',
    label: 'Notion',
    templateId: 'notion',
    enabled: true,
    url: 'https://mcp.notion.com/mcp',
    authMode: 'oauth',
    timeoutMs: 300000,
    expectedVersion: 1,
  }
  assert.deepEqual(decodeMcpServerSaveBody(http), http)

  const sse = {
    transport: 'sse',
    label: 'Legacy remote',
    enabled: false,
    url: 'https://mcp.example.com/sse',
    authMode: 'none',
    headers: { 'X-Api-Key': 'secret' },
    secretHeaderKeys: ['X-Api-Key'],
    expectedVersion: 2,
  }
  assert.deepEqual(decodeMcpServerSaveBody(sse), sse)

  for (const bad of [
    { ...stdio, timeoutMs: 4999 },
    { ...stdio, timeoutMs: 300001 },
    { ...stdio, command: '   ' },
    { ...stdio, secretEnvKeys: ['bad key'] },
    { ...http, url: 'http://example.com/mcp' },
    { ...http, url: 'https://user:pass@example.com/mcp' },
    { ...http, url: 'https://example.com/mcp?x=1' },
    { ...sse, transport: 'websocket' },
    { ...sse, label: '' },
    { ...http, templateId: 'bad id!' },
  ]) {
    assert.throws(() => decodeMcpServerSaveBody(bad), invalidRequest)
  }

  assert.equal(decodeMcpServerId('notion'), 'notion')
  assert.equal(decodeMcpServerId('my_server-01'), 'my_server-01')
  for (const bad of ['', 'bad id', '-leading', 'x'.repeat(65), 'a/b', 1]) {
    assert.throws(() => decodeMcpServerId(bad), invalidRequest)
  }
})

test('MCP response and body decoders validate list, test, OAuth, delete, and template payloads', () => {
  assert.deepEqual(decodeMcpServerDeleteBody({ expectedVersion: 4 }), { expectedVersion: 4 })
  assert.throws(() => decodeMcpServerDeleteBody({ expectedVersion: -1 }), invalidRequest)
  assert.throws(() => decodeMcpServerDeleteBody({ expectedVersion: 0, extra: true }), invalidRequest)

  const server = {
    id: 'notion',
    label: 'Notion',
    templateId: 'notion',
    transport: 'http',
    enabled: true,
    authMode: 'oauth',
    oauthStatus: 'connected',
    url: 'https://mcp.notion.com/mcp',
    headerKeys: ['Authorization'],
    secretHeaderKeys: ['Authorization'],
    timeoutMs: 60000,
    lastTestedAt: '2026-12-01T00:00:00.000Z',
    toolCount: 3,
  }
  const list = { servers: [server], version: 2 }
  assert.deepEqual(decodeMcpServerListResponse(list), list)
  for (const bad of [
    { servers: [{ ...server, transport: 'ws' }], version: 0 },
    { servers: [{ ...server, oauthStatus: 'pending' }], version: 0 },
    { servers: [], version: -1 },
  ]) {
    assert.throws(() => decodeMcpServerListResponse(bad), isInvalidResponse)
  }

  const testReply = {
    ok: true,
    latencyMs: 42.5,
    tools: [
      {
        name: 'search',
        description: 'Search pages',
        readOnlyHint: true,
        inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
      },
    ],
  }
  assert.deepEqual(decodeMcpTestResponse(testReply), testReply)
  assert.throws(() => decodeMcpTestResponse({ ...testReply, latencyMs: -1 }), isInvalidResponse)
  assert.deepEqual(
    decodeMcpTestResponse({
      ok: false,
      latencyMs: 5,
      tools: [],
      authRequired: true,
      errorCode: 'MCP_AUTH_REQUIRED',
      detail: 'Login needed',
    }),
    { ok: false, latencyMs: 5, tools: [], authRequired: true, errorCode: 'MCP_AUTH_REQUIRED', detail: 'Login needed' },
  )

  const start = {
    authorizeUrl: 'https://mcp.notion.com/authorize',
    state: 'state-1',
    redirectUri: 'http://127.0.0.1:4321/api/mcp/oauth/callback',
  }
  assert.deepEqual(decodeMcpOAuthStartResponse(start), start)
  assert.throws(() => decodeMcpOAuthStartResponse({ ...start, state: '' }), isInvalidResponse)
  assert.deepEqual(decodeMcpOAuthCompleteBody({ code: 'code-1', state: 'state-1' }), {
    code: 'code-1',
    state: 'state-1',
  })
  assert.throws(() => decodeMcpOAuthCompleteBody({ code: '', state: 'state-1' }), invalidRequest)
  assert.throws(() => decodeMcpOAuthCompleteBody({ code: 'code-1', state: 'state-1', extra: 1 }), invalidRequest)

  const templates = {
    templates: [
      {
        id: 'notion',
        label: 'Notion',
        description: 'Search Notion pages',
        category: 'docs',
        transport: 'http',
        authMode: 'oauth',
        url: 'https://mcp.notion.com/mcp',
        headerFields: [{ key: 'Authorization', label: 'Token', secret: true, required: true }],
      },
      {
        id: 'custom-stdio',
        label: 'Custom stdio',
        description: 'Run a local command',
        category: 'local',
        transport: 'stdio',
        authMode: 'none',
        command: 'npx',
        args: ['-y', 'server'],
        envFields: [{ key: 'TOKEN', label: 'Token', secret: true }],
      },
    ],
  }
  assert.deepEqual(decodeMcpTemplatesResponse(templates), templates)
  assert.throws(
    () => decodeMcpTemplatesResponse({ templates: [{ ...templates.templates[0], category: 'other' }] }),
    isInvalidResponse,
  )
})

test('decodeChangeNotice accepts the mcp topic and legacy settings research defaults compose', () => {
  assert.deepEqual(decodeChangeNotice({ topic: 'mcp', key: 'host', version: 3 }), {
    topic: 'mcp',
    key: 'host',
    version: 3,
  })

  const runtime = {
    id: 'claude-code',
    label: 'Claude Code',
    kind: 'cli-subscription',
    available: true,
    authStatus: 'ok',
    authHint: 'Signed in',
    detail: { executablePath: 'C:\\tools\\claude.exe', version: '1.0.0' },
    models: [{ id: 'claude-sonnet', label: 'Sonnet' }],
  }
  const settings = decodeSettings({
    providers: [
      {
        id: 'azure',
        displayName: 'Azure',
        protocol: 'azure',
        baseUrl: 'https://resource.openai.azure.com/openai',
        apiVersion: '2024-10-21',
        defaultBaseUrl: 'https://resource.openai.azure.com/openai',
        models: ['gpt-4o'],
        hasKey: true,
        keyAvailable: true,
        builtIn: true,
        keyless: false,
      },
    ],
    providersVersion: 1,
    preferencesVersion: 2,
    persistentKeys: true,
    builtIns: [
      {
        id: 'azure',
        displayName: 'Azure',
        protocol: 'azure',
        baseUrl: 'https://resource.openai.azure.com/openai',
        apiVersion: '2024-10-21',
        needs: ['key', 'baseUrl', 'apiVersion'],
      },
    ],
    runtime: { available: true },
    research: { configured: false, environmentKey: false },
    runtimes: [runtime],
    allowedLocalHosts: ['192.168.1.50'],
    mcpSummary: { configuredCount: 2, enabledCount: 1, version: 5 },
  })
  assert.deepEqual(settings.research, {
    provider: 'tavily',
    configured: false,
    environmentKey: false,
    freeOnly: true,
  })
  assert.deepEqual(settings.runtimes, [runtime])
  assert.deepEqual(settings.allowedLocalHosts, ['192.168.1.50'])
  assert.deepEqual(settings.mcpSummary, { configuredCount: 2, enabledCount: 1, version: 5 })
  assert.equal(settings.providers[0].apiVersion, '2024-10-21')
  assert.equal(settings.providers[0].defaultBaseUrl, 'https://resource.openai.azure.com/openai')
  assert.equal(settings.providers[0].keyless, false)
  assert.deepEqual(settings.builtIns[0].needs, ['key', 'baseUrl', 'apiVersion'])

  const legacy = decodeSettings({
    providers: [],
    providersVersion: 0,
    preferencesVersion: 0,
    persistentKeys: true,
    builtIns: [],
    runtime: { available: true },
    research: { provider: 'tavily', configured: true, environmentKey: false, freeOnly: true },
  })
  assert.deepEqual(legacy.research, {
    provider: 'tavily',
    configured: true,
    environmentKey: false,
    freeOnly: true,
  })
})

test('Wave 3 chat, draft, workspace, workspace-file, and research-source decoders preserve new fields', () => {
  assert.deepEqual(decodeChatPatchBody({ permissionMode: 'auto-read' }), { permissionMode: 'auto-read' })
  assert.throws(() => decodeChatPatchBody({ permissionMode: 'always' }), invalidRequest)

  const chat = {
    sessionId: 's1',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:01.000Z',
    messageCount: 1,
    selectable: true,
    workspaceId: 'default',
    readable: true,
    permissionMode: 'auto-read',
  }
  assert.deepEqual(decodeChatList([chat]), [chat])

  const urlRef = { kind: 'url', url: 'https://example.com/a', label: 'A' }
  const draft = decodeDraftSaveBody({
    text: 'Draft',
    expectedRevision: 1,
    mode: 'research',
    mcpServerIds: ['notion'],
    contextRefs: [urlRef],
  })
  assert.deepEqual(draft, {
    text: 'Draft',
    expectedRevision: 1,
    mode: 'research',
    mcpServerIds: ['notion'],
    contextRefs: [urlRef],
  })
  assert.throws(
    () => decodeDraftSaveBody({ text: 'x', expectedRevision: 0, contextRefs: [{ kind: 'url', url: 'http://x.test' }] }),
    invalidRequest,
  )
  const persistedDraft = decodeChatDraft(
    {
      sessionId: 's1',
      text: 'Draft',
      revision: 1,
      attachmentIds: [],
      attachments: [],
      mode: 'plan',
      mcpServerIds: ['notion'],
    },
    's1',
  )
  assert.deepEqual(persistedDraft, {
    sessionId: 's1',
    text: 'Draft',
    revision: 1,
    attachmentIds: [],
    attachments: [],
    mode: 'plan',
    mcpServerIds: ['notion'],
  })

  const linkedFolder = {
    id: 'linked-1',
    folder: 'C:/Linked',
    name: 'Linked',
    folderStatus: 'available',
    addedAt: '2026-12-01T00:00:00.000Z',
  }
  const workspaceList = {
    selectedId: 'default',
    version: 3,
    workspaces: [
      {
        id: 'default',
        name: 'Default',
        folder: null,
        isDefault: true,
        folderStatus: 'none',
        linkedFolders: [linkedFolder],
      },
    ],
  }
  assert.deepEqual(decodeWorkspaceList(workspaceList), workspaceList)

  const preferences = {
    theme: 'dark',
    background: 'none',
    version: 4,
    utilityModel: { provider: 'openai', model: 'gpt-4o-mini' },
    allowedLocalHosts: ['192.168.1.50'],
    favoriteModels: [{ provider: 'openai', model: 'gpt-4o' }],
  }
  assert.deepEqual(decodePreferences(preferences), preferences)
  assert.deepEqual(decodePreferences({ ...preferences, utilityModel: null }).utilityModel, null)
  assert.throws(() => decodePreferences({ ...preferences, allowedLocalHosts: ['*'] }), isInvalidResponse)

  assert.deepEqual(decodeWorkspaceFileListBody({ linkedFolderId: 'linked-1' }), { linkedFolderId: 'linked-1' })
  assert.deepEqual(decodeWorkspaceFileSearchBody({ query: 'revenue', linkedFolderId: 'linked_1' }), {
    query: 'revenue',
    linkedFolderId: 'linked_1',
  })
  assert.deepEqual(decodeWorkspaceFilePreviewBody({ path: 'notes.md', linkedFolderId: 'linked-1' }), {
    path: 'notes.md',
    linkedFolderId: 'linked-1',
  })
  for (const bad of ['', 'bad id', 'x'.repeat(101)]) {
    assert.throws(() => decodeWorkspaceFileListBody({ linkedFolderId: bad }), invalidRequest)
  }

  assert.deepEqual(decodeLinkedFolderAddBody({ folder: 'C:/Projects/Linked', expectedVersion: 2 }), {
    folder: 'C:/Projects/Linked',
    expectedVersion: 2,
  })
  assert.throws(() => decodeLinkedFolderAddBody({ folder: '   ', expectedVersion: 2 }), invalidRequest)
  assert.deepEqual(decodeLinkedFolderRemoveBody({ expectedVersion: 3 }), { expectedVersion: 3 })
  assert.deepEqual(decodeGrantRevokeBody({}), {})
  assert.deepEqual(decodeGrantRevokeBody({ expectedVersion: 4 }), { expectedVersion: 4 })
  assert.throws(() => decodeGrantRevokeBody({ expectedVersion: -1 }), invalidRequest)

  const source = {
    title: 'Brave result',
    url: 'https://example.org/report',
    content: 'Excerpt',
    sourceId: 'research-1',
    retrievedAt: '2026-12-01T00:00:00.000Z',
    provider: 'brave',
  }
  assert.deepEqual(decodeResearchSources([source]), [source])
})
