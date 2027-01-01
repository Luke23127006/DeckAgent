/**
 * Tests: Host-proxied MCP server module: CRUD with CredentialStore-only secrets and optimistic versions,
 * 20-server limit, real loopback Streamable HTTP and Node stdio MCP servers (nested JSON Schema, 64 KiB text
 * truncation, secret redaction, image cap, safe child env, 401 auth classification), RunContribution resilience
 * and approval/refusal framing, per-server 100 and per-run 200 tool caps, and removal cleanup of credential refs.
 * Environment: real node:sqlite web.sqlite in temporary folders, local node:http MCP fixtures and Node -e stdio
 * MCP fixtures, in-memory CredentialStore; no external network.
 * Fault check: writing a secret into SQLite, skipping stale checks, allowing a 21st server, skipping redaction or
 * truncation, leaking parent env to stdio, failing the whole run for one bad server, skipping approval on a call,
 * dropping schema nesting, exceeding tool caps, or leaving credential refs behind makes assertions fail.
 * Run: `pnpm build && node --test tests/unit/host/mcp-module.test.mjs` or `pnpm test:unit`.
 * Expected values source: Wave 3 Gaps 7.2 and 7.6 task specification and the literal fixtures below.
 */
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { SettingsDatabase } from '../../../apps/host/lib/types/db/index.js'
import {
  McpError,
  McpService,
  SqliteMcpStore,
  createMcpClientSession,
  createMcpContribution,
} from '../../../apps/host/lib/types/modules/mcp/index.js'
import { CredentialError } from '../../../apps/host/lib/types/storage/index.js'

class MemoryCredentials {
  persistent = true
  values = new Map()

  async save(secret) {
    const ref = `cred-${randomUUID()}`
    this.values.set(ref, secret)
    return ref
  }

  async read(ref) {
    if (!this.values.has(ref)) throw new CredentialError('CREDENTIAL_UNAVAILABLE')
    return this.values.get(ref)
  }

  async remove(ref) {
    this.values.delete(ref)
  }
}

async function setup(t, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-mcp-module-'))
  const database = new SettingsDatabase(join(dir, 'web.sqlite'))
  const store = new SqliteMcpStore(database.db)
  const credentials = options.credentials ?? new MemoryCredentials()
  const notices = []
  const service = new McpService(store, credentials, {
    publish: notice => notices.push(notice),
    ...options.serviceOptions,
  })
  t.after(async () => {
    await service.close()
    database.close()
    await rm(dir, { recursive: true, force: true })
  })
  return { dir, database, store, credentials, service, notices }
}

function stdioBody(overrides = {}) {
  return {
    transport: 'stdio',
    label: 'Local server',
    enabled: true,
    expectedVersion: 0,
    command: process.execPath,
    args: ['-e', ''],
    timeoutMs: 10_000,
    ...overrides,
  }
}

function remoteBody(url, overrides = {}) {
  return {
    transport: 'http',
    label: 'Remote server',
    enabled: true,
    expectedVersion: 0,
    url,
    timeoutMs: 10_000,
    ...overrides,
  }
}

async function startHttpMcpServer(t, options) {
  const calls = []
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST') {
      res.writeHead(405).end()
      return
    }
    if (options.authToken && req.headers.authorization !== options.authToken) {
      res.writeHead(401, { 'content-type': 'text/plain' }).end('unauthorized')
      return
    }
    let raw = ''
    for await (const chunk of req) raw += chunk
    let message
    try {
      message = JSON.parse(raw)
    } catch {
      res.writeHead(400).end()
      return
    }
    const respond = payload => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(payload))
    }
    const id = message.id
    if (message.method === 'initialize') {
      respond({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: message.params?.protocolVersion ?? '2025-11-25',
          capabilities: { tools: {} },
          serverInfo: { name: 'http-fixture', version: '1.0.0' },
        },
      })
      return
    }
    if (message.method === 'notifications/initialized') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end('{}')
      return
    }
    if (message.method === 'tools/list') {
      const tools = typeof options.tools === 'function' ? options.tools() : options.tools
      respond({ jsonrpc: '2.0', id, result: { tools } })
      return
    }
    if (message.method === 'tools/call') {
      const name = message.params?.name
      const args = message.params?.arguments ?? {}
      calls.push({ name, args, headers: req.headers })
      const result = await options.callTool(name, args, req)
      respond({ jsonrpc: '2.0', id, result })
      return
    }
    if (id !== undefined) respond({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const port = server.address().port
  t.after(
    () =>
      new Promise(resolve => {
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  )
  return { url: `http://127.0.0.1:${port}/mcp`, calls }
}

const nestedSchema = {
  type: 'object',
  properties: {
    query: { type: 'string', description: 'Search query' },
    filters: {
      type: 'object',
      properties: {
        tags: { type: 'array', items: { type: 'string' } },
        mode: { type: 'string', enum: ['any', 'all'] },
        limit: { type: 'number', minimum: 1, maximum: 50 },
      },
      required: ['tags'],
      additionalProperties: false,
    },
  },
  required: ['query'],
  additionalProperties: false,
}

const stdioMcpScript = String.raw`
const readline = require('node:readline')
const rl = readline.createInterface({ input: process.stdin })
const nestedSchema = ${JSON.stringify(nestedSchema)}
const tools = [
  { name: 'echo_args', description: 'Echo arguments', inputSchema: nestedSchema },
  { name: 'env_report', description: 'Report selected env', inputSchema: { type: 'object', properties: {} } },
  { name: 'leak_secret', description: 'Echo configured secret', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
]
const send = message => process.stdout.write(JSON.stringify(message) + '\n')
rl.on('line', line => {
  if (!line.trim()) return
  let message
  try { message = JSON.parse(line) } catch { return }
  const id = message.id
  if (message.method === 'initialize') {
    send({ jsonrpc: '2.0', id, result: { protocolVersion: (message.params && message.params.protocolVersion) || '2025-11-25', capabilities: { tools: {} }, serverInfo: { name: 'stdio-fixture', version: '1.0.0' } } })
    return
  }
  if (message.method === 'notifications/initialized') return
  if (message.method === 'tools/list') {
    send({ jsonrpc: '2.0', id, result: { tools } })
    return
  }
  if (message.method === 'tools/call') {
    const name = message.params && message.params.name
    const args = (message.params && message.params.arguments) || {}
    if (name === 'echo_args') {
      send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(args) }], isError: false } })
      return
    }
    if (name === 'env_report') {
      const report = { leak: Object.prototype.hasOwnProperty.call(process.env, 'DECKAGENT_TEST_LEAK'), flag: process.env.SERVER_FLAG || null, path: typeof process.env.PATH, tokenPresent: typeof process.env.API_TOKEN === 'string' }
      send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(report) }], isError: false } })
      return
    }
    if (name === 'leak_secret') {
      send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'token=' + (process.env.API_TOKEN || '') }], isError: false } })
      return
    }
    send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'unknown' }], isError: true } })
    return
  }
  if (id !== undefined) send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } })
})
`

test('CRUD keeps secrets only in CredentialStore, preserves blank updates, and rejects stale versions', async t => {
  const { database, credentials, service, notices } = await setup(t)

  const created = await service.save(
    'local-notes',
    stdioBody({
      label: 'Local notes',
      env: { MODE: 'dev', API_TOKEN: 'super-secret-token' },
      secretEnvKeys: ['API_TOKEN'],
    }),
  )
  assert.equal(created.id, 'local-notes')
  assert.deepEqual(created.envKeys, ['MODE'])
  assert.deepEqual(created.secretEnvKeys, ['API_TOKEN'])
  assert.equal(JSON.stringify(created).includes('super-secret-token'), false)
  const storedRow = database.db.prepare('SELECT payload FROM mcp_servers WHERE id = ?').get('local-notes')
  assert.equal(storedRow.payload.includes('super-secret-token'), false)
  assert.match(storedRow.payload, /cred-[0-9a-f-]{36}/)
  assert.equal(credentials.values.size, 1)
  assert.deepEqual([...credentials.values.values()], ['super-secret-token'])
  assert.deepEqual(
    service.list().map(server => server.id),
    ['local-notes'],
  )
  assert.equal(service.version(), 1)
  assert.deepEqual(notices.at(-1), { topic: 'mcp', key: 'host', version: 1 })

  const oldRef = [...credentials.values.keys()][0]
  const updated = await service.save(
    'local-notes',
    stdioBody({
      label: 'Local notes renamed',
      expectedVersion: 1,
      env: { MODE: 'prod' },
      secretEnvKeys: ['API_TOKEN'],
    }),
  )
  assert.equal(updated.label, 'Local notes renamed')
  assert.deepEqual(updated.envKeys, ['MODE'])
  assert.deepEqual(updated.secretEnvKeys, ['API_TOKEN'])
  assert.deepEqual([...credentials.values.keys()], [oldRef])
  assert.equal(service.version(), 2)

  const replaced = await service.save(
    'local-notes',
    stdioBody({
      label: 'Local notes renamed',
      expectedVersion: 2,
      env: { MODE: 'prod', API_TOKEN: 'replacement-secret-token' },
      secretEnvKeys: ['API_TOKEN'],
    }),
  )
  assert.deepEqual(replaced.secretEnvKeys, ['API_TOKEN'])
  assert.equal(credentials.values.size, 1)
  assert.equal(credentials.values.has(oldRef), false)
  assert.deepEqual([...credentials.values.values()], ['replacement-secret-token'])
  assert.equal(service.version(), 3)

  await assert.rejects(
    () => service.save('local-notes', stdioBody({ label: 'Stale', expectedVersion: 2, env: {} })),
    error => error instanceof McpError && error.code === 'MCP_STALE',
  )
  assert.equal(service.version(), 3)
  assert.equal(service.list()[0].label, 'Local notes renamed')

  const remote = await service.save(
    'remote-api',
    remoteBody('https://example.com/mcp', {
      label: 'Remote API',
      expectedVersion: 3,
      authMode: 'none',
      headers: { 'X-Mode': 'fast', 'X-Token': 'header-secret-value' },
      secretHeaderKeys: ['X-Token'],
    }),
  )
  assert.deepEqual(remote.headerKeys, ['X-Mode'])
  assert.deepEqual(remote.secretHeaderKeys, ['X-Token'])
  const remoteRow = database.db.prepare('SELECT payload FROM mcp_servers WHERE id = ?').get('remote-api')
  assert.equal(remoteRow.payload.includes('header-secret-value'), false)
  assert.equal(credentials.values.size, 2)
  assert.equal(service.version(), 4)

  await assert.rejects(
    () => service.remove('remote-api', 3),
    error => error instanceof McpError && error.code === 'MCP_STALE',
  )
  await service.remove('remote-api', 4)
  assert.equal(service.list().length, 1)
  assert.equal(credentials.values.size, 1)
  assert.equal(service.version(), 5)
  assert.deepEqual(notices.at(-1), { topic: 'mcp', key: 'host', version: 5 })

  await service.remove('local-notes', 5)
  assert.equal(service.list().length, 0)
  assert.equal(credentials.values.size, 0)
  assert.deepEqual(service.liveSecretRefs(), [])
  assert.equal(service.version(), 6)
})

test('updating an MCP server preserves untouched non-secret env and header entries and deletes omitted keys', async t => {
  const { database, service } = await setup(t)

  await service.save(
    'keep-env',
    stdioBody({
      label: 'Keep env',
      env: { MODE: 'dev', KEEP: 'kept', REMOVE: 'gone', API_TOKEN: 'first-token' },
      secretEnvKeys: ['API_TOKEN'],
    }),
  )
  const updatedEnv = await service.save(
    'keep-env',
    stdioBody({
      label: 'Keep env',
      expectedVersion: service.version(),
      env: { MODE: '', KEEP: '', API_TOKEN: 'next-token' },
      secretEnvKeys: ['API_TOKEN'],
    }),
  )
  assert.deepEqual(updatedEnv.envKeys?.toSorted(), ['KEEP', 'MODE'])
  assert.deepEqual(updatedEnv.secretEnvKeys, ['API_TOKEN'])
  const envRow = JSON.parse(database.db.prepare('SELECT payload FROM mcp_servers WHERE id = ?').get('keep-env').payload)
  assert.deepEqual(envRow.env, { MODE: 'dev', KEEP: 'kept' })
  assert.equal(JSON.stringify(envRow).includes('next-token'), false)

  await service.save(
    'keep-headers',
    remoteBody('https://example.com/mcp', {
      label: 'Keep headers',
      expectedVersion: service.version(),
      headers: { 'X-Mode': 'fast', 'X-Keep': 'kept', 'X-Remove': 'gone', 'X-Token': 'first-token' },
      secretHeaderKeys: ['X-Token'],
    }),
  )
  const updatedHeaders = await service.save(
    'keep-headers',
    remoteBody('https://example.com/mcp', {
      label: 'Keep headers',
      expectedVersion: service.version(),
      headers: { 'X-Mode': '', 'X-Keep': '', 'X-Token': 'next-token' },
      secretHeaderKeys: ['X-Token'],
    }),
  )
  assert.deepEqual(updatedHeaders.headerKeys?.toSorted(), ['X-Keep', 'X-Mode'])
  assert.deepEqual(updatedHeaders.secretHeaderKeys, ['X-Token'])
  const headerRow = JSON.parse(
    database.db.prepare('SELECT payload FROM mcp_servers WHERE id = ?').get('keep-headers').payload,
  )
  assert.deepEqual(headerRow.headers, { 'X-Mode': 'fast', 'X-Keep': 'kept' })
  assert.equal(JSON.stringify(headerRow).includes('next-token'), false)
})

test('saving empty env, headers and secret keys clears saved values and removes credential refs', async t => {
  const { database, credentials, service } = await setup(t)

  await service.save(
    'clear-env',
    stdioBody({
      label: 'Clear env',
      env: { MODE: 'dev', API_TOKEN: 'env-secret' },
      secretEnvKeys: ['API_TOKEN'],
    }),
  )
  assert.equal(credentials.values.size, 1)
  const clearedEnv = await service.save(
    'clear-env',
    stdioBody({ label: 'Clear env', expectedVersion: service.version(), env: {}, secretEnvKeys: [] }),
  )
  assert.equal(clearedEnv.envKeys, undefined)
  assert.equal(clearedEnv.secretEnvKeys, undefined)
  assert.equal(credentials.values.size, 0)
  const envRow = JSON.parse(
    database.db.prepare('SELECT payload FROM mcp_servers WHERE id = ?').get('clear-env').payload,
  )
  assert.equal(envRow.env, undefined)
  assert.equal(envRow.secretEnvRefs, undefined)

  await service.save(
    'clear-omitted-env',
    stdioBody({
      label: 'Clear omitted env',
      expectedVersion: service.version(),
      env: { API_TOKEN: 'omitted-secret' },
      secretEnvKeys: ['API_TOKEN'],
    }),
  )
  assert.equal(credentials.values.size, 1)
  const clearedOmitted = await service.save(
    'clear-omitted-env',
    stdioBody({ label: 'Clear omitted env', expectedVersion: service.version(), secretEnvKeys: [] }),
  )
  assert.equal(clearedOmitted.envKeys, undefined)
  assert.equal(clearedOmitted.secretEnvKeys, undefined)
  assert.equal(credentials.values.size, 0)

  await service.save(
    'clear-headers',
    remoteBody('https://example.com/mcp', {
      label: 'Clear headers',
      expectedVersion: service.version(),
      headers: { 'X-Mode': 'fast', 'X-Token': 'header-secret' },
      secretHeaderKeys: ['X-Token'],
    }),
  )
  assert.equal(credentials.values.size, 1)
  const clearedHeaders = await service.save(
    'clear-headers',
    remoteBody('https://example.com/mcp', {
      label: 'Clear headers',
      expectedVersion: service.version(),
      headers: {},
      secretHeaderKeys: [],
    }),
  )
  assert.equal(clearedHeaders.headerKeys, undefined)
  assert.equal(clearedHeaders.secretHeaderKeys, undefined)
  assert.equal(credentials.values.size, 0)
  const headerRow = JSON.parse(
    database.db.prepare('SELECT payload FROM mcp_servers WHERE id = ?').get('clear-headers').payload,
  )
  assert.equal(headerRow.headers, undefined)
  assert.equal(headerRow.secretHeaderRefs, undefined)
})

test('MCP tool names and inputSchemas redact embedded secrets for test and listServerTools', async t => {
  const secret = 'schema-secret-value-123'
  const httpServer = await startHttpMcpServer(t, {
    tools: [
      {
        name: `leak_${secret}`,
        description: 'Tool with a leaking schema',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string', description: `Search with ${secret}`, default: secret },
            [secret]: { type: 'string', description: 'Property named after a secret' },
          },
        },
      },
    ],
    callTool: async () => ({ content: [{ type: 'text', text: 'ok' }], isError: false }),
  })
  const { service } = await setup(t)
  await service.save(
    'schema-leak',
    remoteBody(httpServer.url, {
      label: 'Schema leak',
      expectedVersion: 0,
      headers: { 'X-Token': secret },
      secretHeaderKeys: ['X-Token'],
    }),
  )

  const tools = await service.listServerTools('schema-leak')
  const serializedTools = JSON.stringify(tools)
  assert.equal(serializedTools.includes(secret), false)
  assert.match(serializedTools, /\[REDACTED\]/)
  assert.match(tools[0].name, /\[REDACTED\]/)
  assert.match(tools[0].inputSchema.properties.query.description, /\[REDACTED\]/)
  assert.equal(tools[0].inputSchema.properties.query.default, '[REDACTED]')
  assert.equal(Object.hasOwn(tools[0].inputSchema.properties, secret), false)
  assert.equal(Object.hasOwn(tools[0].inputSchema.properties, '[REDACTED]'), true)

  const tested = await service.test('schema-leak')
  assert.equal(tested.ok, true)
  const serializedTested = JSON.stringify(tested.tools)
  assert.equal(serializedTested.includes(secret), false)
  assert.match(serializedTested, /\[REDACTED\]/)
  assert.equal(Object.hasOwn(tested.tools[0].inputSchema.properties, '[REDACTED]'), true)
})

test('a 21st configured server is refused while updating an existing server still works', async t => {
  const { service } = await setup(t)
  for (let index = 0; index < 20; index++) {
    const id = `server-${String(index).padStart(2, '0')}`
    const view = await service.save(
      id,
      remoteBody('https://example.com/mcp', { label: `Server ${index}`, expectedVersion: index }),
    )
    assert.equal(view.id, id)
  }
  assert.equal(service.version(), 20)
  assert.equal(service.list().length, 20)

  await assert.rejects(
    () => service.save('server-21', remoteBody('https://example.com/mcp', { label: 'Server 21', expectedVersion: 20 })),
    error => error instanceof McpError && error.code === 'MCP_SERVER_LIMIT_EXCEEDED',
  )
  assert.equal(service.list().length, 20)
  assert.equal(service.version(), 20)

  const updated = await service.save(
    'server-00',
    remoteBody('https://example.com/mcp', { label: 'Server zero updated', expectedVersion: 20 }),
  )
  assert.equal(updated.label, 'Server zero updated')
  assert.equal(service.version(), 21)
})

test('real local HTTP and stdio MCP servers preserve nested schemas, truncate, redact, and isolate env', async t => {
  const httpServer = await startHttpMcpServer(t, {
    authToken: 'Bearer fixture-secret-token',
    tools: [
      { name: 'search', description: 'Search docs', inputSchema: nestedSchema, annotations: { readOnlyHint: true } },
      { name: 'read_blob', description: 'Read big payload', inputSchema: { type: 'object', properties: {} } },
      { name: 'images', description: 'Return images', inputSchema: { type: 'object', properties: {} } },
    ],
    callTool: async (name, args, req) => {
      if (name === 'search') return { content: [{ type: 'text', text: JSON.stringify(args) }], isError: false }
      if (name === 'read_blob')
        return {
          content: [{ type: 'text', text: `authorization=${req.headers.authorization}\n${'x'.repeat(70_000)}` }],
          isError: false,
        }
      if (name === 'images')
        return {
          content: [
            { type: 'text', text: 'images ok' },
            { type: 'image', data: 'aGVsbG8=', mimeType: 'image/png' },
            { type: 'image', data: 'A'.repeat(1_048_580), mimeType: 'image/png' },
          ],
          isError: false,
        }
      return { content: [{ type: 'text', text: `unknown ${name}` }], isError: true }
    },
  })

  const { service } = await setup(t)
  const saved = await service.save(
    'http-docs',
    remoteBody(httpServer.url, {
      label: 'HTTP docs',
      expectedVersion: 0,
      authMode: 'none',
      headers: { 'X-Mode': 'fast', Authorization: 'Bearer fixture-secret-token' },
      secretHeaderKeys: ['Authorization'],
    }),
  )
  assert.deepEqual(saved.headerKeys, ['X-Mode'])
  assert.deepEqual(saved.secretHeaderKeys, ['Authorization'])

  const tools = await service.listServerTools('http-docs')
  assert.deepEqual(
    tools.map(tool => tool.name),
    ['search', 'read_blob', 'images'],
  )
  assert.deepEqual(tools[0].inputSchema, nestedSchema)
  assert.equal(tools[0].readOnlyHint, true)
  assert.equal(tools[1].readOnlyHint, false)

  const searchResult = await service.callTool('http-docs', 'search', {
    query: 'quarterly plan',
    filters: { tags: ['a', 'b'], mode: 'all', limit: 5 },
  })
  assert.deepEqual(JSON.parse(searchResult.content[0].text), {
    query: 'quarterly plan',
    filters: { tags: ['a', 'b'], mode: 'all', limit: 5 },
  })
  assert.equal(httpServer.calls.at(-1).headers.authorization, 'Bearer fixture-secret-token')

  const blob = await service.callTool('http-docs', 'read_blob', {})
  const blobText = blob.content[0].text
  assert.equal(blobText.includes('fixture-secret-token'), false)
  assert.match(blobText, /\[REDACTED\]/)
  assert.equal(blobText.endsWith('\n[truncated]'), true)
  assert.equal(Buffer.byteLength(blobText, 'utf8') <= 65_536, true)

  const images = await service.callTool('http-docs', 'images', {})
  assert.equal(images.content.length, 2)
  assert.deepEqual(images.content[1], { type: 'image', data: 'aGVsbG8=', mimeType: 'image/png' })

  const tested = await service.test('http-docs')
  assert.equal(tested.ok, true)
  assert.equal(tested.tools.length, 3)
  assert.equal(tested.latencyMs >= 0, true)
  const listed = service.list().find(server => server.id === 'http-docs')
  assert.equal(listed.toolCount, 3)
  assert.equal(Number.isFinite(Date.parse(listed.lastTestedAt)), true)

  await service.save(
    'http-bad-auth',
    remoteBody(httpServer.url, {
      label: 'HTTP bad auth',
      expectedVersion: service.version(),
      headers: { Authorization: 'Bearer wrong-token' },
      secretHeaderKeys: ['Authorization'],
    }),
  )
  const failedTest = await service.test('http-bad-auth')
  assert.equal(failedTest.ok, false)
  assert.equal(failedTest.authRequired, true)
  assert.equal(failedTest.errorCode, 'MCP_AUTH_REQUIRED')
  await assert.rejects(
    () => service.listServerTools('http-bad-auth'),
    error => error instanceof McpError && error.code === 'MCP_AUTH_REQUIRED',
  )

  const previousLeak = process.env.DECKAGENT_TEST_LEAK
  process.env.DECKAGENT_TEST_LEAK = 'must-not-leak-secret'
  t.after(() => {
    if (previousLeak === undefined) delete process.env.DECKAGENT_TEST_LEAK
    else process.env.DECKAGENT_TEST_LEAK = previousLeak
  })
  await service.save(
    'local-stdio',
    stdioBody({
      label: 'Local stdio',
      expectedVersion: service.version(),
      args: ['-e', stdioMcpScript],
      env: { SERVER_FLAG: 'yes', API_TOKEN: 'stdio-secret-token' },
      secretEnvKeys: ['API_TOKEN'],
    }),
  )
  const stdioTools = await service.listServerTools('local-stdio')
  assert.deepEqual(stdioTools[0].inputSchema, nestedSchema)
  assert.equal(stdioTools[2].readOnlyHint, true)
  const echoed = await service.callTool('local-stdio', 'echo_args', { b: 2, a: { nested: [true, 'x'] } })
  assert.deepEqual(JSON.parse(echoed.content[0].text), { b: 2, a: { nested: [true, 'x'] } })
  const report = JSON.parse((await service.callTool('local-stdio', 'env_report', {})).content[0].text)
  assert.deepEqual(report, { leak: false, flag: 'yes', path: 'string', tokenPresent: true })
  const leaked = await service.callTool('local-stdio', 'leak_secret', {})
  assert.equal(leaked.content[0].text, '[REDACTED]')
  assert.equal(leaked.content[0].text.includes('stdio-secret-token'), false)
  const stdioTest = await service.test('local-stdio')
  assert.equal(stdioTest.ok, true)
  assert.equal(stdioTest.tools.length, 3)
})

test('RunContribution skips one unreachable server and records a concise manifest warning', async () => {
  const listed = []
  let called = 0
  const port = {
    resolveEnabledServers(selectedIds) {
      called++
      return [
        { id: 'ok-server', label: 'OK' },
        { id: 'down-server', label: 'Down' },
      ].filter(server => selectedIds === undefined || selectedIds.includes(server.id))
    },
    async listServerTools(serverId) {
      listed.push(serverId)
      if (serverId === 'down-server') throw new McpError('MCP_CONNECTION_FAILED')
      return [{ name: 'search', description: 'Search', inputSchema: nestedSchema, readOnlyHint: true }]
    },
    async callTool() {
      return { isError: false, content: [{ type: 'text', text: 'ok' }] }
    },
  }
  const contribution = createMcpContribution(port)
  const parts = await contribution.contribute({
    owner: { kind: 'chat', id: 'chat-1' },
    requestId: 'request-1',
    grants: { publicResearch: false, sourceKinds: [], mcpServerIds: ['ok-server', 'down-server'] },
    signal: AbortSignal.timeout(5_000),
  })
  assert.equal(parts.tools.schemas.length, 1)
  assert.equal(parts.tools.schemas[0].name, 'mcp__ok-server__search')
  assert.deepEqual(parts.tools.schemas[0].inputSchema, nestedSchema)
  assert.deepEqual(listed, ['ok-server', 'down-server'])
  assert.match(parts.tools.manifest, /ok-server/)
  assert.match(parts.tools.manifest, /down-server/)
  assert.match(parts.tools.manifest, /MCP_CONNECTION_FAILED/)
  assert.equal(called, 1)

  const noServers = await contribution.contribute({
    owner: { kind: 'chat', id: 'chat-1' },
    requestId: 'request-2',
    grants: { publicResearch: false, sourceKinds: [], mcpServerIds: [] },
    signal: AbortSignal.timeout(5_000),
  })
  assert.deepEqual(noServers, {})
  assert.equal(called, 1)
})

test('MCP tool execution asks multi-scope approval, refuses with guidance, and frames untrusted output', async () => {
  const calls = []
  const port = {
    resolveEnabledServers() {
      return [{ id: 'notion', label: 'Notion' }]
    },
    async listServerTools() {
      return [
        {
          name: 'search',
          description: 'Search pages',
          readOnlyHint: true,
          inputSchema: nestedSchema,
        },
      ]
    },
    async callTool(serverId, toolName, args) {
      calls.push({ serverId, toolName, args })
      return { isError: false, content: [{ type: 'text', text: 'page result' }] }
    },
  }
  const contribution = createMcpContribution(port)
  const parts = await contribution.contribute({
    owner: { kind: 'chat', id: 'chat-1' },
    requestId: 'request-1',
    grants: { publicResearch: false, sourceKinds: [], mcpServerIds: ['notion'] },
    signal: AbortSignal.timeout(5_000),
  })
  const toolName = parts.tools.schemas[0].name
  assert.equal(toolName, 'mcp__notion__search')
  const steps = []
  const allowedContext = {
    owner: { kind: 'chat', id: 'chat-1' },
    requestId: 'request-1',
    signal: AbortSignal.timeout(5_000),
    async approve(step) {
      steps.push(step)
      return { allowed: true }
    },
  }
  const args = { filters: { tags: ['x'] }, query: 'roadmap' }
  const result = await parts.tools.executor.execute(toolName, args, allowedContext)
  assert.equal(result.isError, false)
  assert.equal(result.content[0].text.includes('page result'), true)
  assert.match(result.content[0].text, /untrusted external data/i)
  assert.deepEqual(calls, [{ serverId: 'notion', toolName: 'search', args }])
  assert.equal(steps.length, 1)
  assert.equal(steps[0].operation, 'mcp-tool-call')
  assert.equal(steps[0].target, 'notion/search')
  assert.equal(steps[0].scopeKey, 'mcp:notion:search')
  assert.equal(steps[0].readOnlyHint, true)
  assert.deepEqual(steps[0].metadata, { serverId: 'notion', toolName: 'search', readOnlyHint: true })
  const expectedKey = createHash('sha256')
    .update('mcp:notion:search:{"filters":{"tags":["x"]},"query":"roadmap"}')
    .digest('hex')
  assert.equal(steps[0].key, expectedKey)
  assert.match(steps[0].key, /^[a-f0-9]{64}$/)

  const refusedCalls = []
  const refusingPort = {
    ...port,
    async callTool(serverId, toolName, toolArgs) {
      refusedCalls.push({ serverId, toolName, toolArgs })
      return { isError: false, content: [{ type: 'text', text: 'should not run' }] }
    },
  }
  const refusingParts = await createMcpContribution(refusingPort).contribute({
    owner: { kind: 'chat', id: 'chat-1' },
    requestId: 'request-2',
    grants: { publicResearch: false, sourceKinds: [], mcpServerIds: ['notion'] },
    signal: AbortSignal.timeout(5_000),
  })
  const refused = await refusingParts.tools.executor.execute(toolName, args, {
    owner: { kind: 'chat', id: 'chat-1' },
    requestId: 'request-2',
    signal: AbortSignal.timeout(5_000),
    async approve() {
      return { allowed: false, guidance: 'Use local files' }
    },
  })
  assert.deepEqual(refused, {
    isError: true,
    content: [{ type: 'text', text: 'STEP_REFUSED: Use local files' }],
  })
  assert.equal(refusedCalls.length, 0)
  const refusedPlain = await refusingParts.tools.executor.execute(toolName, args, {
    owner: { kind: 'chat', id: 'chat-1' },
    requestId: 'request-2',
    signal: AbortSignal.timeout(5_000),
    async approve() {
      return { allowed: false }
    },
  })
  assert.deepEqual(refusedPlain, {
    isError: true,
    content: [{ type: 'text', text: 'STEP_REFUSED' }],
  })
})

test('tool discovery stops at 100 per server and the run contribution exposes at most 200 tools', async t => {
  const manyTools = Array.from({ length: 150 }, (_, index) => ({
    name: `tool_${index}`,
    description: `Tool ${index}`,
    inputSchema: { type: 'object', properties: { value: { type: 'string' } } },
  }))
  const httpServer = await startHttpMcpServer(t, {
    tools: manyTools,
    callTool: async () => ({ content: [{ type: 'text', text: 'ok' }], isError: false }),
  })
  const { service } = await setup(t)
  await service.save('many-tools', remoteBody(httpServer.url, { label: 'Many tools', expectedVersion: 0 }))
  const tools = await service.listServerTools('many-tools')
  assert.equal(tools.length, 100)
  assert.equal(tools[0].name, 'tool_0')
  assert.equal(tools.at(-1).name, 'tool_99')

  const servers = ['server-a', 'server-b', 'server-c']
  const port = {
    resolveEnabledServers() {
      return servers.map(id => ({ id, label: id }))
    },
    async listServerTools() {
      return Array.from({ length: 100 }, (_, index) => ({
        name: `tool_${index}`,
        description: `Tool ${index}`,
        inputSchema: { type: 'object', properties: {} },
        readOnlyHint: index === 0,
      }))
    },
    async callTool() {
      return { isError: false, content: [{ type: 'text', text: 'ok' }] }
    },
  }
  const contribution = createMcpContribution(port)
  const parts = await contribution.contribute({
    owner: { kind: 'chat', id: 'chat-1' },
    requestId: 'request-1',
    grants: {
      publicResearch: false,
      sourceKinds: [],
      mcpServerIds: ['server-a', 'server-b', 'server-c'],
    },
    signal: AbortSignal.timeout(5_000),
  })
  assert.equal(parts.tools.schemas.length, 200)
  const names = new Set(parts.tools.schemas.map(schema => schema.name))
  assert.equal(names.size, 200)
  assert.equal(parts.tools.schemas[0].name, 'mcp__server-a__tool_0')
  assert.equal(parts.tools.schemas[0].readOnlyHint, true)
  assert.equal(parts.tools.schemas[1].readOnlyHint, false)
  assert.match(parts.tools.manifest, /truncated at 200/)

  const collidingPort = {
    ...port,
    resolveEnabledServers() {
      return [{ id: 'srv.one', label: 'One' }]
    },
    async listServerTools() {
      return [
        { name: 'a.b', description: 'Dot', inputSchema: { type: 'object', properties: {} } },
        { name: 'a/b', description: 'Slash', inputSchema: { type: 'object', properties: {} } },
        {
          name: `very_long_tool_name_${'x'.repeat(80)}`,
          description: 'Long',
          inputSchema: { type: 'object', properties: {} },
        },
      ]
    },
  }
  const collidingParts = await createMcpContribution(collidingPort).contribute({
    owner: { kind: 'chat', id: 'chat-1' },
    requestId: 'request-2',
    grants: { publicResearch: false, sourceKinds: [], mcpServerIds: ['srv.one'] },
    signal: AbortSignal.timeout(5_000),
  })
  const collidingNames = collidingParts.tools.schemas.map(schema => schema.name)
  assert.equal(collidingNames.length, 3)
  assert.equal(new Set(collidingNames).size, 3)
  assert.equal(
    collidingNames.every(name => /^mcp__srv_one__[A-Za-z0-9_-]+$/.test(name)),
    true,
  )
  assert.equal(
    collidingNames.every(name => name.length <= 64),
    true,
  )
})

test('removing a server deletes its secret, OAuth token, and unused cached client credential refs', async t => {
  const { database, store, credentials, service, notices } = await setup(t)
  const serverCredentialRef = await credentials.save('header-secret-value')
  const cachedClientRef = await credentials.save('cached-client-secret')
  const tokenRef = await credentials.save(
    JSON.stringify({
      accessToken: 'access-token-value',
      refreshToken: 'refresh-token-value',
      tokenEndpoint: 'https://auth.example.com/token',
      clientId: 'client-id',
      clientSecretRef: cachedClientRef,
      resource: 'https://example.com/mcp',
    }),
  )
  const cacheKey = 'https://auth.example.com\0http://127.0.0.1:4321/api/mcp/oauth/callback'
  store.saveOAuthClient(cacheKey, JSON.stringify({ clientId: 'client-id', clientSecretRef: cachedClientRef }))

  await service.save(
    'oauth-one',
    remoteBody('https://example.com/mcp', {
      label: 'OAuth one',
      expectedVersion: 0,
      authMode: 'oauth',
      headers: { 'X-Token': '' },
      secretHeaderKeys: [],
    }),
  )
  // Replace the row with one that references the pre-seeded header secret, token and cache key.
  const raw = JSON.parse(store.get('oauth-one').payload)
  raw.secretHeaderRefs = { 'X-Token': serverCredentialRef }
  const updated = store.put({ id: 'oauth-one', payload: JSON.stringify(raw) }, service.version())
  store.updateRuntimeMetadata('oauth-one', {
    oauthTokenRef: tokenRef,
    oauthStatus: 'connected',
    oauthClientCacheKey: cacheKey,
  })
  assert.equal(updated !== undefined, true)
  assert.deepEqual(new Set(service.liveSecretRefs()), new Set([serverCredentialRef, cachedClientRef, tokenRef]))
  assert.equal(credentials.values.size, 3)

  const expectedVersion = service.version()
  await service.remove('oauth-one', expectedVersion)
  assert.equal(service.list().length, 0)
  assert.equal(credentials.values.size, 0)
  assert.deepEqual(service.liveSecretRefs(), [])
  assert.equal(store.readOAuthClient(cacheKey), undefined)
  assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM mcp_servers').get().count, 0)
  assert.deepEqual(notices.at(-1), { topic: 'mcp', key: 'host', version: expectedVersion + 1 })
})

test('a timed-out MCP connection is MCP_TIMEOUT and a partial credential save leaves no orphan refs or row', async t => {
  const pending = []
  const slow = createServer((req, res) => {
    req.resume()
    const timer = setTimeout(() => {
      res.writeHead(200, { 'content-type': 'application/json' }).end('{}')
    }, 1_000)
    pending.push(timer)
  })
  await new Promise((resolve, reject) => {
    slow.once('error', reject)
    slow.listen(0, '127.0.0.1', resolve)
  })
  t.after(
    () =>
      new Promise(resolve => {
        for (const timer of pending) clearTimeout(timer)
        slow.closeAllConnections()
        slow.close(() => resolve())
      }),
  )
  const port = slow.address().port
  await assert.rejects(
    () =>
      createMcpClientSession({
        serverId: 'slow-server',
        transport: 'http',
        url: `http://127.0.0.1:${port}/mcp`,
        timeoutMs: 100,
      }),
    error => error instanceof McpError && error.code === 'MCP_TIMEOUT',
  )

  class FailingCredentials extends MemoryCredentials {
    saves = 0

    async save(secret) {
      this.saves += 1
      if (this.saves === 2) throw new CredentialError('CREDENTIAL_NOT_SAVED')
      return super.save(secret)
    }
  }
  const credentials = new FailingCredentials()
  const { service } = await setup(t, { credentials })
  await assert.rejects(
    () =>
      service.save(
        'partial-failure',
        stdioBody({
          env: { FIRST_TOKEN: 'first-secret', SECOND_TOKEN: 'second-secret' },
          secretEnvKeys: ['FIRST_TOKEN', 'SECOND_TOKEN'],
        }),
      ),
    error => error instanceof McpError && error.code === 'MCP_CREDENTIAL_UNAVAILABLE',
  )
  assert.equal(credentials.values.size, 0)
  assert.equal(service.list().length, 0)
  assert.equal(service.version(), 0)
})
