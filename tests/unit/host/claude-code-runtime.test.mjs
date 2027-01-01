/**
 * Tests: Wave 3 Gap 1.1 ClaudeCodeAgentRuntime discovery, availability, auth probe, model catalog, strict tool
 * isolation flags, temporary MCP config cleanup, streaming text/thinking/tool events, session binding and resume
 * guard, automatic fresh fallback, step-limit pause, provider error classification with redacted stderr tails,
 * abort cleanup, owner data deletion and orphan sweep.
 * Environment: compiled Host modules with a temporary fake Claude Code CLI script passed through launcherArgs.
 * Loopback HTTP uses the real tool bridge; no real CLI, provider, network or database runs.
 * Fault check: removing strict flags, MCP config cleanup, stream deduplication, resume guard, redaction, step
 * limit pause, abort kill or owner sweep makes the matching assertion fail.
 * Run: node --test tests/unit/host/claude-code-runtime.test.mjs (after pnpm build)
 * Expected values source: Wave 3 Gap 1.1 Claude Code adapter specification.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { access, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import test from 'node:test'
import { classifyClaudeError, parseClaudeEvent } from '../../../apps/host/lib/types/runtimes/claude-code/events.js'
import {
  ClaudeCodeAgentRuntime,
  findClaudeExecutable,
} from '../../../apps/host/lib/types/runtimes/claude-code/index.js'
import { waitFor } from '../../fixtures/host/wait-for.mjs'

const fakeClaudeLines = [
  'import { appendFileSync, existsSync, readFileSync } from "node:fs"',
  'const [logFile, ...args] = process.argv.slice(2)',
  'const mode = existsSync(logFile + ".mode.json") ? JSON.parse(readFileSync(logFile + ".mode.json", "utf8")) : {}',
  'const log = entry => appendFileSync(logFile, JSON.stringify({ pid: process.pid, ...entry }) + "\\n")',
  'const out = value => process.stdout.write(JSON.stringify(value) + "\\n")',
  'const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))',
  'if (args[0] === "--version") { log({ command: "version" }); process.stdout.write((mode.version ?? "2.0.0 (Claude Code)") + "\\n"); process.exit(mode.versionExit ?? 0) }',
  'if (args[0] === "--help") { log({ command: "help" }); process.stdout.write(mode.help ?? "  --include-partial-messages\\n  --thinking-display <mode>\\n"); process.exit(0) }',
  'if (args[0] === "auth" && args[1] === "status") {',
  '  log({ command: "auth-status" })',
  '  if (mode.auth === "json-ok") { process.stdout.write(JSON.stringify({ authenticated: true }) + "\\n"); process.exit(0) }',
  '  if (mode.auth === "json-false") { process.stdout.write(JSON.stringify({ loggedIn: false }) + "\\n"); process.exit(1) }',
  '  if (mode.auth === "text-missing") { process.stdout.write("Claude is not logged in. Please log in.\\n"); process.exit(1) }',
  '  if (mode.auth === "line-json") { process.stdout.write("debug line\\n" + JSON.stringify({ loggedIn: true }) + "\\n"); process.exit(0) }',
  '  process.stdout.write((mode.authText ?? "unexpected output") + "\\n")',
  '  process.exit(mode.authExit ?? 0)',
  '}',
  'if (args[0] !== "-p") process.exit(64)',
  'let raw = ""',
  'for await (const chunk of process.stdin) raw += chunk',
  'let prompt = raw',
  'try { const line = raw.trim().split("\\n").at(-1); const parsed = JSON.parse(line); prompt = parsed.message.content[0].text } catch {}',
  'const mcpIndex = args.indexOf("--mcp-config")',
  'let mcp = null',
  'let mcpPath = null',
  'if (mcpIndex >= 0) { mcpPath = args[mcpIndex + 1]; mcp = existsSync(mcpPath) ? JSON.parse(readFileSync(mcpPath, "utf8")) : null }',
  'const authorization = mcp?.mcpServers?.deckagent?.headers?.Authorization',
  'const token = typeof authorization === "string" ? authorization.replace(/^Bearer\\s+/, "") : null',
  'const resumeIndex = args.indexOf("--resume")',
  'const sessionIndex = args.indexOf("--session-id")',
  'const sessionId = resumeIndex >= 0 ? args[resumeIndex + 1] : args[sessionIndex + 1]',
  'log({ command: "run", args, prompt, cwd: process.cwd(), mcpPath, mcpExisted: mcp !== null, mcpConfig: mcp, token })',
  'if (resumeIndex >= 0 && (mode.failResume ?? false)) { process.stderr.write("No conversation found with session ID " + sessionId + "\\n"); process.exit(1) }',
  'if (prompt.includes("[hang]")) { out({ type: "system", subtype: "init", session_id: sessionId }); await sleep(100000); process.exit(0) }',
  'if (prompt.includes("[401]") || prompt.includes("[429]")) {',
  '  process.stderr.write("Authorization: " + (authorization ?? "none") + "\\n")',
  '  process.stderr.write("bridge token " + (token ?? "none") + "\\n")',
  '  process.stderr.write("provider key " + (process.env.ANTHROPIC_API_KEY ?? "none") + "\\n")',
  '  const status = prompt.includes("[401]") ? "401 Unauthorized" : "429 Too Many Requests: rate limit exceeded"',
  '  out({ type: "result", subtype: "error_during_execution", is_error: true, session_id: sessionId, num_turns: 1, result: "API Error: " + status, usage: { input_tokens: 3, output_tokens: 1 } })',
  '  process.exit(1)',
  '}',
  'out({ type: "system", subtype: "init", session_id: sessionId, tools: [] })',
  'if (args.includes("--include-partial-messages")) {',
  '  out({ type: "stream_event", session_id: sessionId, event: { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "Th" } } })',
  '  out({ type: "stream_event", session_id: sessionId, event: { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "ink" } } })',
  '  out({ type: "stream_event", session_id: sessionId, event: { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "Hel" } } })',
  '  out({ type: "stream_event", session_id: sessionId, event: { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "lo" } } })',
  '}',
  'out({ type: "assistant", session_id: sessionId, message: { id: "msg_1", role: "assistant", content: [{ type: "thinking", thinking: "Think" }, { type: "text", text: "Hello" }], usage: { input_tokens: 5, output_tokens: 2 } } })',
  'if (prompt.includes("[tool]")) {',
  '  out({ type: "assistant", session_id: sessionId, message: { id: "msg_2", role: "assistant", content: [{ type: "tool_use", id: "toolu_1", name: "mcp__deckagent__echo", input: { value: "hi" } }], usage: { input_tokens: 4, output_tokens: 2 } } })',
  '  let toolText = ""',
  '  if (mcp?.mcpServers?.deckagent?.url) {',
  '    try {',
  '      const response = await fetch(mcp.mcpServers.deckagent.url, { method: "POST", headers: { ...mcp.mcpServers.deckagent.headers, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "echo", arguments: { value: "hi" } } }) })',
  '      const body = await response.json()',
  '      toolText = body?.result?.content?.[0]?.text ?? ""',
  '    } catch (error) { toolText = "ERROR " + String(error) }',
  '  }',
  '  log({ command: "tool-result", toolText })',
  '  out({ type: "assistant", session_id: sessionId, message: { id: "msg_3", role: "assistant", content: [{ type: "text", text: "Final" }], usage: { input_tokens: 6, output_tokens: 3 } } })',
  '}',
  'if (prompt.includes("[pause]")) {',
  '  out({ type: "assistant", session_id: sessionId, message: { id: "msg_pause", role: "assistant", content: [{ type: "tool_use", id: "toolu_p", name: "mcp__deckagent__echo", input: {} }], usage: { input_tokens: 2, output_tokens: 1 } } })',
  '  await sleep(10000)',
  '  process.exit(0)',
  '}',
  'out({ type: "result", subtype: "success", is_error: false, session_id: sessionId, num_turns: prompt.includes("[tool]") ? 2 : 1, result: "done", usage: { input_tokens: prompt.includes("[tool]") ? 15 : 5, output_tokens: prompt.includes("[tool]") ? 7 : 2 } })',
  'process.exit(0)',
]

async function createFakeClaude(dir) {
  const script = join(dir, 'fake-claude.mjs')
  await writeFile(script, fakeClaudeLines.join('\n'))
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
      provider: 'claude-code',
      protocol: 'anthropic-messages',
      baseUrl: 'https://api.anthropic.com',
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

test('parseClaudeEvent reads stream, assistant and result events and classifyClaudeError maps provider failures', () => {
  assert.deepEqual(
    parseClaudeEvent({
      type: 'stream_event',
      session_id: 'sess-1',
      event: { type: 'content_block_delta', index: 2, delta: { type: 'text_delta', text: 'hi' } },
    }),
    { type: 'text_delta', sessionId: 'sess-1', blockIndex: 2, text: 'hi' },
  )
  assert.deepEqual(
    parseClaudeEvent({
      type: 'stream_event',
      session_id: 'sess-1',
      event: { type: 'content_block_delta', index: 1, delta: { type: 'thinking_delta', thinking: 'plan' } },
    }),
    { type: 'thinking_delta', sessionId: 'sess-1', blockIndex: 1, text: 'plan' },
  )
  assert.deepEqual(
    parseClaudeEvent({
      type: 'assistant',
      session_id: 'sess-1',
      message: {
        id: 'msg_1',
        content: [
          { type: 'text', text: 'answer' },
          { type: 'thinking', thinking: 'why' },
          { type: 'tool_use', id: 't1', name: 'echo', input: {} },
        ],
        usage: { input_tokens: 4, output_tokens: 2 },
      },
    }),
    {
      type: 'assistant',
      sessionId: 'sess-1',
      messageId: 'msg_1',
      blocks: [
        { type: 'text', text: 'answer' },
        { type: 'thinking', text: 'why' },
        { type: 'tool_use', name: 'echo' },
      ],
      inputTokens: 4,
      outputTokens: 2,
    },
  )
  assert.deepEqual(
    parseClaudeEvent({
      type: 'result',
      session_id: 'sess-1',
      is_error: true,
      num_turns: 2,
      usage: { input_tokens: 9, output_tokens: 3 },
      result: 'API Error: 401 Unauthorized',
    }),
    {
      type: 'result',
      sessionId: 'sess-1',
      isError: true,
      numTurns: 2,
      inputTokens: 9,
      outputTokens: 3,
      errorText: 'API Error: 401 Unauthorized',
    },
  )
  assert.deepEqual(parseClaudeEvent({ type: 'system', session_id: 'sess-1' }), {
    type: 'other',
    sessionId: 'sess-1',
  })
  assert.equal(parseClaudeEvent({ no: 'type' }), undefined)
  assert.equal(parseClaudeEvent('text'), undefined)

  assert.deepEqual(classifyClaudeError('API Error: 401 Unauthorized'), {
    category: 'provider-auth',
    code: 'PROVIDER_AUTH',
    retryable: false,
    detail: { httpStatus: 401, retryable: false },
  })
  assert.deepEqual(classifyClaudeError('429 Too Many Requests: rate limit exceeded'), {
    category: 'provider-rate-limit',
    code: 'PROVIDER_RATE_LIMIT',
    retryable: true,
    detail: { httpStatus: 429, retryable: true },
  })
  assert.deepEqual(classifyClaudeError('insufficient_quota credit balance too low'), {
    category: 'provider-quota',
    code: 'PROVIDER_QUOTA',
    retryable: false,
    detail: { retryable: false },
  })
  assert.deepEqual(classifyClaudeError('prompt is too long for the model context window'), {
    category: 'context-limit',
    code: 'CONTEXT_LIMIT',
    retryable: false,
    detail: { retryable: false },
  })
  assert.deepEqual(classifyClaudeError('connect ECONNRESET network failure'), {
    category: 'provider-network',
    code: 'PROVIDER_NETWORK',
    retryable: true,
    detail: { retryable: true },
  })
  assert.deepEqual(classifyClaudeError('unexpected failure'), {
    category: 'provider-other',
    code: 'RUNTIME_FAILED',
    retryable: false,
    detail: { retryable: false },
  })
})

test('availability caches the version, rescan reprobes it and authProbe reports subscription status', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-claude-probe-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'runtime')
  const log = join(dir, 'probe.log')
  const script = await createFakeClaude(dir)
  const runtime = new ClaudeCodeAgentRuntime(root, memoryBindings(), {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv(),
  })

  assert.deepEqual(await runtime.availability(), {
    available: true,
    detail: { executablePath: process.execPath, version: '2.0.0 (Claude Code)' },
  })
  assert.deepEqual(await runtime.availability(), {
    available: true,
    detail: { executablePath: process.execPath, version: '2.0.0 (Claude Code)' },
  })
  assert.equal((await logEntries(log)).filter(entry => entry.command === 'version').length, 1)
  assert.equal((await runtime.rescan()).available, true)
  assert.equal((await logEntries(log)).filter(entry => entry.command === 'version').length, 2)

  await writeMode(log, { auth: 'json-ok' })
  assert.deepEqual(await runtime.authProbe(), { status: 'ok' })
  const authProbesAfterFirst = (await logEntries(log)).filter(entry => entry.command === 'auth-status').length
  await writeMode(log, { auth: 'json-false' })
  assert.deepEqual(await runtime.authProbe(), { status: 'ok' })
  assert.deepEqual(await runtime.authProbe(), { status: 'ok' })
  assert.equal(
    (await logEntries(log)).filter(entry => entry.command === 'auth-status').length,
    authProbesAfterFirst,
    'Repeated authProbe calls reuse the cached result until rescan',
  )
  await runtime.rescan()
  assert.deepEqual(await runtime.authProbe(), {
    status: 'missing',
    hint: 'Run `claude auth login` in a terminal, then click Rescan.',
  })
  await writeMode(log, { auth: 'line-json' })
  await runtime.rescan()
  assert.deepEqual(await runtime.authProbe(), { status: 'ok' })
  await writeMode(log, { auth: 'text-missing' })
  await runtime.rescan()
  assert.deepEqual(await runtime.authProbe(), {
    status: 'missing',
    hint: 'Run `claude auth login` in a terminal, then click Rescan.',
  })
  await writeMode(log, { authText: 'unexpected', authExit: 0 })
  await runtime.rescan()
  assert.deepEqual(await runtime.authProbe(), { status: 'unknown' })

  const envKeyRuntime = new ClaudeCodeAgentRuntime(root, memoryBindings(), {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv({ ANTHROPIC_API_KEY: 'sk-ant-test-key' }),
  })
  const before = (await logEntries(log)).filter(entry => entry.command === 'auth-status').length
  assert.deepEqual(await envKeyRuntime.authProbe(), { status: 'ok' })
  assert.equal((await logEntries(log)).filter(entry => entry.command === 'auth-status').length, before)
  const tokenRuntime = new ClaudeCodeAgentRuntime(root, memoryBindings(), {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv({ ANTHROPIC_AUTH_TOKEN: 'token-value' }),
  })
  assert.deepEqual(await tokenRuntime.authProbe(), { status: 'ok' })

  await writeMode(log, { versionExit: 1 })
  const failing = new ClaudeCodeAgentRuntime(root, memoryBindings(), {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv(),
  })
  const unavailable = await failing.availability()
  assert.equal(unavailable.available, false)
  assert.equal(unavailable.code, 'RUNTIME_UNAVAILABLE')
  assert.ok(unavailable.detail.searchedLocations.length > 0)
  assert.equal(unavailable.detail.fixHint, 'Install Claude Code CLI and sign in with `claude auth login`, then rescan.')
  assert.equal(typeof (await failing.listModels()).length, 'number')
  assert.equal(
    (await failing.listModels()).some(model => model.id === 'claude-sonnet-4-5'),
    true,
  )
  assert.deepEqual((await failing.listModels())[0].capabilities, {
    contextWindow: 200_000,
    maxOutputTokens: 64_000,
    supportsVision: true,
    supportsReasoning: true,
    reasoningOptions: ['default', 'low', 'medium', 'high', 'xhigh'],
  })

  const missingRuntime = new ClaudeCodeAgentRuntime(join(dir, 'missing-root'), memoryBindings(), {
    env: { PATH: '', USERPROFILE: join(dir, 'empty-home') },
  })
  const missing = await missingRuntime.availability()
  assert.equal(missing.available, false)
  assert.equal(missing.code, 'RUNTIME_UNAVAILABLE')
  assert.ok(missing.detail.searchedLocations.some(location => location.includes('empty-home')))
  assert.deepEqual(await missingRuntime.authProbe(), { status: 'unknown' })
})

test('findClaudeExecutable checks configured path, environment, local bin and PATH in order', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-claude-find-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const configured = join(dir, 'configured', 'claude.exe')
  const envPath = join(dir, 'env', 'claude.exe')
  const home = join(dir, 'home')
  const localBin = join(home, '.local', 'bin', 'claude.exe')
  const pathDir = join(dir, 'path')
  const pathCandidate = join(pathDir, process.platform === 'win32' ? 'claude.cmd' : 'claude')
  for (const file of [configured, envPath, localBin, pathCandidate]) {
    await mkdir(join(file, '..'), { recursive: true })
    await writeFile(file, 'fake')
  }
  const env = {
    PATH: pathDir,
    USERPROFILE: home,
    DECKAGENT_CLAUDE: envPath,
  }
  assert.equal(await findClaudeExecutable(configured, env), configured)
  assert.equal(await findClaudeExecutable(undefined, env), envPath)
  assert.equal(await findClaudeExecutable(undefined, { PATH: pathDir, USERPROFILE: home }), localBin)
  assert.equal(
    await findClaudeExecutable(undefined, { PATH: pathDir, USERPROFILE: join(dir, 'other-home') }),
    pathCandidate,
  )
  assert.equal(await findClaudeExecutable(undefined, { PATH: '', USERPROFILE: join(dir, 'other-home') }), undefined)
  assert.equal(
    await findClaudeExecutable(undefined, {
      PATH: [join(dir, 'empty'), pathDir].join(delimiter),
      USERPROFILE: join(dir, 'other-home'),
    }),
    pathCandidate,
  )
})

test('fresh run enforces strict isolation, streams events, calls Host tools and deletes the temporary MCP config', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-claude-run-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'runtime')
  const log = join(dir, 'run.log')
  const script = await createFakeClaude(dir)
  const bindings = memoryBindings()
  const runtime = new ClaudeCodeAgentRuntime(root, bindings, {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv(),
  })
  const calls = []
  const events = sinkCollector()
  const result = await runtime.run(
    runInput({
      requestId: 'request-1',
      instructions: ['Be concise.'],
      tools: toolSet(calls),
      resources: [{ kind: 'conversation', messages: [{ role: 'user', content: '[tool] hello' }] }],
    }),
    events.sink,
  )

  assert.equal(result.status, 'completed')
  assert.deepEqual(result.usage, { modelCalls: 2, inputTokens: 15, outputTokens: 7 })
  assert.equal(typeof result.commit, 'function')
  const entries = await logEntries(log)
  const runEntry = entries.find(entry => entry.command === 'run')
  const args = runEntry.args
  assert.equal(runEntry.cwd, join(root, 'chats', sha256('chat:chat-1'), 'work'))
  assert.equal(args[0], '-p')
  assert.equal(args[args.indexOf('--input-format') + 1], 'stream-json')
  assert.equal(args[args.indexOf('--output-format') + 1], 'stream-json')
  assert.ok(args.includes('--verbose'))
  assert.equal(args[args.indexOf('--tools') + 1], '')
  assert.ok(args.includes('--strict-mcp-config'))
  assert.ok(args.includes('--safe-mode'))
  assert.ok(args.includes('--no-chrome'))
  assert.equal(args[args.indexOf('--permission-mode') + 1], 'bypassPermissions')
  assert.equal(args.includes('--add-dir'), false)
  assert.ok(args.includes('--include-partial-messages'))
  assert.equal(args[args.indexOf('--thinking-display') + 1], 'summarized')
  const systemPrompt = args[args.indexOf('--system-prompt') + 1]
  assert.ok(systemPrompt.includes('DeckAgent'))
  assert.ok(systemPrompt.includes('Be concise.'))
  assert.equal(args.includes('--model'), false)
  assert.equal(args.includes('--effort'), false)
  assert.ok(args.includes('--session-id'))
  assert.equal(args.includes('--resume'), false)

  const workDir = runEntry.cwd
  const mcpPath = join(workDir, 'mcp-request-1.json')
  assert.equal(runEntry.mcpPath, mcpPath)
  assert.equal(runEntry.mcpExisted, true)
  assert.deepEqual(Object.keys(runEntry.mcpConfig.mcpServers), ['deckagent'])
  assert.equal(runEntry.mcpConfig.mcpServers.deckagent.type, 'http')
  assert.match(runEntry.mcpConfig.mcpServers.deckagent.url, /^http:\/\/127\.0\.0\.1:\d+\/mcp$/)
  assert.match(runEntry.mcpConfig.mcpServers.deckagent.headers.Authorization, /^Bearer [0-9a-f]{64}$/)
  await assert.rejects(() => access(mcpPath))
  assert.equal(runEntry.prompt.includes('Current Host source manifest (data, not permissions):'), true)
  assert.equal(runEntry.prompt.includes('Host manifest data'), true)
  assert.equal(runEntry.prompt.includes('[tool] hello'), true)
  assert.deepEqual(calls, [{ name: 'echo', args: { value: 'hi' } }])
  assert.equal(entries.find(entry => entry.command === 'tool-result').toolText, 'echo:hi')

  assert.deepEqual(
    events.events.filter(event => event.kind === 'thinking').map(event => event.text),
    ['Th', 'Think'],
  )
  const textEvents = events.events.filter(event => event.kind === 'text')
  assert.deepEqual(
    textEvents.map(event => event.text),
    ['Hel', 'Hello', 'Final'],
  )
  assert.equal(new Set(textEvents.map(event => event.part)).size, 2)
  assert.deepEqual(events.usages.at(-1), { modelCalls: 2, inputTokens: 15, outputTokens: 7 })

  result.commit()
  const binding = bindings.binding('chat:chat-1')
  assert.equal(binding.lastRequestId, 'request-1')
  assert.equal(binding.nativeSessionId, args[args.indexOf('--session-id') + 1])
  assert.equal(binding.selection.provider, 'claude-code')
  assert.equal(binding.selection.model, 'default')
})

test('resumes a bound session, emits NEW_RUNTIME_SESSION on context change and falls back to fresh after no-work failure', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-claude-resume-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'runtime')
  const log = join(dir, 'resume.log')
  const script = await createFakeClaude(dir)
  const bindings = memoryBindings()
  const runtime = new ClaudeCodeAgentRuntime(root, bindings, {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv(),
  })
  const events = sinkCollector()
  const first = await runtime.run(runInput({ requestId: 'request-1' }), events.sink)
  assert.equal(first.status, 'completed')
  first.commit()
  const firstSession = (await logEntries(log)).find(entry => entry.command === 'run')
  const firstArgs = firstSession.args
  const sessionId = firstArgs[firstArgs.indexOf('--session-id') + 1]
  assert.match(sessionId, /^[0-9a-f-]{36}$/)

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
  let runs = (await logEntries(log)).filter(entry => entry.command === 'run')
  assert.equal(runs[1].args[runs[1].args.indexOf('--resume') + 1], sessionId)
  assert.equal(runs[1].args.includes('--session-id'), false)
  assert.equal(runs[1].prompt, 'second')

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
  runs = (await logEntries(log)).filter(entry => entry.command === 'run')
  assert.equal(runs[2].args.includes('--resume'), false)
  assert.ok(runs[2].args.includes('--session-id'))
  assert.ok(runs[2].args[runs[2].args.indexOf('--system-prompt') + 1].includes('Answer briefly.'))
  assert.ok(runs[2].prompt.includes('Earlier conversation of this chat'))
  assert.ok(runs[2].prompt.includes('third'))
  assert.equal(events.events.filter(event => event.kind === 'notice' && event.code === 'NEW_RUNTIME_SESSION').length, 1)

  await writeMode(log, { failResume: true })
  const beforeFallback = (await logEntries(log)).filter(entry => entry.command === 'run').length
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
            { role: 'user', content: 'fourth' },
          ],
        },
      ],
    }),
    events.sink,
  )
  assert.equal(fourth.status, 'completed')
  fourth.commit()
  const afterFallback = (await logEntries(log)).filter(entry => entry.command === 'run')
  assert.equal(afterFallback.length, beforeFallback + 2)
  assert.ok(afterFallback[beforeFallback].args.includes('--resume'))
  assert.equal(afterFallback[beforeFallback + 1].args.includes('--resume'), false)
  assert.ok(afterFallback[beforeFallback + 1].args.includes('--session-id'))
  assert.ok(afterFallback[beforeFallback + 1].prompt.includes('Earlier conversation of this chat'))
  const newSessionId = afterFallback[beforeFallback + 1].args.at(-1)
  assert.equal(bindings.binding('chat:chat-1').nativeSessionId, newSessionId)
  assert.equal(events.events.filter(event => event.kind === 'notice' && event.code === 'NEW_RUNTIME_SESSION').length, 2)
})

test('probes --help once per executable and maps model and reasoning effort flags', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-claude-flags-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'runtime')
  const log = join(dir, 'flags.log')
  const script = await createFakeClaude(dir)
  const runtime = new ClaudeCodeAgentRuntime(root, memoryBindings(), {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv(),
  })
  const events = sinkCollector()
  const first = await runtime.run(
    runInput({
      requestId: 'flags-1',
      provider: {
        provider: 'claude-code',
        protocol: 'anthropic-messages',
        baseUrl: 'https://api.anthropic.com',
        model: 'claude-sonnet-4-5',
        reasoningEffort: 'minimal',
      },
    }),
    events.sink,
  )
  assert.equal(first.status, 'completed')
  first.commit()
  let runs = (await logEntries(log)).filter(entry => entry.command === 'run')
  assert.equal(runs[0].args[runs[0].args.indexOf('--model') + 1], 'claude-sonnet-4-5')
  assert.equal(runs[0].args[runs[0].args.indexOf('--effort') + 1], 'low')
  assert.equal((await logEntries(log)).filter(entry => entry.command === 'help').length, 1)

  const second = await runtime.run(
    runInput({
      requestId: 'flags-2',
      provider: {
        provider: 'claude-code',
        protocol: 'anthropic-messages',
        baseUrl: 'https://api.anthropic.com',
        model: 'claude-sonnet-4-5',
        reasoningEffort: 'off',
      },
    }),
    events.sink,
  )
  assert.equal(second.status, 'completed')
  second.commit()
  runs = (await logEntries(log)).filter(entry => entry.command === 'run')
  assert.equal(runs[1].args.includes('--effort'), false)
  assert.equal((await logEntries(log)).filter(entry => entry.command === 'help').length, 1)
  assert.ok(events.events.some(event => event.kind === 'notice' && event.code === 'NEW_RUNTIME_SESSION'))

  await runtime.rescan()
  const third = await runtime.run(
    runInput({
      requestId: 'flags-3',
      provider: {
        provider: 'claude-code',
        protocol: 'anthropic-messages',
        baseUrl: 'https://api.anthropic.com',
        model: 'default',
        reasoningEffort: 'xhigh',
      },
    }),
    events.sink,
  )
  assert.equal(third.status, 'completed')
  third.commit()
  runs = (await logEntries(log)).filter(entry => entry.command === 'run')
  assert.equal(runs[2].args.includes('--model'), false)
  assert.equal(runs[2].args[runs[2].args.indexOf('--effort') + 1], 'xhigh')
  assert.equal((await logEntries(log)).filter(entry => entry.command === 'help').length, 2)

  const noFlagsLog = join(dir, 'no-flags.log')
  await writeMode(noFlagsLog, { help: 'Options: --verbose only\n' })
  const noFlagsRuntime = new ClaudeCodeAgentRuntime(root, memoryBindings(), {
    executable: process.execPath,
    launcherArgs: [script, noFlagsLog],
    env: baseEnv(),
  })
  const noFlagsEvents = sinkCollector()
  const noFlags = await noFlagsRuntime.run(runInput({ requestId: 'no-flags' }), noFlagsEvents.sink)
  assert.equal(noFlags.status, 'completed')
  const noFlagsArgs = (await logEntries(noFlagsLog)).find(entry => entry.command === 'run').args
  assert.equal(noFlagsArgs.includes('--include-partial-messages'), false)
  assert.equal(noFlagsArgs.includes('--thinking-display'), false)
  assert.deepEqual(
    noFlagsEvents.events.filter(event => event.kind === 'thinking'),
    [{ kind: 'thinking', part: 'thinking-assistant-msg_1-0', text: 'Think' }],
  )
  assert.deepEqual(
    noFlagsEvents.events.filter(event => event.kind === 'text'),
    [{ kind: 'text', part: 'text-assistant-msg_1-1', text: 'Hello' }],
  )
})

test('maps 401 and 429 results and redacts the bridge token and env key from stderrTail', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-claude-errors-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'runtime')
  const log = join(dir, 'errors.log')
  const script = await createFakeClaude(dir)
  const envKey = 'sk-ant-test-env-secret-123456'
  const runtime = new ClaudeCodeAgentRuntime(root, memoryBindings(), {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv({ ANTHROPIC_API_KEY: envKey }),
  })

  const unauthorized = await runtime.run(
    runInput({
      owner: { kind: 'chat', id: 'error-401' },
      requestId: 'error-401',
      tools: toolSet([]),
      resources: [{ kind: 'conversation', messages: [{ role: 'user', content: '[401] hello' }] }],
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
  const token = (await logEntries(log)).find(entry => entry.command === 'run').token
  assert.match(token, /^[0-9a-f]{64}$/)
  const tail401 = unauthorized.error.detail.stderrTail
  assert.equal(typeof tail401, 'string')
  assert.equal(tail401.includes(token), false)
  assert.equal(tail401.includes(envKey), false)
  assert.ok(tail401.includes('[REDACTED]'))
  assert.equal(JSON.stringify(unauthorized).includes(token), false)
  assert.equal(JSON.stringify(unauthorized).includes(envKey), false)

  const limited = await runtime.run(
    runInput({
      owner: { kind: 'chat', id: 'error-429' },
      requestId: 'error-429',
      tools: toolSet([]),
      resources: [{ kind: 'conversation', messages: [{ role: 'user', content: '[429] hello' }] }],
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
  assert.equal(limited.error.detail.stderrTail.includes(token), false)
})

test('pauses on the step limit, keeps the session binding and aborts the child cleanly on signal', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-claude-abort-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'runtime')
  const log = join(dir, 'abort.log')
  const script = await createFakeClaude(dir)
  const bindings = memoryBindings()
  const runtime = new ClaudeCodeAgentRuntime(root, bindings, {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv(),
  })

  const paused = await runtime.run(
    runInput({
      owner: { kind: 'chat', id: 'pause-owner' },
      requestId: 'pause-1',
      stepLimit: 1,
      resources: [{ kind: 'conversation', messages: [{ role: 'user', content: '[pause] hello' }] }],
    }),
    sinkCollector().sink,
  )
  assert.equal(paused.status, 'paused')
  assert.equal(paused.reason, 'step-limit')
  assert.equal(typeof paused.commit, 'function')
  paused.commit()
  const pausedEntry = (await logEntries(log)).find(entry => entry.command === 'run')
  const pausedSession = pausedEntry.args[pausedEntry.args.indexOf('--session-id') + 1]
  assert.equal(bindings.binding('chat:pause-owner').nativeSessionId, pausedSession)
  assert.ok(paused.usage.modelCalls >= 1)

  const controller = new AbortController()
  const hangLog = join(dir, 'hang.log')
  const hangRuntime = new ClaudeCodeAgentRuntime(root, bindings, {
    executable: process.execPath,
    launcherArgs: [script, hangLog],
    env: baseEnv(),
    timeoutMs: 1500,
  })
  let unsubscribed = false
  let approvalListener
  const hangPromise = hangRuntime.run(
    runInput({
      owner: { kind: 'chat', id: 'hang-owner' },
      requestId: 'hang-1',
      signal: controller.signal,
      onApprovalWait: listener => {
        approvalListener = listener
        return () => {
          unsubscribed = true
        }
      },
      tools: toolSet([]),
      resources: [{ kind: 'conversation', messages: [{ role: 'user', content: '[hang] hello' }] }],
    }),
    sinkCollector().sink,
  )
  const hangEntry = await waitFor(async () => {
    const found = (await logEntries(hangLog)).find(entry => entry.command === 'run')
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
  assert.equal(unsubscribed, true)
  await waitFor(() => {
    try {
      process.kill(hangEntry.pid, 0)
      return false
    } catch {
      return true
    }
  }, 5000)
  assert.equal(hangEntry.mcpExisted, true)
  await assert.rejects(() => stat(hangEntry.mcpPath))
})

test('deleteOwnerData and sweepOrphanOwnerDirs keep the shared folder and active owners', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-claude-owner-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'runtime')
  const log = join(dir, 'owner.log')
  const script = await createFakeClaude(dir)
  const runtime = new ClaudeCodeAgentRuntime(root, memoryBindings(), {
    executable: process.execPath,
    launcherArgs: [script, log],
    env: baseEnv(),
  })
  const result = await runtime.run(runInput({ owner: { kind: 'chat', id: 'active-chat' } }), sinkCollector().sink)
  assert.equal(result.status, 'completed')
  const chatsRoot = join(root, 'chats')
  const activeFolders = await readdir(chatsRoot)
  assert.equal(activeFolders.length, 1)
  const activeFolder = activeFolders[0]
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
})

test('runs a .cmd shim through cmd.exe with escaped arguments', { skip: process.platform !== 'win32' }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-claude-cmd-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const script = await createFakeClaude(dir)
  const log = join(dir, 'cmd.log')
  const shim = join(dir, 'claude.cmd')
  await writeFile(shim, `@"${process.execPath}" "${script}" "${log}" %*\r\n`)
  const runtime = new ClaudeCodeAgentRuntime(join(dir, 'runtime'), memoryBindings(), {
    executable: shim,
    env: baseEnv({ ComSpec: process.env.ComSpec ?? '' }),
  })
  assert.deepEqual(await runtime.availability(), {
    available: true,
    detail: { executablePath: shim, version: '2.0.0 (Claude Code)' },
  })
  const result = await runtime.run(
    runInput({
      requestId: 'cmd-1',
      instructions: ['Keep "quotes" & symbols; safe.'],
    }),
    sinkCollector().sink,
  )
  assert.equal(result.status, 'completed')
  const entry = (await logEntries(log)).find(item => item.command === 'run')
  assert.ok(entry.args[entry.args.indexOf('--system-prompt') + 1].includes('Keep "quotes" & symbols; safe.'))
})
