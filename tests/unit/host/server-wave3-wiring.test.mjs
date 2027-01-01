/**
 * Tests: Wave 3 Task 09 composition root wiring for three runtimes, the public MCP OAuth callback seam,
 * link-folder approval recording, and MCP change notices on the SSE change feed.
 * Environment: real `startLocalWeb` Host over loopback HTTP with temporary Application Storage and fake
 * opencode/claude-code/codex CLI scripts passed through the runtime option seams. A fake Claude script calls the
 * real Host tool bridge for `read_external`; SQLite databases, credential storage (in-memory test store), routes and
 * run controller are real. No real CLI, model provider, external network or DPAPI call is used.
 * Fault check: registering only opencode, not rescanning, rejecting a CLI model without BYOK providers, requiring a
 * Bearer token on the OAuth callback or skipping the Host check, dropping link-folder recording or its refusal
 * propagation, not publishing the mcp notice, or reading live secrets one by one makes the matching assertion fail.
 * Run: pnpm build && node --test tests/unit/host/server-wave3-wiring.test.mjs
 * Expected values source: Wave 3 Task 09 wiring specification and contracts fixtures.
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { startLocalWeb } from '../../../apps/host/lib/server.js'
import { waitFor } from '../../fixtures/host/wait-for.mjs'

const fakeOpenCode = fileURLToPath(new URL('../../fixtures/host/fake-opencode.mjs', import.meta.url))

const fakeClaudeScript = String.raw`
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
const [logFile, ...args] = process.argv.slice(2)
const mode = existsSync(logFile + '.mode.json') ? JSON.parse(readFileSync(logFile + '.mode.json', 'utf8')) : {}
const log = entry => appendFileSync(logFile, JSON.stringify({ pid: process.pid, ...entry }) + '\n')
const out = value => process.stdout.write(JSON.stringify(value) + '\n')
if (args[0] === '--version') {
  log({ command: 'version' })
  process.stdout.write((mode.version ?? '2.0.0 (Claude Code)') + '\n')
  process.exit(0)
}
if (args[0] === '--help') {
  log({ command: 'help' })
  process.stdout.write('  --include-partial-messages\n  --thinking-display <mode>\n')
  process.exit(0)
}
if (args[0] === 'auth' && args[1] === 'status') {
  log({ command: 'auth' })
  process.stdout.write(JSON.stringify({ authenticated: true }) + '\n')
  process.exit(0)
}
if (args[0] !== '-p') process.exit(64)
let raw = ''
for await (const chunk of process.stdin) raw += chunk
let prompt = raw
try {
  const line = raw.trim().split('\n').at(-1)
  const parsed = JSON.parse(line)
  prompt = parsed.message.content[0].text
} catch {}
const sessionIndex = args.indexOf('--session-id')
const resumeIndex = args.indexOf('--resume')
const sessionId = resumeIndex >= 0 ? args[resumeIndex + 1] : args[sessionIndex + 1]
const mcpIndex = args.indexOf('--mcp-config')
let mcp = null
if (mcpIndex >= 0) {
  try {
    mcp = JSON.parse(readFileSync(args[mcpIndex + 1], 'utf8'))
  } catch {}
}
log({ command: 'run', prompt, sessionId, args })
let toolText = ''
const readMatches = [...prompt.matchAll(/\[read\]([^\r\n]+)/g)]
const readPath = readMatches.at(-1)?.[1].trim()
if (readPath && mcp && mcp.mcpServers && mcp.mcpServers.deckagent && mcp.mcpServers.deckagent.url) {
  const bridge = mcp.mcpServers.deckagent
  const response = await fetch(bridge.url, {
    method: 'POST',
    headers: {
      ...bridge.headers,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'read_external', arguments: { path: readPath } },
    }),
  })
  const body = await response.json()
  toolText =
    body && body.result && body.result.content && body.result.content[0]
      ? body.result.content[0].text
      : ''
  log({ command: 'tool', isError: body && body.result ? body.result.isError : null, toolText })
}
out({ type: 'system', subtype: 'init', session_id: sessionId, tools: [] })
const text = toolText ? 'Claude tool result: ' + toolText : 'Hello from Claude'
out({
  type: 'assistant',
  session_id: sessionId,
  message: {
    id: 'msg_1',
    role: 'assistant',
    content: [{ type: 'text', text }],
    usage: { input_tokens: 5, output_tokens: 2 },
  },
})
out({
  type: 'result',
  subtype: 'success',
  is_error: false,
  session_id: sessionId,
  num_turns: 1,
  result: 'done',
  usage: { input_tokens: 5, output_tokens: 2 },
})
process.exit(0)
`

const fakeCodexScript = String.raw`
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
const [logFile, ...args] = process.argv.slice(2)
const mode = existsSync(logFile + '.mode.json') ? JSON.parse(readFileSync(logFile + '.mode.json', 'utf8')) : {}
const log = entry => appendFileSync(logFile, JSON.stringify({ pid: process.pid, ...entry }) + '\n')
const out = value => process.stdout.write(JSON.stringify(value) + '\n')
if (args[0] === '--version') {
  log({ command: 'version' })
  process.stdout.write((mode.version ?? '0.50.0') + '\n')
  process.exit(0)
}
if (args[0] === 'login' && args[1] === 'status') {
  log({ command: 'login-status' })
  process.stdout.write('Logged in as test@example.com\n')
  process.exit(0)
}
if (args[0] === 'debug' && args[1] === 'models') {
  log({ command: 'models' })
  process.stdout.write(
    JSON.stringify({
      models: [
        { slug: 'gpt-5.4', display_name: 'GPT-5.4', visibility: 'list' },
        { slug: 'gpt-5.3-codex', display_name: 'GPT-5.3 Codex', visibility: 'list' },
      ],
    }) + '\n',
  )
  process.exit(0)
}
if (args[0] !== 'exec') process.exit(64)
let prompt = ''
for await (const chunk of process.stdin) prompt += chunk
const threadId = args[1] === 'resume' ? args.at(-1) : '019thread-1'
log({ command: 'run', prompt, threadId, args })
out({ type: 'thread.started', thread_id: threadId })
out({ type: 'turn.started' })
out({ type: 'item.updated', item: { id: 'a1', type: 'agent_message', text: 'Hello from Codex' } })
out({ type: 'item.completed', item: { id: 'a1', type: 'agent_message', text: 'Hello from Codex' } })
out({
  type: 'turn.completed',
  usage: { input_tokens: 6, cached_input_tokens: 0, output_tokens: 3 },
})
process.exit(0)
`

class MemoryCredentials {
  persistent = true
  values = new Map()
  readManyCalls = []
  readCalls = 0

  async save(secret) {
    const ref = `cred-${randomUUID()}`
    this.values.set(ref, secret)
    return ref
  }

  async read(ref) {
    this.readCalls += 1
    if (!this.values.has(ref)) throw new Error('CREDENTIAL_UNAVAILABLE')
    return this.values.get(ref)
  }

  async readMany(references) {
    this.readManyCalls.push([...references])
    const found = new Map()
    for (const ref of references) {
      if (this.values.has(ref)) found.set(ref, this.values.get(ref))
    }
    return found
  }

  async remove(ref) {
    this.values.delete(ref)
  }
}

function baseEnv(extra = {}) {
  return {
    PATH: process.env.PATH ?? '',
    SystemRoot: process.env.SystemRoot ?? '',
    USERPROFILE: process.env.USERPROFILE ?? '',
    ...extra,
  }
}

async function logEntries(log) {
  try {
    return (await readFile(log, 'utf8'))
      .split('\n')
      .filter(Boolean)
      .map(line => JSON.parse(line))
  } catch {
    return []
  }
}

async function startWave3App(t, extra = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-wave3-wiring-'))
  const home = join(dir, 'home')
  await mkdir(home)
  const claudeScript = join(dir, 'fake-claude.mjs')
  const codexScript = join(dir, 'fake-codex.mjs')
  await writeFile(claudeScript, fakeClaudeScript)
  await writeFile(codexScript, fakeCodexScript)
  const logs = {
    opencode: join(dir, 'opencode.log'),
    claude: join(dir, 'claude.log'),
    codex: join(dir, 'codex.log'),
  }
  const credentials = extra.credentials ?? new MemoryCredentials()
  const app = await startLocalWeb({
    dataDir: join(dir, 'data'),
    home,
    credentials,
    openCode: {
      executable: process.execPath,
      launcherArgs: [fakeOpenCode, logs.opencode],
      version: 'fake-1.0.0',
      timeoutMs: 30000,
    },
    claudeCode: {
      executable: process.execPath,
      launcherArgs: [claudeScript, logs.claude],
      env: baseEnv(),
      timeoutMs: 30000,
      probeTimeoutMs: 5000,
    },
    codex: {
      executable: process.execPath,
      launcherArgs: [codexScript, logs.codex],
      env: baseEnv({ CODEX_HOME: join(dir, 'codex-home'), USERPROFILE: home }),
      timeoutMs: 30000,
      probeTimeoutMs: 5000,
    },
    ...extra.options,
  })
  t.after(async () => {
    await app.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const call = async (path, method = 'GET', body, headers = {}) => {
    const response = await fetch(`${app.origin}/api/${path}`, {
      method,
      headers: {
        authorization: `Bearer ${app.token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const text = await response.text()
    let data
    try {
      data = JSON.parse(text)
    } catch {
      data = text
    }
    return { status: response.status, data, text, headers: response.headers }
  }
  return { app, dir, home, logs, credentials, call }
}

function rawRequest(origin, path, headers) {
  return new Promise((resolve, reject) => {
    const url = new URL(origin)
    const request = httpRequest({ hostname: url.hostname, port: url.port, method: 'GET', path, headers }, response => {
      let body = ''
      response.setEncoding('utf8')
      response.on('data', chunk => {
        body += chunk
      })
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body }))
    })
    request.on('error', reject)
    request.end()
  })
}

async function openChanges(origin, token) {
  const controller = new AbortController()
  const response = await fetch(`${origin}/api/changes`, {
    headers: { authorization: `Bearer ${token}` },
    signal: controller.signal,
  })
  assert.equal(response.status, 200)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const queue = []
  let buffer = ''
  let done = false
  const pump = (async () => {
    try {
      for (;;) {
        const part = await reader.read()
        if (part.done) break
        buffer += decoder.decode(part.value, { stream: true })
        for (;;) {
          const index = buffer.indexOf('\n\n')
          if (index < 0) break
          const raw = buffer.slice(0, index)
          buffer = buffer.slice(index + 2)
          const data = raw
            .split('\n')
            .filter(line => line.startsWith('data: '))
            .map(line => line.slice('data: '.length))
            .join('\n')
          if (!data) continue
          try {
            queue.push(JSON.parse(data))
          } catch {
            // A partial event stays in the stream for the next chunk.
          }
        }
      }
    } catch {
      if (!controller.signal.aborted) throw new Error('SSE read failed')
    }
    done = true
  })()
  const waitForEvent = async predicate => {
    const matched = await waitFor(() => {
      const index = queue.findIndex(predicate)
      return index < 0 ? undefined : queue.splice(index, 1)[0]
    })
    return matched
  }
  return {
    waitForEvent,
    async close() {
      controller.abort()
      await reader.cancel().catch(() => {})
      await pump
    },
    get done() {
      return done
    },
  }
}

async function createClaudeChat(call) {
  const created = await call('sessions', 'POST', {
    selection: { runtimeId: 'claude-code', provider: 'claude-code', model: 'default' },
  })
  assert.equal(created.status, 201, created.text)
  assert.deepEqual(created.data.selection, {
    runtimeId: 'claude-code',
    provider: 'claude-code',
    model: 'default',
  })
  return created.data.sessionId
}

async function waitForCompleted(call, requestId) {
  return waitFor(async () => {
    const snapshot = await call(`requests/${requestId}`)
    if (snapshot.status !== 200) return undefined
    return snapshot.data.status === 'completed' ? snapshot.data : undefined
  })
}

test('multi-runtime settings expose three runtimes, rescan them, and run a claude-code turn without BYOK providers', async t => {
  const { call, logs } = await startWave3App(t)
  const settings = await call('settings')
  assert.equal(settings.status, 200)
  assert.deepEqual(settings.data.providers, [])
  assert.deepEqual(
    settings.data.runtimes.map(runtime => runtime.id),
    ['opencode', 'claude-code', 'codex'],
  )
  for (const runtime of settings.data.runtimes) assert.equal(runtime.available, true, runtime.id)

  const versionCallsBefore = (await logEntries(logs.claude)).filter(entry => entry.command === 'version').length
  await writeFile(`${logs.claude}.mode.json`, JSON.stringify({ version: '2.1.0 (Claude Code)' }))
  const checked = await call('settings/runtime/check', 'POST', { runtimeId: 'claude-code' })
  assert.equal(checked.status, 200, checked.text)
  assert.equal(checked.data.runtimes.length, 3)
  assert.equal(
    checked.data.runtimes.find(runtime => runtime.id === 'claude-code').detail.version,
    '2.1.0 (Claude Code)',
  )
  assert.equal(checked.data.runtimes.find(runtime => runtime.id === 'claude-code').available, true)
  const versionCallsAfter = (await logEntries(logs.claude)).filter(entry => entry.command === 'version').length
  assert.ok(versionCallsAfter > versionCallsBefore)

  const sessionId = await createClaudeChat(call)
  const sent = await call('requests', 'POST', { sessionId, input: 'Say hello' })
  assert.equal(sent.status, 202, sent.text)
  const completed = await waitForCompleted(call, sent.data.requestId)
  assert.equal(completed.status, 'completed')
  assert.ok(completed.text.includes('Hello from Claude'))
  const run = (await logEntries(logs.claude)).find(entry => entry.command === 'run')
  assert.ok(run.prompt.includes('Say hello'))
  assert.equal((await call('settings')).data.providers.length, 0)

  const preferences = (await call('preferences')).data
  const saved = await call('preferences', 'PUT', {
    defaultModel: { runtimeId: 'claude-code', provider: 'claude-code', model: 'default' },
    expectedVersion: preferences.version,
  })
  assert.equal(saved.status, 200, saved.text)
  const defaultChat = await call('sessions', 'POST', {})
  assert.equal(defaultChat.status, 201)
  assert.deepEqual(defaultChat.data.selection, {
    runtimeId: 'claude-code',
    provider: 'claude-code',
    model: 'default',
  })
})

test('GET /api/mcp/oauth/callback works without Bearer only with the Host header and returns static 400 HTML', async t => {
  const { app } = await startWave3App(t)
  const response = await fetch(`${app.origin}/api/mcp/oauth/callback?state=missing`)
  assert.equal(response.status, 400)
  assert.match(response.headers.get('content-type') ?? '', /^text\/html/)
  assert.match(response.headers.get('content-security-policy') ?? '', /script-src 'self'/)
  const html = await response.text()
  assert.equal(/<script/i.test(html), false)
  assert.match(html, /MCP_OAUTH_INVALID_STATE/)
  assert.match(html, /Close this tab and return to DeckAgent\./)

  const denied = await rawRequest(app.origin, '/api/mcp/oauth/callback?state=missing', { host: 'evil.example' })
  assert.equal(denied.status, 403)
  assert.match(denied.body, /ORIGIN_DENIED/)
})

test('link-folder approval links a valid external folder and keeps a forbidden folder pending with 403', async t => {
  const { dir, home, call } = await startWave3App(t)
  const outsideDir = join(dir, 'outside')
  await mkdir(outsideDir)
  const outsideFile = join(outsideDir, 'notes.txt')
  await writeFile(outsideFile, 'outside notes content\n')
  const homeFile = join(home, 'notes.txt')
  await writeFile(homeFile, 'home notes content\n')

  const sessionId = await createClaudeChat(call)
  const sent = await call('requests', 'POST', { sessionId, input: `[read]${outsideFile}` })
  assert.equal(sent.status, 202, sent.text)
  const firstApproval = await waitFor(async () => {
    const snapshot = await call(`requests/${sent.data.requestId}`)
    return snapshot.data.pendingApproval ?? undefined
  })
  assert.equal(firstApproval.operation, 'read-file')
  assert.equal(firstApproval.target, await realpath(outsideFile))
  assert.equal(firstApproval.metadata.folderPath, await realpath(outsideDir))
  const linked = await call(`requests/${sent.data.requestId}/approvals/${firstApproval.approvalId}/decision`, 'POST', {
    decision: 'link-folder',
  })
  assert.equal(linked.status, 200, linked.text)
  assert.equal(linked.data.state, 'allowed')
  assert.equal(linked.data.decisionScope, 'link-folder')
  const firstCompleted = await waitForCompleted(call, sent.data.requestId)
  assert.ok(firstCompleted.text.includes('outside notes content'))
  const workspaces = (await call('workspaces')).data
  const defaultWorkspace = workspaces.workspaces.find(workspace => workspace.id === 'default')
  const canonicalOutside = await realpath(outsideDir)
  assert.equal(
    defaultWorkspace.linkedFolders.some(folder => folder.folder === canonicalOutside),
    true,
  )

  const second = await call('requests', 'POST', { sessionId, input: `[read]${homeFile}` })
  assert.equal(second.status, 202, second.text)
  const forbiddenApproval = await waitFor(async () => {
    const snapshot = await call(`requests/${second.data.requestId}`)
    return snapshot.data.pendingApproval ?? undefined
  })
  assert.equal(forbiddenApproval.operation, 'read-file')
  assert.equal(forbiddenApproval.metadata.folderPath, await realpath(home))
  const refused = await call(
    `requests/${second.data.requestId}/approvals/${forbiddenApproval.approvalId}/decision`,
    'POST',
    { decision: 'link-folder' },
  )
  assert.equal(refused.status, 403, refused.text)
  assert.equal(refused.data.error.code, 'WORKSPACE_FOLDER_REFUSED')
  const stillPending = await call(`requests/${second.data.requestId}`)
  assert.equal(stillPending.data.status, 'waiting_approval')
  assert.equal(stillPending.data.pendingApproval.approvalId, forbiddenApproval.approvalId)
  const allowedOnce = await call(
    `requests/${second.data.requestId}/approvals/${forbiddenApproval.approvalId}/decision`,
    'POST',
    { decision: 'allow-once' },
  )
  assert.equal(allowedOnce.status, 200, allowedOnce.text)
  const secondCompleted = await waitForCompleted(call, second.data.requestId)
  assert.ok(secondCompleted.text.includes('home notes content'))
})

test('GET /api/changes streams an mcp change notice after PUT /api/mcp/servers/:id and live secrets read as one batch', async t => {
  const credentials = new MemoryCredentials()
  const { app, call } = await startWave3App(t, { credentials })
  const stream = await openChanges(app.origin, app.token)
  try {
    const initial = await stream.waitForEvent(event => event.topic === 'mcp')
    assert.equal(initial.key, 'host')
    assert.equal(initial.version, 0)
    const saved = await call('mcp/servers/local-notes', 'PUT', {
      transport: 'stdio',
      label: 'Local notes',
      enabled: true,
      expectedVersion: 0,
      command: process.execPath,
      args: ['-e', ''],
      env: { API_TOKEN: 'super-secret-token' },
      secretEnvKeys: ['API_TOKEN'],
      timeoutMs: 10000,
    })
    assert.equal(saved.status, 200, saved.text)
    assert.equal(saved.data.id, 'local-notes')
    const notice = await stream.waitForEvent(event => event.topic === 'mcp' && event.version >= 1)
    assert.equal(notice.key, 'host')
    assert.equal(notice.version, 1)
    await waitFor(() => credentials.readManyCalls.length > 0)
    assert.ok(credentials.readManyCalls.some(refs => refs.length === 1))
    assert.equal(credentials.readCalls, 0)
  } finally {
    await stream.close()
  }
})
