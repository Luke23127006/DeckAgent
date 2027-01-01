/**
 * Tests: Wave 3 Gap 1.1 CodexAgentRuntime discovery, availability, auth probe, debug models parsing and fallback,
 * strict exec flags, bridge bearer env token, streaming thinking/text/usage events, thread id binding, resume
 * without -C, automatic fresh fallback, reasoning effort flags, error classification with redacted stderr tails,
 * abort cleanup, owner data deletion and orphan sweep.
 * Environment: compiled Host modules with a temporary fake Codex CLI script passed through launcherArgs. Loopback
 * HTTP uses the real tool bridge; no real CLI, provider, network or database runs.
 * Fault check: removing strict flags, DECKAGENT_MCP_TOKEN, resume flag differences, stream deduplication, resume
 * fallback, redaction, abort kill or owner sweep makes the matching assertion fail.
 * Run: node --test tests/unit/host/codex-runtime.test.mjs (after pnpm build)
 * Expected values source: Wave 3 Gap 1.1 Codex adapter specification.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { classifyCodexError, parseCodexEvent } from '../../../apps/host/lib/types/runtimes/codex/events.js'
import { CodexAgentRuntime, findCodexExecutable } from '../../../apps/host/lib/types/runtimes/codex/index.js'
import { waitFor } from '../../fixtures/host/wait-for.mjs'

const fakeCodexLines = [
  'import { appendFileSync, existsSync, readFileSync } from "node:fs"',
  'const [logFile, ...args] = process.argv.slice(2)',
  'const mode = existsSync(logFile + ".mode.json") ? JSON.parse(readFileSync(logFile + ".mode.json", "utf8")) : {}',
  'const log = entry => appendFileSync(logFile, JSON.stringify({ pid: process.pid, ...entry }) + "\\n")',
  'const out = value => process.stdout.write(JSON.stringify(value) + "\\n")',
  'const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))',
  'if (args[0] === "--version") { log({ command: "version" }); process.stdout.write((mode.version ?? "0.50.0") + "\\n"); process.exit(mode.versionExit ?? 0) }',
  'if (args[0] === "login" && args[1] === "status") {',
  '  log({ command: "login-status" })',
  '  if (mode.login === "missing") { process.stderr.write("Not logged in. Run codex login.\\n"); process.exit(1) }',
  '  if (mode.login === "missing-zero") { process.stderr.write("Not logged in\\n"); process.exit(0) }',
  '  if (mode.login === "auth") { process.stderr.write("authentication failed for credentials\\n"); process.exit(1) }',
  '  if (mode.login === "unknown") { process.stderr.write("temporary failure\\n"); process.exit(1) }',
  '  process.stdout.write("Logged in as user@example.com\\n")',
  '  process.exit(0)',
  '}',
  'if (args[0] === "debug" && args[1] === "models") {',
  '  log({ command: "models" })',
  '  if (mode.models === "fail") { process.stderr.write("debug failed\\n"); process.exit(1) }',
  '  if (mode.models === "invalid") { process.stdout.write("not json\\n"); process.exit(0) }',
  '  const payload = mode.modelsJson ?? { models: [{ slug: "gpt-5.4", display_name: "GPT-5.4", visibility: "list" }, { slug: "gpt-5.3-codex", display_name: "GPT-5.3 Codex", visibility: "list" }, { slug: "hidden-one", display_name: "Hidden", visibility: "hidden" }] }',
  '  process.stdout.write(JSON.stringify(payload) + "\\n")',
  '  process.exit(0)',
  '}',
  'if (args[0] !== "exec") process.exit(64)',
  'let prompt = ""',
  'for await (const chunk of process.stdin) prompt += chunk',
  'const resume = args[1] === "resume"',
  'const bridgeArg = args.find(arg => arg.startsWith("mcp_servers.deckagent.url=\\""))',
  'const bridgeUrl = bridgeArg ? bridgeArg.slice("mcp_servers.deckagent.url=\\"".length, -1) : null',
  'log({ command: "exec", args, prompt, cwd: process.cwd(), resume, bridgeUrl, hasTokenEnv: Boolean(process.env.DECKAGENT_MCP_TOKEN), tokenEnv: process.env.DECKAGENT_MCP_TOKEN ?? null, env: { USERPROFILE: process.env.USERPROFILE ?? null, HOME: process.env.HOME ?? null, CODEX_HOME: process.env.CODEX_HOME ?? null, PATH: process.env.PATH ?? null, APPDATA: process.env.APPDATA ?? null } })',
  'if (resume && prompt.includes("[fail-resume]")) { process.stderr.write("thread not found\\n"); process.exit(2) }',
  'const threadId = resume ? args.at(-1) : (mode.threadId ?? "019thread-1")',
  'if (prompt.includes("[hang]")) { out({ type: "thread.started", thread_id: threadId }); await sleep(100000); process.exit(0) }',
  'if (prompt.includes("[rate-limit]") || prompt.includes("[auth-error]")) {',
  '  process.stderr.write("Authorization: Bearer " + (process.env.DECKAGENT_MCP_TOKEN ?? "none") + "\\n")',
  '  process.stderr.write("bridge token " + (process.env.DECKAGENT_MCP_TOKEN ?? "none") + "\\n")',
  '  process.stderr.write("provider key " + (process.env.OPENAI_API_KEY ?? "none") + "\\n")',
  '  if (prompt.includes("[rate-limit]")) out({ type: "turn.failed", error: { message: "429 rate limit exceeded" } })',
  '  else out({ type: "error", message: "401 Unauthorized: authentication failed" })',
  '  process.exit(1)',
  '}',
  'out({ type: "thread.started", thread_id: threadId })',
  'out({ type: "turn.started" })',
  'out({ type: "item.started", item: { id: "cmd_1", type: "command_execution", status: "in_progress" } })',
  'out({ type: "item.updated", item: { id: "r1", type: "reasoning", text: "Th" } })',
  'out({ type: "item.updated", item: { id: "r1", type: "reasoning", text: "Think" } })',
  'if (prompt.includes("[tool]")) {',
  '  let toolText = ""',
  '  if (bridgeUrl) {',
  '    try {',
  '      const response = await fetch(bridgeUrl, { method: "POST", headers: { authorization: "Bearer " + (process.env.DECKAGENT_MCP_TOKEN ?? ""), "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "echo", arguments: { value: "hi" } } }) })',
  '      const body = await response.json()',
  '      toolText = body?.result?.content?.[0]?.text ?? ""',
  '    } catch (error) { toolText = "ERROR " + String(error) }',
  '  }',
  '  log({ command: "tool-result", toolText })',
  '  out({ type: "item.completed", item: { id: "t1", type: "mcp_tool_call", status: "completed" } })',
  '  out({ type: "item.updated", item: { id: "a2", type: "agent_message", text: "Hel" } })',
  '  out({ type: "item.completed", item: { id: "a2", type: "agent_message", text: "Hello" } })',
  '} else {',
  '  out({ type: "item.updated", item: { id: "a1", type: "agent_message", text: "Hel" } })',
  '  out({ type: "item.completed", item: { id: "a1", type: "agent_message", text: "Hello" } })',
  '}',
  'out({ type: "turn.completed", usage: { input_tokens: 12, cached_input_tokens: 3, output_tokens: 7 } })',
  'process.exit(0)',
]

async function createFakeCodex(dir) {
  const script = join(dir, 'fake-codex.mjs')
  await writeFile(script, fakeCodexLines.join('\n'))
  return script
}

function baseEnv(extra = {}) {
  return {
    PATH: process.env.PATH ?? '',
    SystemRoot: process.env.SystemRoot ?? '',
    USERPROFILE: process.env.USERPROFILE ?? '',
    ...extra,
  }
}

async function writeMode(log, mode) {
  await writeFile(`${log}.mode.json`, JSON.stringify(mode))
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

function memoryBindings() {
  const bound = new Map()
  const completed = new Map()
  return {
    binding: ownerKey => bound.get(ownerKey),
    bind(binding) {
      bound.set(binding.ownerKey, binding)
      completed.set(binding.ownerKey, binding.lastRequestId)
    },
    unbind(ownerKey) {
      bound.delete(ownerKey)
    },
    lastCompletedRequestId(ownerKey, currentRequestId) {
      const requestId = completed.get(ownerKey)
      return requestId === currentRequestId ? undefined : requestId
    },
  }
}

function runInput(overrides = {}) {
  return {
    owner: { kind: 'chat', id: 'chat-1' },
    requestId: 'request-1',
    provider: {
      provider: 'codex',
      protocol: 'responses',
      baseUrl: 'https://api.openai.com/v1',
      model: 'default',
    },
    instructions: [],
    resources: [{ kind: 'conversation', messages: [{ role: 'user', content: 'hello' }] }],
    stepLimit: 8,
    signal: new AbortController().signal,
    onApprovalWait: () => () => {},
    ...overrides,
  }
}

function toolSet(calls) {
  return {
    context: 'Host capability context',
    manifest: 'Host manifest data',
    schemas: [
      {
        name: 'echo',
        description: 'Echo a value',
        inputSchema: {
          type: 'object',
          properties: { value: { type: 'string' } },
          required: ['value'],
          additionalProperties: false,
        },
      },
    ],
    async call(name, args) {
      calls.push({ name, args })
      return { isError: false, content: [{ type: 'text', text: `${name}:${args.value}` }] }
    },
  }
}

function sinkCollector() {
  const events = []
  const usages = []
  return {
    events,
    usages,
    sink: {
      async emit(event) {
        events.push(event)
      },
      usage(total) {
        usages.push(total)
      },
    },
  }
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex').slice(0, 32)
}

async function remainsPending(promise, ms) {
  let timer
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => resolve('pending'), ms)
  })
  try {
    return await Promise.race([promise.then(() => 'settled'), timeout])
  } finally {
    clearTimeout(timer)
  }
}

test('parseCodexEvent reads thread, item and usage events and classifyCodexError maps provider failures', () => {
  assert.deepEqual(parseCodexEvent({ type: 'thread.started', thread_id: '019thread-1' }), {
    type: 'thread',
    threadId: '019thread-1',
  })
  assert.deepEqual(parseCodexEvent({ type: 'turn.started' }), { type: 'turn_started' })
  assert.deepEqual(parseCodexEvent({ type: 'item.updated', item: { id: 'r1', type: 'reasoning', text: 'plan' } }), {
    type: 'thinking',
    itemId: 'r1',
    text: 'plan',
  })
  assert.deepEqual(
    parseCodexEvent({ type: 'item.completed', item: { id: 'a1', type: 'agent_message', text: 'answer' } }),
    { type: 'text', itemId: 'a1', text: 'answer' },
  )
  assert.deepEqual(parseCodexEvent({ type: 'item.completed', item: { type: 'mcp_tool_call', status: 'completed' } }), {
    type: 'other',
  })
  assert.deepEqual(
    parseCodexEvent({
      type: 'turn.completed',
      usage: { input_tokens: 12, cached_input_tokens: 3, output_tokens: 7 },
    }),
    { type: 'usage', inputTokens: 12, outputTokens: 7 },
  )
  assert.deepEqual(parseCodexEvent({ type: 'turn.failed', error: { message: '429 rate limit exceeded' } }), {
    type: 'error',
    message: '429 rate limit exceeded',
  })
  assert.deepEqual(parseCodexEvent({ type: 'error', message: '401 Unauthorized' }), {
    type: 'error',
    message: '401 Unauthorized',
  })
  assert.equal(parseCodexEvent({ type: 'unknown.event' }).type, 'other')
  assert.equal(parseCodexEvent({ nope: true }), undefined)
  assert.equal(parseCodexEvent(42), undefined)

  assert.deepEqual(classifyCodexError('401 Unauthorized: authentication failed'), {
    category: 'provider-auth',
    code: 'PROVIDER_AUTH',
    retryable: false,
    detail: { httpStatus: 401, retryable: false },
  })
  assert.deepEqual(classifyCodexError('429 rate limit exceeded'), {
    category: 'provider-rate-limit',
    code: 'PROVIDER_RATE_LIMIT',
    retryable: true,
    detail: { httpStatus: 429, retryable: true },
  })
  assert.deepEqual(classifyCodexError('insufficient_quota credit balance too low'), {
    category: 'provider-quota',
    code: 'PROVIDER_QUOTA',
    retryable: false,
    detail: { retryable: false },
  })
  assert.deepEqual(classifyCodexError('prompt is too long for the context window'), {
    category: 'context-limit',
    code: 'CONTEXT_LIMIT',
    retryable: false,
    detail: { retryable: false },
  })
  assert.deepEqual(classifyCodexError('connect ECONNRESET network failure'), {
    category: 'provider-network',
    code: 'PROVIDER_NETWORK',
    retryable: true,
    detail: { retryable: true },
  })
  assert.deepEqual(classifyCodexError('unexpected failure'), {
    category: 'provider-other',
    code: 'RUNTIME_FAILED',
    retryable: false,
    detail: { retryable: false },
  })
})

test('availability caches the version, authProbe reads login status and listModels parses debug models with fallback', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-codex-probe-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'runtime')
  const log = join(dir, 'probe.log')
  const script = await createFakeCodex(dir)
  const runtime = new CodexAgentRuntime(root, memoryBindings(), {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv({ CODEX_HOME: join(dir, 'codex-home') }),
  })

  assert.deepEqual(await runtime.availability(), {
    available: true,
    detail: { executablePath: process.execPath, version: '0.50.0' },
  })
  assert.deepEqual(await runtime.availability(), {
    available: true,
    detail: { executablePath: process.execPath, version: '0.50.0' },
  })
  assert.equal((await logEntries(log)).filter(entry => entry.command === 'version').length, 1)
  assert.equal((await runtime.rescan()).available, true)
  assert.equal((await logEntries(log)).filter(entry => entry.command === 'version').length, 2)

  assert.deepEqual(await runtime.authProbe(), { status: 'ok' })
  const loginProbesAfterFirst = (await logEntries(log)).filter(entry => entry.command === 'login-status').length
  await writeMode(log, { login: 'missing' })
  assert.deepEqual(await runtime.authProbe(), { status: 'ok' })
  assert.deepEqual(await runtime.authProbe(), { status: 'ok' })
  assert.equal(
    (await logEntries(log)).filter(entry => entry.command === 'login-status').length,
    loginProbesAfterFirst,
    'Repeated authProbe calls reuse the cached result until rescan',
  )
  await runtime.rescan()
  assert.deepEqual(await runtime.authProbe(), {
    status: 'missing',
    hint: 'Run `codex login` in a terminal, then click Rescan.',
  })
  await writeMode(log, { login: 'missing-zero' })
  await runtime.rescan()
  assert.deepEqual(await runtime.authProbe(), {
    status: 'missing',
    hint: 'Run `codex login` in a terminal, then click Rescan.',
  })
  await writeMode(log, { login: 'auth' })
  await runtime.rescan()
  assert.deepEqual(await runtime.authProbe(), {
    status: 'missing',
    hint: 'Run `codex login` in a terminal, then click Rescan.',
  })
  await writeMode(log, { login: 'unknown' })
  await runtime.rescan()
  assert.deepEqual(await runtime.authProbe(), { status: 'unknown' })

  await writeMode(log, {})
  const keyRuntime = new CodexAgentRuntime(root, memoryBindings(), {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv({ CODEX_API_KEY: 'codex-key-value' }),
  })
  const before = (await logEntries(log)).filter(entry => entry.command === 'login-status').length
  assert.deepEqual(await keyRuntime.authProbe(), { status: 'ok' })
  assert.equal((await logEntries(log)).filter(entry => entry.command === 'login-status').length, before)
  const openAiRuntime = new CodexAgentRuntime(root, memoryBindings(), {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv({ OPENAI_API_KEY: 'sk-proj-value' }),
  })
  assert.deepEqual(await openAiRuntime.authProbe(), { status: 'ok' })

  assert.deepEqual(await runtime.listModels(), [
    { id: 'gpt-5.4', label: 'GPT-5.4' },
    { id: 'gpt-5.3-codex', label: 'GPT-5.3 Codex' },
  ])
  const modelProbesAfterFirst = (await logEntries(log)).filter(entry => entry.command === 'models').length
  await writeMode(log, { models: 'fail' })
  assert.deepEqual(await runtime.listModels(), [
    { id: 'gpt-5.4', label: 'GPT-5.4' },
    { id: 'gpt-5.3-codex', label: 'GPT-5.3 Codex' },
  ])
  assert.equal(
    (await logEntries(log)).filter(entry => entry.command === 'models').length,
    modelProbesAfterFirst,
    'Repeated listModels calls reuse the cached catalog until rescan',
  )
  await runtime.rescan()
  const failedModels = await runtime.listModels()
  assert.deepEqual(
    failedModels.map(model => model.id),
    ['default', 'gpt-5.4', 'gpt-5.4-mini', 'gpt-5.3-codex', 'gpt-5.1', 'gpt-5-codex', 'o3', 'o4-mini'],
  )
  const defaultModel = failedModels[0]
  assert.deepEqual(defaultModel.capabilities, {
    contextWindow: 200_000,
    maxOutputTokens: 32_768,
    supportsReasoning: true,
    reasoningOptions: ['default', 'off', 'minimal', 'low', 'medium', 'high', 'xhigh'],
  })
  await writeMode(log, { models: 'invalid' })
  await runtime.rescan()
  assert.equal((await runtime.listModels()).length, 8)
  await writeMode(log, {
    modelsJson: { models: [{ slug: 'only-hidden', display_name: 'Hidden', visibility: 'hidden' }] },
  })
  await runtime.rescan()
  assert.equal((await runtime.listModels()).length, 8)
  await writeMode(log, {
    modelsJson: {
      models: [
        { slug: 'custom-model', display_name: 'Custom', visibility: 'list' },
        { slug: 'custom-model', display_name: 'Duplicate', visibility: 'list' },
        { slug: '', display_name: 'Empty', visibility: 'list' },
        { slug: 'no-label', visibility: 'list' },
      ],
    },
  })
  await runtime.rescan()
  assert.deepEqual(await runtime.listModels(), [{ id: 'custom-model', label: 'Custom' }, { id: 'no-label' }])

  await writeMode(log, { versionExit: 1 })
  const failing = new CodexAgentRuntime(root, memoryBindings(), {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv(),
  })
  const unavailable = await failing.availability()
  assert.equal(unavailable.available, false)
  assert.equal(unavailable.code, 'RUNTIME_UNAVAILABLE')
  assert.ok(unavailable.detail.searchedLocations.length > 0)
  assert.equal(unavailable.detail.fixHint, 'Install Codex CLI and sign in with `codex login`, then rescan.')

  const missingRuntime = new CodexAgentRuntime(join(dir, 'missing-root'), memoryBindings(), {
    env: { PATH: '', USERPROFILE: join(dir, 'empty-home') },
  })
  const missing = await missingRuntime.availability()
  assert.equal(missing.available, false)
  assert.equal(missing.code, 'RUNTIME_UNAVAILABLE')
  assert.ok(missing.detail.searchedLocations.length > 0)
  assert.deepEqual(await missingRuntime.authProbe(), { status: 'unknown' })
  assert.equal((await missingRuntime.listModels()).length, 8)
})

test('findCodexExecutable prefers configured path, DECKAGENT_CODEX and then PATH', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-codex-find-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const configured = join(dir, 'configured', 'codex.exe')
  const envPath = join(dir, 'env', 'codex.exe')
  const pathDir = join(dir, 'path')
  const pathCandidate = join(pathDir, process.platform === 'win32' ? 'codex.cmd' : 'codex')
  for (const file of [configured, envPath, pathCandidate]) {
    await mkdir(join(file, '..'), { recursive: true })
    await writeFile(file, 'fake')
  }
  assert.equal(await findCodexExecutable(configured, { PATH: pathDir }), configured)
  assert.equal(await findCodexExecutable(undefined, { PATH: pathDir, DECKAGENT_CODEX: envPath }), envPath)
  assert.equal(await findCodexExecutable(undefined, { PATH: pathDir }), pathCandidate)
  assert.equal(await findCodexExecutable(undefined, { PATH: '' }), undefined)
})

test('fresh exec uses strict flags, passes DECKAGENT_MCP_TOKEN, calls a Host tool and binds the thread id', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-codex-run-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'runtime')
  const log = join(dir, 'run.log')
  const script = await createFakeCodex(dir)
  const bindings = memoryBindings()
  const codexHome = join(dir, 'codex-home')
  const userProfile = join(dir, 'user-profile')
  const runtime = new CodexAgentRuntime(root, bindings, {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv({ CODEX_HOME: codexHome, USERPROFILE: userProfile }),
  })
  const calls = []
  const events = sinkCollector()
  const result = await runtime.run(
    runInput({
      requestId: 'request-1',
      instructions: ['Be concise.'],
      tools: toolSet(calls),
      resources: [
        {
          kind: 'conversation',
          messages: [
            { role: 'user', content: 'earlier' },
            { role: 'assistant', content: 'reply' },
            { role: 'user', content: '[tool] hello' },
          ],
        },
      ],
    }),
    events.sink,
  )

  assert.equal(result.status, 'completed')
  assert.deepEqual(result.usage, { modelCalls: 1, inputTokens: 12, outputTokens: 7 })
  assert.equal(typeof result.commit, 'function')
  const entries = await logEntries(log)
  const runEntry = entries.find(entry => entry.command === 'exec')
  const args = runEntry.args
  assert.equal(runEntry.cwd, join(root, 'chats', sha256('chat:chat-1'), 'work'))
  assert.equal(args[0], 'exec')
  assert.equal(args[1], '--json')
  assert.ok(args.includes('--skip-git-repo-check'))
  assert.ok(args.includes('--ignore-user-config'))
  assert.ok(args.includes('--ignore-rules'))
  assert.equal(args[args.indexOf('--web-search') + 1], 'disabled')
  assert.ok(args.includes('--no-read-memories'))
  assert.ok(args.includes('--no-subagents'))
  assert.equal(args[args.indexOf('--sandbox') + 1], 'read-only')
  assert.equal(args[args.indexOf('-C') + 1], runEntry.cwd)
  assert.equal(args.includes('resume'), false)
  assert.match(runEntry.bridgeUrl, /^http:\/\/127\.0\.0\.1:\d+\/mcp$/)
  assert.ok(args.includes(`mcp_servers.deckagent.url="${runEntry.bridgeUrl}"`))
  assert.ok(args.includes('mcp_servers.deckagent.bearer_token_env_var="DECKAGENT_MCP_TOKEN"'))
  assert.equal(args[args.indexOf('--reasoning-summary') + 1], 'detailed')
  assert.equal(args.includes('--model'), false)
  assert.equal(args.includes('--effort'), false)
  assert.equal(runEntry.hasTokenEnv, true)
  assert.match(runEntry.tokenEnv, /^[0-9a-f]{64}$/)
  assert.equal(runEntry.env.USERPROFILE, userProfile)
  assert.equal(runEntry.env.CODEX_HOME, codexHome)
  assert.equal(runEntry.env.PATH, process.env.PATH ?? '')
  assert.ok(runEntry.prompt.includes('DeckAgent'))
  assert.ok(runEntry.prompt.includes('Be concise.'))
  assert.ok(runEntry.prompt.includes('Host manifest data'))
  assert.ok(runEntry.prompt.includes('Earlier conversation of this chat'))
  assert.ok(runEntry.prompt.includes('[tool] hello'))

  assert.deepEqual(calls, [{ name: 'echo', args: { value: 'hi' } }])
  assert.equal(entries.find(entry => entry.command === 'tool-result').toolText, 'echo:hi')
  assert.deepEqual(
    events.events.filter(event => event.kind === 'thinking').map(event => event.text),
    ['Th', 'Think'],
  )
  const textEvents = events.events.filter(event => event.kind === 'text')
  assert.deepEqual(
    textEvents.map(event => event.text),
    ['Hel', 'Hello'],
  )
  assert.equal(textEvents.at(-1).part, 'text-a2')
  assert.equal(textEvents.filter(event => event.text === 'Hello').length, 1)
  assert.deepEqual(events.usages.at(-1), { modelCalls: 1, inputTokens: 12, outputTokens: 7 })

  result.commit()
  const binding = bindings.binding('chat:chat-1')
  assert.equal(binding.lastRequestId, 'request-1')
  assert.equal(binding.nativeSessionId, '019thread-1')
  assert.equal(binding.selection.provider, 'codex')
  assert.equal(binding.selection.model, 'default')
})

test('resumes without -C, emits NEW_RUNTIME_SESSION on context change and falls back to fresh after no-work failure', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-codex-resume-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'runtime')
  const log = join(dir, 'resume.log')
  const script = await createFakeCodex(dir)
  const bindings = memoryBindings()
  const runtime = new CodexAgentRuntime(root, bindings, {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv(),
  })
  const events = sinkCollector()
  const first = await runtime.run(runInput({ requestId: 'request-1' }), events.sink)
  assert.equal(first.status, 'completed')
  first.commit()
  let execs = (await logEntries(log)).filter(entry => entry.command === 'exec')
  assert.equal(execs[0].resume, false)
  assert.ok(execs[0].args.includes('-C'))

  const second = await runtime.run(
    runInput({
      requestId: 'request-2',
      resources: [
        {
          kind: 'conversation',
          messages: [
            { role: 'user', content: 'first' },
            { role: 'assistant', content: 'reply' },
            { role: 'user', content: 'second' },
          ],
        },
      ],
    }),
    events.sink,
  )
  assert.equal(second.status, 'completed')
  second.commit()
  execs = (await logEntries(log)).filter(entry => entry.command === 'exec')
  assert.equal(execs[1].resume, true)
  assert.equal(execs[1].args[1], 'resume')
  assert.equal(execs[1].args.includes('-C'), false)
  assert.equal(execs[1].args[execs[1].args.indexOf('-c') + 1], 'sandbox_mode="read-only"')
  assert.ok(execs[1].args.includes('--json'))
  assert.ok(execs[1].args.includes('--skip-git-repo-check'))
  assert.ok(execs[1].args.includes('--ignore-user-config'))
  assert.ok(execs[1].args.includes('--ignore-rules'))
  assert.equal(execs[1].args[execs[1].args.indexOf('--web-search') + 1], 'disabled')
  assert.ok(execs[1].args.includes('--no-read-memories'))
  assert.ok(execs[1].args.includes('--no-subagents'))
  assert.equal(execs[1].args.at(-1), '019thread-1')
  assert.ok(execs[1].prompt.includes('second'))
  assert.equal(execs[1].prompt.includes('Earlier conversation of this chat'), false)

  const third = await runtime.run(
    runInput({
      requestId: 'request-3',
      instructions: ['Answer briefly.'],
      resources: [
        {
          kind: 'conversation',
          messages: [
            { role: 'user', content: 'first' },
            { role: 'assistant', content: 'reply' },
            { role: 'user', content: 'third' },
          ],
        },
      ],
    }),
    events.sink,
  )
  assert.equal(third.status, 'completed')
  third.commit()
  execs = (await logEntries(log)).filter(entry => entry.command === 'exec')
  assert.equal(execs[2].resume, false)
  assert.equal(execs[2].args.at(-1) === '019thread-1', false)
  assert.ok(execs[2].args.includes('-C'))
  assert.ok(execs[2].prompt.includes('Earlier conversation of this chat'))
  assert.ok(execs[2].prompt.includes('Answer briefly.'))
  assert.equal(events.events.filter(event => event.kind === 'notice' && event.code === 'NEW_RUNTIME_SESSION').length, 1)

  await writeMode(log, { threadId: '019thread-new' })
  const beforeFallback = (await logEntries(log)).filter(entry => entry.command === 'exec').length
  const fourth = await runtime.run(
    runInput({
      requestId: 'request-4',
      instructions: ['Answer briefly.'],
      resources: [
        {
          kind: 'conversation',
          messages: [
            { role: 'user', content: 'first' },
            { role: 'assistant', content: 'reply' },
            { role: 'user', content: '[fail-resume] fourth' },
          ],
        },
      ],
    }),
    events.sink,
  )
  assert.equal(fourth.status, 'completed')
  fourth.commit()
  const afterFallback = (await logEntries(log)).filter(entry => entry.command === 'exec')
  assert.equal(afterFallback.length, beforeFallback + 2)
  assert.equal(afterFallback[beforeFallback].resume, true)
  assert.equal(afterFallback[beforeFallback].args.includes('-C'), false)
  assert.equal(afterFallback[beforeFallback + 1].resume, false)
  assert.ok(afterFallback[beforeFallback + 1].args.includes('-C'))
  assert.ok(afterFallback[beforeFallback + 1].prompt.includes('Earlier conversation of this chat'))
  assert.equal(bindings.binding('chat:chat-1').nativeSessionId, '019thread-new')
  assert.equal(events.events.filter(event => event.kind === 'notice' && event.code === 'NEW_RUNTIME_SESSION').length, 2)
})

test('maps model and reasoning effort flags and starts a new session when effort changes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-codex-flags-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'runtime')
  const log = join(dir, 'flags.log')
  const script = await createFakeCodex(dir)
  const runtime = new CodexAgentRuntime(root, memoryBindings(), {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv(),
  })
  const events = sinkCollector()
  const cases = [
    { id: 'flags-1', model: 'gpt-5.4', effort: 'high' },
    { id: 'flags-2', model: 'gpt-5.4', effort: 'off' },
    { id: 'flags-3', model: 'gpt-5.4', effort: 'minimal' },
    { id: 'flags-4', model: 'default', effort: 'default' },
  ]
  for (const item of cases) {
    const result = await runtime.run(
      runInput({
        requestId: item.id,
        provider: {
          provider: 'codex',
          protocol: 'responses',
          baseUrl: 'https://api.openai.com/v1',
          model: item.model,
          reasoningEffort: item.effort,
        },
      }),
      events.sink,
    )
    assert.equal(result.status, 'completed')
    result.commit()
  }
  const execs = (await logEntries(log)).filter(entry => entry.command === 'exec')
  assert.equal(execs.length, 4)
  assert.equal(execs[0].args[execs[0].args.indexOf('--model') + 1], 'gpt-5.4')
  assert.equal(execs[0].args[execs[0].args.indexOf('--effort') + 1], 'high')
  assert.equal(execs[0].args[execs[0].args.indexOf('--reasoning-summary') + 1], 'detailed')
  assert.equal(execs[1].args.includes('--effort'), false)
  const offIndex = execs[1].args.indexOf('model_reasoning_effort="none"')
  assert.ok(offIndex > 0)
  assert.equal(execs[1].args[offIndex - 1], '-c')
  assert.equal(execs[2].args[execs[2].args.indexOf('--effort') + 1], 'minimal')
  assert.equal(execs[3].args.includes('--model'), false)
  assert.equal(execs[3].args.includes('--effort'), false)
  assert.equal(events.events.filter(event => event.kind === 'notice' && event.code === 'NEW_RUNTIME_SESSION').length, 3)
})

test('maps turn.failed and error events and redacts the bridge token and env key from stderrTail', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-codex-errors-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'runtime')
  const log = join(dir, 'errors.log')
  const script = await createFakeCodex(dir)
  const envKey = 'sk-proj-test-env-secret-123456'
  const runtime = new CodexAgentRuntime(root, memoryBindings(), {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv({ OPENAI_API_KEY: envKey }),
  })

  const limited = await runtime.run(
    runInput({
      owner: { kind: 'chat', id: 'error-429' },
      requestId: 'error-429',
      tools: toolSet([]),
      resources: [{ kind: 'conversation', messages: [{ role: 'user', content: '[rate-limit] hello' }] }],
    }),
    sinkCollector().sink,
  )
  assert.equal(limited.status, 'failed')
  assert.deepEqual(
    { category: limited.error.category, code: limited.error.code, retryable: limited.error.retryable },
    { category: 'provider-rate-limit', code: 'PROVIDER_RATE_LIMIT', retryable: true },
  )
  assert.equal(limited.error.detail.httpStatus, 429)
  assert.equal(limited.error.detail.retryable, true)
  const entries = await logEntries(log)
  const token = entries.find(entry => entry.command === 'exec' && entry.prompt.includes('[rate-limit]')).tokenEnv
  assert.match(token, /^[0-9a-f]{64}$/)
  const tail429 = limited.error.detail.stderrTail
  assert.equal(typeof tail429, 'string')
  assert.equal(tail429.includes(token), false)
  assert.equal(tail429.includes(envKey), false)
  assert.ok(tail429.includes('[REDACTED]'))
  assert.equal(JSON.stringify(limited).includes(token), false)
  assert.equal(JSON.stringify(limited).includes(envKey), false)

  const unauthorized = await runtime.run(
    runInput({
      owner: { kind: 'chat', id: 'error-401' },
      requestId: 'error-401',
      tools: toolSet([]),
      resources: [{ kind: 'conversation', messages: [{ role: 'user', content: '[auth-error] hello' }] }],
    }),
    sinkCollector().sink,
  )
  assert.equal(unauthorized.status, 'failed')
  assert.deepEqual(
    { category: unauthorized.error.category, code: unauthorized.error.code, retryable: unauthorized.error.retryable },
    { category: 'provider-auth', code: 'PROVIDER_AUTH', retryable: false },
  )
  assert.equal(unauthorized.error.detail.httpStatus, 401)
  assert.equal(unauthorized.error.detail.retryable, false)
  assert.equal(unauthorized.error.detail.stderrTail.includes(token), false)
})

test('abort kills the child, deleteOwnerData removes the owner folder and sweep keeps shared and active owners', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-codex-owner-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'runtime')
  const log = join(dir, 'owner.log')
  const script = await createFakeCodex(dir)
  const bindings = memoryBindings()
  const runtime = new CodexAgentRuntime(root, bindings, {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv(),
  })
  const active = await runtime.run(
    runInput({ owner: { kind: 'chat', id: 'active-chat' }, requestId: 'active-1' }),
    sinkCollector().sink,
  )
  assert.equal(active.status, 'completed')
  active.commit()
  const chatsRoot = join(root, 'chats')
  const activeFolder = (await readdir(chatsRoot))[0]
  const shared = join(root, 'shared')
  await writeFile(join(shared, 'keep.txt'), 'keep')
  await mkdir(join(chatsRoot, 'a'.repeat(32)), { recursive: true })
  await mkdir(join(chatsRoot, 'b'.repeat(32)), { recursive: true })
  await mkdir(join(chatsRoot, 'not-a-hash'), { recursive: true })
  await writeFile(join(chatsRoot, 'a'.repeat(32), 'data.txt'), 'orphan')

  const removed = await runtime.sweepOrphanOwnerDirs(['chat:active-chat'])
  assert.equal(removed, 2)
  const remaining = await readdir(chatsRoot)
  assert.equal(remaining.includes(activeFolder), true)
  assert.equal(remaining.includes('a'.repeat(32)), false)
  assert.equal(remaining.includes('b'.repeat(32)), false)
  assert.equal(remaining.includes('not-a-hash'), true)
  assert.equal(await readFile(join(shared, 'keep.txt'), 'utf8'), 'keep')

  await runtime.deleteOwnerData('chat:active-chat')
  assert.equal((await readdir(chatsRoot)).includes(activeFolder), false)
  assert.equal(await readFile(join(shared, 'keep.txt'), 'utf8'), 'keep')
  await runtime.deleteOwnerData('chat:missing')
  assert.equal(await readFile(join(shared, 'keep.txt'), 'utf8'), 'keep')

  const controller = new AbortController()
  const hangLog = join(dir, 'hang.log')
  const hangRuntime = new CodexAgentRuntime(root, bindings, {
    executable: process.execPath,
    launcherArgs: [script, hangLog],
    env: baseEnv(),
    timeoutMs: 1500,
  })
  let approvalListener
  const hangPromise = hangRuntime.run(
    runInput({
      owner: { kind: 'chat', id: 'hang-chat' },
      requestId: 'hang-1',
      signal: controller.signal,
      onApprovalWait: listener => {
        approvalListener = listener
        return () => {}
      },
      tools: toolSet([]),
      resources: [{ kind: 'conversation', messages: [{ role: 'user', content: '[hang] hello' }] }],
    }),
    sinkCollector().sink,
  )
  const hangEntry = await waitFor(async () => {
    const found = (await logEntries(hangLog)).find(entry => entry.command === 'exec')
    return found ?? undefined
  })
  assert.equal(typeof hangEntry.pid, 'number')
  approvalListener(true)
  assert.equal(await remainsPending(hangPromise, 2000), 'pending')
  approvalListener(false)
  controller.abort()
  const stopped = await hangPromise
  assert.equal(stopped.status, 'failed')
  assert.equal(stopped.error.category, 'stopped')
  assert.equal(stopped.error.code, 'STOPPED')
  await waitFor(() => {
    try {
      process.kill(hangEntry.pid, 0)
      return false
    } catch {
      return true
    }
  }, 5000)
})

test('runs a .cmd shim through cmd.exe with escaped arguments', { skip: process.platform !== 'win32' }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-codex-cmd-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const script = await createFakeCodex(dir)
  const log = join(dir, 'cmd.log')
  const shim = join(dir, 'codex.cmd')
  await writeFile(shim, `@"${process.execPath}" "${script}" "${log}" %*\r\n`)
  const runtime = new CodexAgentRuntime(join(dir, 'runtime'), memoryBindings(), {
    executable: shim,
    env: baseEnv({ ComSpec: process.env.ComSpec ?? '' }),
  })
  assert.deepEqual(await runtime.availability(), {
    available: true,
    detail: { executablePath: shim, version: '0.50.0' },
  })
  const model = 'gpt-5.4 "quoted" & test'
  const result = await runtime.run(
    runInput({
      requestId: 'cmd-1',
      provider: {
        provider: 'codex',
        protocol: 'responses',
        baseUrl: 'https://api.openai.com/v1',
        model,
        reasoningEffort: 'high',
      },
      instructions: ['Keep "quotes" & symbols; safe.'],
    }),
    sinkCollector().sink,
  )
  assert.equal(result.status, 'completed')
  const entry = (await logEntries(log)).find(item => item.command === 'exec')
  assert.equal(entry.args[entry.args.indexOf('--model') + 1], model)
  assert.ok(entry.prompt.includes('Keep "quotes" & symbols; safe.'))
})
