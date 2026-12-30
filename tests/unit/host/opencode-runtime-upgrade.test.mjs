/**
 * Tests: Wave 1 Task 04 runtime registry seam, per-model provider limits and reasoning options, secret redaction,
 * reasoning event handling, step-limit pause classification, provider error classification details, debug config
 * audit caching, rescan, and redacted stderr tails on process failure.
 * Environment: Node test runner against compiled host modules. Provider configuration, redaction, event parsing,
 * stream tracking and error classification run directly. Runtime tests use a temporary fake OpenCode CLI script
 * passed as launcherArgs; no real CLI, provider, network or database runs.
 * Fault check: removing reasoning/limit mapping, thinking deduplication, pause classification, error detail,
 * audit cache, rescan or stderr redaction makes the matching assertion fail.
 * Run: node --test tests/unit/host/opencode-runtime-upgrade.test.mjs (after pnpm build)
 * Expected values: Wave 1 Task 04 contract from the implementation request.
 */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { ProviderService } from '../../../apps/host/lib/types/modules/providers/providers.service.js'
import { createRuntimeRegistry } from '../../../apps/host/lib/types/runs/ports.js'
import {
  encodeConfiguration,
  runtimeConfiguration,
  safeConfiguration,
} from '../../../apps/host/lib/types/runtimes/opencode/config.js'
import { classifyProviderError, parseEvent } from '../../../apps/host/lib/types/runtimes/opencode/events.js'
import { OpenCodeAgentRuntime } from '../../../apps/host/lib/types/runtimes/opencode/index.js'
import { runProcess } from '../../../apps/host/lib/types/runtimes/opencode/process.js'
import { providerConfiguration } from '../../../apps/host/lib/types/runtimes/opencode/provider.js'
import { boundStderrTail, redactSecrets } from '../../../apps/host/lib/types/runtimes/opencode/redact.js'
import { createStreamTracker } from '../../../apps/host/lib/types/runtimes/opencode/stream-tracker.js'

const providerBase = {
  provider: 'anthropic',
  protocol: 'anthropic-messages',
  baseUrl: 'https://api.anthropic.com/v1',
  model: 'claude-sonnet-4-5',
}

test('providerConfiguration uses resolved limits, reasoning effort, temperature and modalities', () => {
  const key = 'sk-ant-test-provider-key-123456789012'
  const config = providerConfiguration({
    ...providerBase,
    auth: { kind: 'api-key', key },
    reasoningEffort: 'high',
    capabilities: {
      contextWindow: 200_000,
      maxOutputTokens: 64_000,
      supportsVision: true,
      supportsReasoning: true,
    },
  })
  const selected = config.deckagent.models.selected
  assert.deepEqual(selected.limit, { context: 200_000, output: 64_000 })
  assert.equal(selected.reasoning, true)
  assert.equal(selected.temperature, false)
  assert.deepEqual(selected.modalities, { input: ['text', 'image'], output: ['text'] })
  assert.deepEqual(selected.options, { thinking: { type: 'enabled', budgetTokens: 24_576 } })
  assert.equal(JSON.stringify(config).includes(key), false)
  assert.equal(config.deckagent.models.selected.id, 'claude-sonnet-4-5')

  const fallback = providerConfiguration({
    provider: 'local',
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:9/v1',
    model: 'unknown-model',
    key: 'sk-test-provider-key-123456789012',
  })
  assert.deepEqual(fallback.deckagent.models.selected.limit, { context: 128_000, output: 16_384 })
  assert.equal(fallback.deckagent.models.selected.reasoning, false)
  assert.equal(fallback.deckagent.models.selected.temperature, true)
  assert.deepEqual(fallback.deckagent.models.selected.options, {})

  const base = {
    ...providerBase,
    key,
    capabilities: {
      contextWindow: 200_000,
      maxOutputTokens: 16_384,
      supportsVision: false,
      supportsReasoning: true,
    },
  }
  const responses = providerConfiguration({ ...base, protocol: 'responses', reasoningEffort: 'low' })
  assert.deepEqual(responses.deckagent.models.selected.options, { store: false, reasoningEffort: 'low' })
  const chat = providerConfiguration({ ...base, protocol: 'chat-completions', reasoningEffort: 'xhigh' })
  assert.deepEqual(chat.deckagent.models.selected.options, { reasoningEffort: 'xhigh' })
  const gemini = providerConfiguration({ ...base, protocol: 'gemini', reasoningEffort: 'minimal' })
  assert.deepEqual(gemini.deckagent.models.selected.options, { thinkingConfig: { thinkingBudget: 1_024 } })
  assert.deepEqual(gemini.deckagent.models.selected.modalities, { input: ['text'], output: ['text'] })
  const off = providerConfiguration({ ...base, reasoningEffort: 'off' })
  assert.equal(off.deckagent.models.selected.reasoning, false)
  assert.equal(off.deckagent.models.selected.temperature, true)
  assert.deepEqual(off.deckagent.models.selected.options, {})

  const fullConfig = runtimeConfiguration({
    ...providerBase,
    key,
    reasoningEffort: 'high',
    capabilities: { contextWindow: 200_000, maxOutputTokens: 64_000, supportsVision: true, supportsReasoning: true },
  })
  assert.deepEqual(fullConfig.compaction, { auto: true, prune: false, tail_turns: 2 })
  assert.deepEqual(fullConfig.provider.deckagent.models.selected.limit, { context: 200_000, output: 64_000 })
  const resolved = JSON.parse(encodeConfiguration(fullConfig).replaceAll('{env:DECKAGENT_PROVIDER_KEY}', key))
  assert.equal(safeConfiguration(resolved, fullConfig), true)
  assert.equal(safeConfiguration({ ...resolved, plugin: ['extra'] }, fullConfig), false)
})

test('ProviderService resolve exposes api-key auth alongside the key', async () => {
  let version = 0
  const rows = new Map()
  const store = {
    rows: () => [...rows.values()],
    version: () => version,
    put: row => {
      rows.set(row.id, row)
      version += 1
      return version
    },
    upgrade: row => rows.set(row.id, row),
  }
  const credentials = {
    persistent: true,
    async save() {
      return 'cred-1'
    },
    async read() {
      return 'sk-saved-key-123456'
    },
    async remove() {},
  }
  const service = new ProviderService(store, credentials, { check: async () => {} })
  await service.load()
  await service.save(
    'custom-local',
    {
      displayName: 'Custom Local',
      protocol: 'chat-completions',
      baseUrl: 'http://127.0.0.1:9/v1',
      models: ['model-a'],
      key: 'sk-saved-key-123456',
      new: true,
    },
    0,
  )
  const resolved = service.resolve({ provider: 'custom-local', model: 'model-a' })
  assert.equal(resolved.key, 'sk-saved-key-123456')
  assert.deepEqual(resolved.auth, { kind: 'api-key', key: 'sk-saved-key-123456' })
  await service.close()
})

test('RuntimeRegistry returns the default runtime, known runtimes and undefined for unknown IDs', () => {
  const openCode = {
    name: 'opencode',
    async availability() {
      return { available: true }
    },
    async run() {
      return { status: 'completed', usage: { modelCalls: 1 } }
    },
  }
  const other = { ...openCode, name: 'other' }
  const registry = createRuntimeRegistry('opencode', [openCode, other])
  assert.equal(registry.defaultId, 'opencode')
  assert.equal(registry.get(), openCode)
  assert.equal(registry.get('opencode'), openCode)
  assert.equal(registry.get('other'), other)
  assert.equal(registry.get('missing'), undefined)
  assert.deepEqual(
    registry.list().map(runtime => runtime.name),
    ['opencode', 'other'],
  )
})

test('redactSecrets and boundStderrTail scrub credentials and bound the retained stderr tail', () => {
  const activeKey = 'provider-secret-key-123'
  const text = [
    'Authorization: Bearer abcdef1234567890',
    'key sk-ant-123456789012345678',
    'key sk-123456789012345678',
    'key AIza1234567890123456789012345',
    'x-api-key: direct-secret-value',
    `echo ${activeKey}`,
  ].join('\n')
  const redacted = redactSecrets(text, [activeKey, undefined, 'tiny'])
  for (const secret of [
    'abcdef1234567890',
    'sk-ant-123456789012345678',
    'sk-123456789012345678',
    'AIza1234567890123456789012345',
    'direct-secret-value',
    activeKey,
  ])
    assert.equal(redacted.includes(secret), false, secret)
  assert.ok(redacted.includes('[REDACTED]'))
  assert.equal(redactSecrets(redacted, [activeKey]), redacted)

  assert.equal(boundStderrTail('   \n\t', [activeKey]), undefined)
  const lines = Array.from({ length: 30 }, (_, index) => `line ${index} ${activeKey}`)
  const tail = boundStderrTail(lines.join('\n'), [activeKey])
  assert.equal(tail.includes(activeKey), false)
  assert.equal(tail.split('\n').length, 20)
  assert.ok(tail.startsWith('line 10 '))

  const longLine = `prefix ${'x'.repeat(10_000)} suffix ${activeKey}`
  const bounded = boundStderrTail(longLine, [activeKey], 4096, 20)
  assert.ok(Buffer.byteLength(bounded, 'utf8') <= 4096)
  assert.ok(bounded.startsWith('[earlier stderr omitted]\n'))
  assert.equal(bounded.includes(activeKey), false)

  const unicode = boundStderrTail('😀'.repeat(3000), [], 4096)
  assert.ok(Buffer.byteLength(unicode, 'utf8') <= 4096)
  assert.ok(unicode.startsWith('[earlier stderr omitted]\n'))
  assert.equal(unicode.includes('\uFFFD'), false)
})

test('process runner retains only the bounded stderr tail', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-stderr-tail-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const script = join(dir, 'stderr.mjs')
  await writeFile(
    script,
    "process.stderr.write('a'.repeat(20000) + 'TAIL-MARKER'); process.stdout.write('{}\\n'); process.exit(1)\n",
  )
  const result = await runProcess(process.execPath, [script], {
    cwd: dir,
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
    signal: new AbortController().signal,
  })
  assert.equal(result.code, 1)
  assert.equal(Buffer.byteLength(result.stderr, 'utf8'), 16_384)
  assert.ok(result.stderr.endsWith('TAIL-MARKER'))
})

test('parseEvent and StreamTracker emit deduplicated thinking events and ignore summary reasoning', async () => {
  assert.deepEqual(
    parseEvent({
      type: 'reasoning',
      sessionID: 'ses_think',
      part: { id: 'prt_r1', messageID: 'msg_a_1', type: 'reasoning', text: 'plan' },
    }),
    { type: 'thinking', sessionId: 'ses_think', messageId: 'msg_a_1', partId: 'prt_r1', text: 'plan' },
  )

  const events = []
  const tracker = createStreamTracker(
    {
      emit: async event => {
        events.push(event)
      },
    },
    () => {},
  )
  tracker.onLine({ type: 'step_start', sessionID: 'ses_think', part: { messageID: 'msg_a_1' } })
  tracker.onLine({
    type: 'reasoning',
    sessionID: 'ses_think',
    part: { id: 'prt_r1', messageID: 'msg_a_1', type: 'reasoning', text: 'plan' },
  })
  tracker.onLine({
    type: 'reasoning',
    sessionID: 'ses_think',
    part: { id: 'prt_r1', messageID: 'msg_a_1', type: 'reasoning', text: 'plan' },
  })
  tracker.onLine({
    type: 'text',
    sessionID: 'ses_think',
    part: { id: 'prt_r2', messageID: 'msg_a_1', type: 'reasoning', reasoning: 'details' },
  })
  tracker.onLine({
    type: 'reasoning',
    sessionID: 'ses_think',
    part: { id: 'prt_user', messageID: 'msg_user', type: 'reasoning', text: 'not assistant' },
  })
  tracker.onLine({
    type: 'error',
    sessionID: 'ses_think',
    error: { name: 'ContextOverflowError' },
  })
  tracker.onLine({ type: 'step_start', sessionID: 'ses_think', part: { messageID: 'msg_summary' } })
  tracker.onLine({
    type: 'reasoning',
    sessionID: 'ses_think',
    part: { id: 'prt_summary', messageID: 'msg_summary', type: 'thinking', text: 'summary thought' },
  })
  tracker.onLine({
    type: 'step_finish',
    sessionID: 'ses_think',
    part: { messageID: 'msg_summary', reason: 'stop' },
  })
  await tracker.finalize(false, false)
  assert.deepEqual(
    events.filter(event => event.kind === 'thinking'),
    [
      { kind: 'thinking', part: 'prt_r1', text: 'plan' },
      { kind: 'thinking', part: 'prt_r2', text: 'details' },
    ],
  )
})

test('StreamTracker classify returns a paused step-limit result and keeps the native session', () => {
  const tracker = createStreamTracker({ emit: async () => {} }, () => {}, undefined, 8)
  for (let index = 1; index <= 8; index++) {
    tracker.onLine({ type: 'step_start', sessionID: 'ses_pause', part: { messageID: `msg_${index}` } })
    tracker.onLine({
      type: 'step_finish',
      sessionID: 'ses_pause',
      part: { messageID: `msg_${index}`, reason: 'tool-calls' },
    })
  }
  const attempt = tracker.classify(
    { startFailed: false, code: 0, malformed: false, killed: false, stdout: '', stderr: '' },
    false,
    false,
    false,
  )
  assert.deepEqual(attempt.runResult, {
    status: 'paused',
    reason: 'step-limit',
    usage: { modelCalls: 8 },
  })
  assert.equal(attempt.nativeSessionId, 'ses_pause')
  assert.equal(attempt.noWork, false)
})

test('StreamTracker classify keeps the native session when an abort ends the run', () => {
  const tracker = createStreamTracker({ emit: async () => {} }, () => {})
  tracker.onLine({ type: 'step_start', sessionID: 'ses_budget', part: { messageID: 'msg_1' } })
  const attempt = tracker.classify(
    { startFailed: false, code: null, malformed: false, killed: true, stdout: '', stderr: '' },
    true,
    false,
    false,
  )
  assert.equal(attempt.runResult.status, 'failed')
  assert.deepEqual(attempt.runResult.error, { category: 'stopped', code: 'STOPPED' })
  assert.equal(attempt.nativeSessionId, 'ses_budget')
})

test('classifyProviderError redacts the error type when it matches the active provider key', () => {
  const activeApiKey = 'activeApiKeySecret123'
  const event = parseEvent({
    type: 'error',
    error: { name: activeApiKey, data: { statusCode: 400, message: 'bad request' } },
  })
  const classified = classifyProviderError(event, [activeApiKey])
  assert.equal(classified.code, 'PROVIDER_BAD_REQUEST')
  assert.equal(classified.detail.errorType, '[REDACTED]')
  assert.equal(JSON.stringify(classified).includes(activeApiKey), false)

  const tracker = createStreamTracker({ emit: async () => {} }, () => {}, undefined, undefined, [activeApiKey])
  tracker.onLine({
    type: 'error',
    sessionID: 'ses_secret',
    error: { name: activeApiKey, data: { statusCode: 400, message: 'bad request' } },
  })
  const attempt = tracker.classify(
    { startFailed: false, code: 0, malformed: false, killed: false, stdout: '', stderr: '' },
    false,
    false,
    false,
  )
  assert.equal(attempt.runResult.status, 'failed')
  assert.equal(attempt.runResult.error.detail.errorType, '[REDACTED]')
  assert.equal(JSON.stringify(attempt.runResult).includes(activeApiKey), false)
})

test('classifyProviderError classifies quota, rate limit, HTTP status and network errors with details', () => {
  const cases = [
    {
      event: { type: 'error', statusCode: 402 },
      expected: {
        category: 'provider-quota',
        code: 'PROVIDER_QUOTA',
        retryable: false,
        detail: { httpStatus: 402, retryable: false },
      },
    },
    {
      event: { type: 'error', messageHint: 'insufficient_quota: credit balance is too low' },
      expected: {
        category: 'provider-quota',
        code: 'PROVIDER_QUOTA',
        retryable: false,
        detail: { retryable: false },
      },
    },
    {
      event: { type: 'error', statusCode: 429 },
      expected: {
        category: 'provider-rate-limit',
        code: 'PROVIDER_RATE_LIMIT',
        retryable: true,
        detail: { httpStatus: 429, retryable: true },
      },
    },
    {
      event: { type: 'error', statusCode: 503 },
      expected: {
        category: 'provider-other',
        code: 'PROVIDER_HTTP',
        retryable: true,
        detail: { httpStatus: 503, retryable: true },
      },
    },
    {
      event: { type: 'error', statusCode: 400 },
      expected: {
        category: 'provider-other',
        code: 'PROVIDER_BAD_REQUEST',
        retryable: false,
        detail: { httpStatus: 400, retryable: false },
      },
    },
    {
      event: { type: 'error', name: 'FetchError', messageHint: 'connect ECONNRESET 127.0.0.1:443' },
      expected: {
        category: 'provider-network',
        code: 'PROVIDER_NETWORK',
        retryable: true,
        detail: { errorType: 'FetchError', retryable: true },
      },
    },
  ]
  for (const item of cases) assert.deepEqual(classifyProviderError(item.event), item.expected)

  const parsed = parseEvent({
    type: 'error',
    error: {
      name: 'APIError',
      data: { statusCode: 402, message: 'insufficient_quota for sk-ant-123456789012345678' },
    },
  })
  assert.ok(parsed.messageHint.includes('insufficient_quota'))
  assert.equal(JSON.stringify(parsed).includes('sk-ant-123456789012345678'), false)
  assert.equal(classifyProviderError(parsed).code, 'PROVIDER_QUOTA')
})

const fakeCli = join(import.meta.dirname, '..', '..', 'fixtures', 'host', 'fake-opencode.mjs')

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
      provider: 'fixture',
      protocol: 'chat-completions',
      baseUrl: 'http://127.0.0.1:9/v1',
      model: 'model-a',
      key: 'sk-test-runtime-key-123456',
    },
    instructions: [],
    resources: [{ kind: 'conversation', messages: [{ role: 'user', content: 'hello' }] }],
    stepLimit: 4,
    signal: new AbortController().signal,
    onApprovalWait: () => () => {},
    ...overrides,
  }
}

async function logEntries(log) {
  return (await readFile(log, 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line))
}

async function customCli(dir) {
  const script = join(dir, 'fake-cli.mjs')
  await writeFile(
    script,
    [
      "import { appendFileSync } from 'node:fs'",
      'const [logFile, ...args] = process.argv.slice(2)',
      'const log = entry => appendFileSync(logFile, JSON.stringify(entry) + "\\n")',
      'const out = value => process.stdout.write(JSON.stringify(value) + "\\n")',
      'const key = process.env.DECKAGENT_PROVIDER_KEY',
      'const token = process.env.DECKAGENT_MCP_TOKEN',
      'if (args[0] === "--version") {',
      '  log({ command: "version" })',
      '  process.stdout.write("fake-1.0.0\\n")',
      '  process.exit(0)',
      '}',
      'if (args[0] === "debug" && args[1] === "config") {',
      '  const content = process.env.OPENCODE_CONFIG_CONTENT ?? ""',
      '  const resolved = JSON.parse(content.replaceAll("{env:DECKAGENT_PROVIDER_KEY}", key ?? "").replaceAll("{env:DECKAGENT_MCP_TOKEN}", token ?? ""))',
      '  if (resolved.mcp?.deckagent) resolved.mcp.deckagent.headers.Authorization = "***"',
      '  log({ command: "debug-config" })',
      '  process.stdout.write(JSON.stringify(resolved))',
      '  process.exit(0)',
      '}',
      'if (args[0] !== "run") process.exit(64)',
      'let prompt = ""',
      'for await (const chunk of process.stdin) prompt += chunk',
      'log({ command: "run", args })',
      'if (prompt.includes("[stderr-fail]")) {',
      '  process.stderr.write("Authorization: Bearer " + (token ?? "no-token") + "\\n")',
      '  process.stderr.write("provider key " + (key ?? "no-key") + "\\n")',
      '  process.exit(2)',
      '}',
      'const sessionID = "ses_paused_1"',
      'const event = (type, part) => out({ type, sessionID, ...(part ? { part: { messageID: "msg_1", sessionID, ...part } } : {}) })',
      'if (prompt.includes("[pause]")) {',
      '  event("step_start", { id: "prt_1", type: "step-start" })',
      '  event("step_finish", { id: "prt_2", type: "step-finish", reason: "tool-calls" })',
      '  process.exit(0)',
      '}',
      'event("step_start", { id: "prt_1", type: "step-start" })',
      'event("text", { id: "prt_2", type: "text", text: "ok" })',
      'event("step_finish", { id: "prt_3", type: "step-finish", reason: "stop" })',
      'process.exit(0)',
    ].join('\n'),
  )
  return script
}

test('OpenCodeAgentRuntime caches debug config, busts on reasoning change, commits paused runs and rescans', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-open-code-upgrade-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'runtime')
  const log = join(dir, 'fixture.log')
  const bindings = memoryBindings()
  const runtime = new OpenCodeAgentRuntime(process.execPath, root, bindings, {
    version: 'fake-1.0.0',
    launcherArgs: [fakeCli, log],
  })
  const events = []
  const sink = {
    emit: async event => {
      events.push(event)
    },
    usage: () => {},
  }
  const capabilities = {
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    supportsVision: true,
    supportsReasoning: true,
  }
  const provider = runInput().provider
  const first = await runtime.run(runInput({ requestId: 'request-1', provider: { ...provider, capabilities } }), sink)
  assert.equal(first.status, 'completed')
  first.commit()
  const second = await runtime.run(runInput({ requestId: 'request-2', provider: { ...provider, capabilities } }), sink)
  assert.equal(second.status, 'completed')
  second.commit()
  assert.equal(
    (await logEntries(log)).filter(entry => entry.command === 'debug-config').length,
    1,
    'The same config shape reuses the cached debug config audit',
  )

  const third = await runtime.run(
    runInput({
      requestId: 'request-3',
      provider: { ...provider, capabilities, reasoningEffort: 'high' },
    }),
    sink,
  )
  assert.equal(third.status, 'completed')
  third.commit()
  const afterReasoning = await logEntries(log)
  assert.equal(afterReasoning.filter(entry => entry.command === 'debug-config').length, 2)
  assert.ok(events.some(event => event.kind === 'notice' && event.code === 'NEW_RUNTIME_SESSION'))
  const runs = afterReasoning.filter(entry => entry.command === 'run')
  assert.equal(runs.at(-1).args.includes('--session'), false)
  assert.deepEqual(bindings.binding('chat:chat-1').selection, {
    provider: 'fixture',
    model: 'model-a',
    reasoningEffort: 'high',
  })

  const customRoot = join(dir, 'custom')
  const customLog = join(dir, 'custom.log')
  const script = await customCli(dir)
  const customBindings = memoryBindings()
  const custom = new OpenCodeAgentRuntime(process.execPath, customRoot, customBindings, {
    version: 'fake-1.0.0',
    launcherArgs: [script, customLog],
  })
  const paused = await custom.run(
    runInput({
      requestId: 'pause-1',
      stepLimit: 1,
      resources: [{ kind: 'conversation', messages: [{ role: 'user', content: '[pause]' }] }],
    }),
    sink,
  )
  assert.equal(paused.status, 'paused')
  assert.equal(paused.reason, 'step-limit')
  assert.equal(typeof paused.commit, 'function')
  paused.commit()
  assert.equal(customBindings.binding('chat:chat-1').nativeSessionId, 'ses_paused_1')

  const expectedAvailability = {
    available: true,
    detail: { executablePath: process.execPath, version: 'fake-1.0.0' },
  }
  assert.deepEqual(await custom.availability(), expectedAvailability)
  assert.deepEqual(await custom.availability(), expectedAvailability)
  assert.equal((await logEntries(customLog)).filter(entry => entry.command === 'version').length, 1)
  assert.deepEqual(await custom.rescan(), expectedAvailability)
  assert.equal((await logEntries(customLog)).filter(entry => entry.command === 'version').length, 2)
})

test('OpenCodeAgentRuntime retries a debug config audit after an unsafe result', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-open-code-audit-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'runtime')
  const log = join(dir, 'fixture.log')
  await mkdir(root, { recursive: true })
  const runtime = new OpenCodeAgentRuntime(process.execPath, root, memoryBindings(), {
    version: 'fake-1.0.0',
    launcherArgs: [fakeCli, log],
  })
  const sink = { emit: async () => {}, usage: () => {} }
  await writeFile(`${log}.mode.json`, JSON.stringify({ unsafe: true }))
  const first = await runtime.run(runInput({ requestId: 'audit-1' }), sink)
  assert.equal(first.status, 'failed')
  assert.equal(first.error.code, 'RUNTIME_CONFIG_UNSAFE')
  await rm(`${log}.mode.json`)
  const second = await runtime.run(runInput({ requestId: 'audit-2' }), sink)
  assert.equal(second.status, 'completed')
  assert.equal((await logEntries(log)).filter(entry => entry.command === 'debug-config').length, 2)
})

test('OpenCodeAgentRuntime audit cache ignores the ephemeral loopback MCP port', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-open-code-mcp-cache-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'runtime')
  const log = join(dir, 'fixture.log')
  const runtime = new OpenCodeAgentRuntime(process.execPath, root, memoryBindings(), {
    version: 'fake-1.0.0',
    launcherArgs: [fakeCli, log],
  })
  const tools = {
    context: 'Host capability context',
    manifest: 'Host manifest',
    schemas: [],
    call: async () => ({ isError: false, content: [] }),
  }
  const sink = { emit: async () => {}, usage: () => {} }
  const first = await runtime.run(runInput({ requestId: 'mcp-1', tools }), sink)
  assert.equal(first.status, 'completed')
  first.commit()
  const second = await runtime.run(runInput({ requestId: 'mcp-2', tools }), sink)
  assert.equal(second.status, 'completed')
  assert.equal((await logEntries(log)).filter(entry => entry.command === 'debug-config').length, 1)
})

test('OpenCodeAgentRuntime.rescan locates the CLI when the executable was absent at startup', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-open-code-locate-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const log = join(dir, 'fixture.log')
  let located
  const runtime = new OpenCodeAgentRuntime(undefined, join(dir, 'runtime'), memoryBindings(), {
    version: 'fake-1.0.0',
    launcherArgs: [fakeCli, log],
    locateExecutable: () => located,
  })
  const unavailable = await runtime.availability()
  assert.equal(unavailable.available, false)
  assert.equal(unavailable.code, 'RUNTIME_UNAVAILABLE')
  assert.ok(unavailable.detail.searchedLocations.length > 0)
  assert.equal(typeof unavailable.detail.fixHint, 'string')
  located = process.execPath
  assert.deepEqual(await runtime.rescan(), {
    available: true,
    detail: { executablePath: process.execPath, version: 'fake-1.0.0' },
  })
  assert.equal((await runtime.availability()).available, true)
})

test('process failure attaches a redacted stderrTail without leaking the API key or MCP bearer token', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-stderr-failure-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await mkdir(dir, { recursive: true })
  const script = await customCli(dir)
  const log = join(dir, 'custom.log')
  const key = 'sk-provider-secret-1234567890'
  const runtime = new OpenCodeAgentRuntime(process.execPath, join(dir, 'runtime'), memoryBindings(), {
    version: 'fake-1.0.0',
    launcherArgs: [script, log],
  })
  const tools = {
    context: 'Host capability context',
    manifest: 'Host manifest',
    schemas: [],
    call: async () => ({ isError: false, content: [] }),
  }
  const result = await runtime.run(
    runInput({
      requestId: 'stderr-1',
      provider: {
        provider: 'fixture',
        protocol: 'chat-completions',
        baseUrl: 'http://127.0.0.1:9/v1',
        model: 'model-a',
        key,
      },
      tools,
      resources: [{ kind: 'conversation', messages: [{ role: 'user', content: 'fail [stderr-fail]' }] }],
    }),
    { emit: async () => {}, usage: () => {} },
  )
  assert.equal(result.status, 'failed')
  assert.equal(result.error.code, 'RUNTIME_FAILED')
  const tail = result.error.detail.stderrTail
  assert.equal(typeof tail, 'string')
  assert.equal(tail.includes(key), false)
  assert.equal(/Bearer\s+[0-9a-f]{8,}/i.test(tail), false)
  assert.equal(/[0-9a-f]{32,}/i.test(tail), false)
  assert.ok(tail.includes('[REDACTED]'))
  assert.ok(tail.includes('provider key [REDACTED]'))
})
