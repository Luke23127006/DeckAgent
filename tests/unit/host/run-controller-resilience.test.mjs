/**
 * Tests: RunController resilience (safe auto-retry, tool-loop guard, budget pause, rich redacted tool activities,
 * step-limit pause and continuation) plus the Host routes for continue, manual compact and runtime rescan.
 * Environment: Node.js unit test. RunController uses in-memory RunStore, AgentRuntime and ProviderResolver fakes and a
 * real loopback Host only for route status and payload checks. No CLI, external network or user database runs.
 * Faults caught before this file passed: skipping the budget pause separation reports STOPPED instead of paused
 * budget-exceeded; not resetting retry side-effect flags retries after text; skipping redaction leaks the active key.
 * Run: node --test tests/unit/host/run-controller-resilience.test.mjs or `pnpm test:unit`.
 * Expected values source: the Wave 1 Task 05 contract in the task request, packages/contracts/src/requests.ts and
 * docs/architecture/agent-core.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { startHost } from '../../../apps/host/lib/types/http/start-host.js'
import { createChatRequestRoutes, mapChatError } from '../../../apps/host/lib/types/modules/chats/index.js'
import {
  ChatRequestService,
  ChatService,
  createConversationContribution,
} from '../../../apps/host/lib/types/modules/chats/index.js'
import {
  mapSettingsError,
  createSettingsRoutes,
  SettingsService,
} from '../../../apps/host/lib/types/modules/settings/index.js'
import {
  RunController,
  abortableDelay,
  createToolLoopGuard,
  decideSafeRetry,
  redactToolText,
} from '../../../apps/host/lib/types/runs/index.js'
import { RunFailure } from '../../../apps/host/lib/types/runs/ports.js'
import { waitFor } from '../../fixtures/host/wait-for.mjs'

const owner = { kind: 'chat', id: 'chat-1' }

const selection = { provider: 'fixture', model: 'model-a' }

const providerSettings = {
  provider: 'fixture',
  protocol: 'chat-completions',
  baseUrl: 'http://127.0.0.1:9/v1',
  model: 'model-a',
  key: 'sk-secret-value-123456',
  capabilities: {
    contextWindow: 200000,
    maxOutputTokens: 4096,
    supportsVision: false,
    supportsReasoning: false,
  },
}

const providers = { resolve: async () => providerSettings }

function toolSchema(name) {
  return {
    name,
    description: `${name} description`,
    inputSchema: {
      type: 'object',
      properties: { value: { type: 'string' } },
      required: [],
      additionalProperties: false,
    },
  }
}

function plan(runOwner, overrides = {}) {
  return {
    owner: runOwner,
    input: 'question',
    selection,
    grants: { publicResearch: false, sourceKinds: ['workspace-files', 'attachments', 'research'] },
    stepLimit: 4,
    contributions: [],
    ...overrides,
  }
}

function runtimeWith(run) {
  const calls = []
  return {
    name: 'fixture',
    calls,
    async availability() {
      return { available: true }
    },
    async run(input, sink) {
      calls.push(input)
      return run ? run(input, sink) : { status: 'completed', usage: { modelCalls: 1 } }
    },
  }
}

function createMemoryRunStore() {
  const records = new Map()
  const eventLog = new Map()
  const texts = new Map()
  const approvals = new Map()
  const admitCalls = []
  let approvalCount = 0
  let sequenceCounter = 0

  function requireRecord(requestId) {
    const record = records.get(requestId)
    if (!record) throw new RunFailure('REQUEST_NOT_FOUND')
    return record
  }

  function append(requestId, event) {
    const record = requireRecord(requestId)
    record.lastSequence += 1
    const saved = { ...event, requestId, sequence: record.lastSequence, timestamp: '2026-01-01T00:00:00.000Z' }
    eventLog.get(requestId).push(saved)
    if (event.kind === 'text') texts.set(requestId, texts.get(requestId) + event.text)
    return saved
  }

  return {
    admitCalls,
    approvals: {
      create(requestId, step) {
        requireRecord(requestId)
        approvalCount += 1
        const approval = {
          approvalId: `approval-${approvalCount}`,
          requestId,
          operation: step.operation,
          target: step.target,
          reason: step.reason,
          state: 'pending',
        }
        approvals.set(approval.approvalId, approval)
        return { approval, events: [{ kind: 'approval', approval, requestId, sequence: 0, timestamp: 't' }] }
      },
      decide(requestId, approvalId, decision) {
        const approval = approvals.get(approvalId)
        if (!approval || approval.requestId !== requestId) {
          const error = new Error('APPROVAL_NOT_FOUND')
          error.code = 'APPROVAL_NOT_FOUND'
          throw error
        }
        if (approval.state !== 'pending') {
          const error = new Error('APPROVAL_CONFLICT')
          error.code = 'APPROVAL_CONFLICT'
          throw error
        }
        const next = { ...approval, state: decision === 'allow-once' ? 'allowed' : 'refused' }
        approvals.set(approvalId, next)
        return {
          approval: next,
          events: [{ kind: 'approval', approval: next, requestId, sequence: 0, timestamp: 't' }],
        }
      },
      pending(requestId) {
        for (const approval of approvals.values())
          if (approval.requestId === requestId && approval.state === 'pending') return approval
        return undefined
      },
    },
    admit(input) {
      sequenceCounter += 1
      admitCalls.push(input)
      const record = {
        requestId: input.requestId,
        owner: input.owner,
        status: 'active',
        selection: input.selection,
        historyStart: 0,
        startedAt: `2026-01-01T00:00:0${sequenceCounter}.000Z`,
        lastSequence: 0,
      }
      records.set(input.requestId, record)
      eventLog.set(input.requestId, [])
      texts.set(input.requestId, '')
      append(input.requestId, { kind: 'status', status: 'active' })
      return record
    },
    append,
    finish(requestId, status, errorCode, meta) {
      const record = requireRecord(requestId)
      if (record.status !== 'active' && record.status !== 'waiting_approval') return undefined
      record.status = status
      if (errorCode === undefined) delete record.errorCode
      else record.errorCode = errorCode
      if (meta?.stopReason === undefined) delete record.stopReason
      else record.stopReason = meta.stopReason
      if (meta?.errorDetail === undefined) delete record.errorDetail
      else record.errorDetail = meta.errorDetail
      if (meta?.usage === undefined) delete record.usage
      else record.usage = meta.usage
      return [
        append(requestId, {
          kind: 'status',
          status,
          ...(errorCode === undefined ? {} : { errorCode }),
          ...(meta?.stopReason === undefined ? {} : { stopReason: meta.stopReason }),
          ...(meta?.errorDetail === undefined ? {} : { errorDetail: meta.errorDetail }),
        }),
      ]
    },
    get(requestId) {
      return records.get(requestId)
    },
    events(requestId, after = 0) {
      requireRecord(requestId)
      return eventLog.get(requestId).filter(event => event.sequence > after)
    },
    text(requestId) {
      requireRecord(requestId)
      return texts.get(requestId)
    },
    activeFor(runOwner) {
      for (const record of records.values()) {
        if (
          (record.status === 'active' || record.status === 'waiting_approval') &&
          record.owner.kind === runOwner.kind &&
          record.owner.id === runOwner.id
        )
          return record.requestId
      }
      return undefined
    },
    list(runOwner) {
      return [...records.values()].filter(
        record => record.owner.kind === runOwner.kind && record.owner.id === runOwner.id,
      )
    },
  }
}

async function startLoopback(t, routes, mapApplicationFailure) {
  const host = await startHost({
    routes,
    mapApplicationFailure: mapApplicationFailure ?? (error => mapChatError(error) ?? mapSettingsError(error)),
  })
  t.after(() => host.close())
  const request = async (method, path) => {
    const response = await fetch(`${host.origin}${path}`, {
      method,
      headers: { authorization: `Bearer ${host.token}` },
    })
    const body = await response.json()
    return { status: response.status, body }
  }
  return { ...host, request }
}

function memoryChats(initial = {}) {
  const sessions = new Map(
    Object.entries(initial).map(([sessionId, value]) => [
      sessionId,
      {
        info: value.info,
        messages: [...(value.messages ?? [])],
        corrupt: value.corrupt === true,
      },
    ]),
  )
  return {
    sessions,
    async getInfo(id) {
      const stored = sessions.get(id)
      return stored ? stored.info : undefined
    },
    async read(id) {
      const stored = sessions.get(id)
      if (!stored) {
        const error = new Error('SESSION_NOT_FOUND')
        error.code = 'SESSION_NOT_FOUND'
        throw error
      }
      if (stored.corrupt) {
        const error = new Error('SESSION_CORRUPT')
        error.code = 'SESSION_CORRUPT'
        throw error
      }
      return stored.messages
    },
  }
}

function createRequestService({ chats, runtime, controller, extra = {} }) {
  const runs =
    controller ??
    new RunController({
      store: createMemoryRunStore(),
      runtime,
      providers,
      contributions: [createConversationContribution(id => chats.read(id))],
    })
  const service = new ChatRequestService({
    chats,
    providers: {
      providerSettings: () => [{ models: ['model-a'] }],
      selectable: value => value.provider === 'fixture' && value.model === 'model-a',
    },
    runs,
    deckPlanner: {
      prepare: async () => {
        throw new Error('unused')
      },
    },
    preflightResearch: async () => {},
    ...extra,
  })
  return { runs, service }
}

test('safe retry policy computes jittered exponential delays only before side effects', () => {
  const retryable = { category: 'provider-rate-limit', code: 'PROVIDER_RATE_LIMIT', retryable: true }
  const base = {
    error: retryable,
    attempt: 0,
    hadUserVisibleOutput: false,
    hadToolCall: false,
    hadApproval: false,
  }
  assert.deepEqual(decideSafeRetry({ ...base, random: () => 0 }), { retry: true, delayMs: 500 })
  assert.deepEqual(decideSafeRetry({ ...base, random: () => 1 }), { retry: true, delayMs: 1000 })
  assert.deepEqual(decideSafeRetry({ ...base, attempt: 1, random: () => 0 }), { retry: true, delayMs: 1000 })
  assert.deepEqual(decideSafeRetry({ ...base, attempt: 1, random: () => 1 }), { retry: true, delayMs: 2000 })
  assert.deepEqual(decideSafeRetry({ ...base, attempt: 2 }), { retry: false })
  assert.deepEqual(decideSafeRetry({ ...base, maxRetries: 1, attempt: 1 }), { retry: false })
  assert.deepEqual(decideSafeRetry({ ...base, error: { ...retryable, retryable: false } }), { retry: false })
  assert.deepEqual(decideSafeRetry({ ...base, hadUserVisibleOutput: true }), { retry: false })
  assert.deepEqual(decideSafeRetry({ ...base, hadToolCall: true }), { retry: false })
  assert.deepEqual(decideSafeRetry({ ...base, hadApproval: true }), { retry: false })
})

test('abortableDelay resolves false for an aborted signal and true after the delay', async () => {
  const aborted = new AbortController()
  aborted.abort()
  assert.equal(await abortableDelay(10000, aborted.signal), false)

  const pending = new AbortController()
  const waiting = abortableDelay(10000, pending.signal)
  pending.abort()
  assert.equal(await waiting, false)
  assert.equal(await abortableDelay(0, new AbortController().signal), true)
})

test('tool loop guard warns and halts repeated and consecutive failures and resets after success', () => {
  const guard = createToolLoopGuard()
  for (let index = 1; index <= 3; index += 1)
    assert.equal(guard.record('read', { path: 'same.txt' }, true).action, 'ok')
  assert.deepEqual(guard.record('read', { path: 'same.txt' }, true), {
    action: 'warn',
    reason: 'repeated-failure',
    count: 4,
  })
  assert.deepEqual(guard.record('read', { path: 'same.txt' }, true), {
    action: 'warn',
    reason: 'consecutive-errors',
    count: 5,
  })
  assert.equal(guard.record('read', { path: 'same.txt' }, true).action, 'ok')
  assert.equal(guard.record('read', { path: 'same.txt' }, true).action, 'ok')
  assert.deepEqual(guard.record('read', { path: 'same.txt' }, true), {
    action: 'halt',
    reason: 'repeated-failure',
    count: 8,
  })

  const reset = createToolLoopGuard()
  for (let index = 0; index < 3; index += 1) reset.record('read', { path: 'same.txt' }, true)
  assert.deepEqual(reset.record('read', { path: 'same.txt' }, false), { action: 'ok', count: 0 })
  for (let index = 1; index <= 3; index += 1)
    assert.equal(reset.record('read', { path: 'same.txt' }, true).action, 'ok')

  const consecutive = createToolLoopGuard()
  for (let index = 1; index <= 4; index += 1)
    assert.equal(consecutive.record('read', { path: `${index}.txt` }, true).action, 'ok')
  assert.deepEqual(consecutive.record('read', { path: '5.txt' }, true), {
    action: 'warn',
    reason: 'consecutive-errors',
    count: 5,
  })
})

test('tool loop guard does not reset consecutive errors on a successful read-only tool', () => {
  const guard = createToolLoopGuard()
  for (let index = 1; index <= 4; index += 1) {
    assert.equal(guard.record('record_slide_content', { index }, true).action, 'ok')
    assert.deepEqual(guard.record('read_source', { path: `file-${index}.txt` }, false), { action: 'ok', count: 0 })
  }
  assert.deepEqual(guard.record('record_slide_content', { index: 5 }, true), {
    action: 'warn',
    reason: 'consecutive-errors',
    count: 5,
  })
  for (let index = 6; index <= 9; index += 1) {
    assert.equal(guard.record('record_slide_content', { index }, true).action, 'ok')
    assert.deepEqual(guard.record('read_source', { path: `file-${index}.txt` }, false), { action: 'ok', count: 0 })
  }
  assert.deepEqual(guard.record('record_slide_content', { index: 10 }, true), {
    action: 'halt',
    reason: 'consecutive-errors',
    count: 10,
  })
})

test('tool loop guard treats find_slide_image as state-changing and read_source or research_public as read-only', () => {
  const reset = createToolLoopGuard()
  for (let index = 1; index <= 4; index += 1)
    assert.equal(reset.record('record_slide_content', { index }, true).action, 'ok')
  assert.deepEqual(reset.record('find_slide_image', { query: 'chart' }, false), { action: 'ok', count: 0 })
  assert.deepEqual(reset.record('record_slide_content', { index: 5 }, true), { action: 'ok', count: 1 })

  const readOnly = createToolLoopGuard()
  for (let index = 1; index <= 4; index += 1)
    assert.equal(readOnly.record('record_slide_content', { index }, true).action, 'ok')
  assert.deepEqual(readOnly.record('read_source', { path: 'notes.txt' }, false), { action: 'ok', count: 0 })
  assert.deepEqual(readOnly.record('research_public', { query: 'fact' }, false), { action: 'ok', count: 0 })
  assert.deepEqual(readOnly.record('record_slide_content', { index: 5 }, true), {
    action: 'warn',
    reason: 'consecutive-errors',
    count: 5,
  })
})

test('redactToolText replaces literal provider keys, bearer tokens, known key shapes and auth headers', () => {
  const text =
    'key sk-secret-value-123456 token sk-ant-abcdefghijklmnop AIzaabcdefghijklmnopqrstuvwxyz Bearer abcdefghijkl authorization: Bearer hidden-value x-api-key: header-secret'
  const redacted = redactToolText(text, ['sk-secret-value-123456', 'short'])
  assert.equal(redacted.includes('sk-secret-value-123456'), false)
  assert.equal(redacted.includes('sk-ant-abcdefghijklmnop'), false)
  assert.equal(redacted.includes('AIzaabcdefghijklmnopqrstuvwxyz'), false)
  assert.equal(redacted.includes('abcdefghijkl'), false)
  assert.equal(redacted.includes('hidden-value'), false)
  assert.equal(redacted.includes('header-secret'), false)
  assert.ok(redacted.includes('[REDACTED]'))
  assert.equal(
    redactToolText('a short value', ['short']),
    'a short value',
    'Secrets shorter than 6 characters are not literal matches',
  )
})

test('redactToolText redacts Basic and Bearer authorization values completely without bracket artifacts', () => {
  const basic = redactToolText('Authorization: Basic dXNlcjpwYXNz', [])
  assert.equal(basic, '[REDACTED]')
  assert.equal(basic.includes('dXNlcjpwYXNz'), false)
  const bearer = redactToolText('Authorization: Bearer secret123', [])
  assert.equal(bearer, '[REDACTED]')
  assert.equal(bearer.includes('secret123'), false)
  assert.equal(bearer.includes('[REDACTED]]'), false)
  const inlineBasic = redactToolText('failed request with Authorization: Basic dXNlcjpwYXNz header', [])
  assert.equal(inlineBasic, 'failed request with [REDACTED] header')
  const inlineBearer = redactToolText('failed request with authorization: Bearer hidden-value-123 header', [])
  assert.equal(inlineBearer, 'failed request with [REDACTED] header')
  assert.equal(inlineBearer.includes('[REDACTED]]'), false)
})

test('RunController retries a transient provider failure before any visible side effect', async t => {
  const store = createMemoryRunStore()
  let attempts = 0
  const runtime = runtimeWith(async (_input, sink) => {
    attempts += 1
    if (attempts === 1)
      return {
        status: 'failed',
        usage: { modelCalls: 1 },
        error: { category: 'provider-rate-limit', code: 'PROVIDER_RATE_LIMIT', retryable: true },
      }
    await sink.emit({ kind: 'text', part: 'reply', text: 'Recovered answer' })
    return { status: 'completed', usage: { modelCalls: 1 } }
  })
  const controller = new RunController({
    store,
    runtime,
    providers,
    retryDelayMs: 0,
  })
  t.after(() => controller.close())

  const snapshot = await controller.start(plan(owner))
  await waitFor(() => controller.get(snapshot.requestId).status === 'completed')

  assert.equal(runtime.calls.length, 2)
  const notices = store.events(snapshot.requestId).filter(event => event.kind === 'notice')
  assert.deepEqual(notices, [
    {
      kind: 'notice',
      code: 'PROVIDER_RETRYING',
      detail: { attempt: 1, maxRetries: 2, delayMs: 0 },
      requestId: snapshot.requestId,
      sequence: notices[0].sequence,
      timestamp: '2026-01-01T00:00:00.000Z',
    },
  ])
  assert.equal(store.text(snapshot.requestId), 'Recovered answer')
  assert.equal(
    store.events(snapshot.requestId).filter(event => event.kind === 'text').length,
    1,
    'The failed attempt produced no text and the retry writes the reply once',
  )
  assert.equal(controller.get(snapshot.requestId).status, 'completed')
})

test('RunController does not retry after visible text is emitted', async t => {
  const store = createMemoryRunStore()
  const runtime = runtimeWith(async (_input, sink) => {
    await sink.emit({
      kind: 'text',
      part: 'reply',
      text: 'Partial answer'.repeat(300),
    })
    return {
      status: 'failed',
      usage: { modelCalls: 1 },
      error: {
        category: 'provider-network',
        code: 'PROVIDER_NETWORK',
        retryable: true,
        detail: { httpStatus: 503, errorType: 'network_error', retryable: true },
      },
    }
  })
  const controller = new RunController({ store, runtime, providers, retryDelayMs: 0 })
  t.after(() => controller.close())

  const snapshot = await controller.start(plan(owner))
  await waitFor(() => controller.get(snapshot.requestId).status === 'failed')

  assert.equal(runtime.calls.length, 1)
  assert.equal(
    store.events(snapshot.requestId).some(event => event.kind === 'notice'),
    false,
  )
  assert.equal(controller.get(snapshot.requestId).errorCode, 'PROVIDER_NETWORK')
  assert.deepEqual(controller.get(snapshot.requestId).errorDetail, {
    httpStatus: 503,
    errorType: 'network_error',
    retryable: true,
  })
})

test('RunController does not retry after a Host tool call or an approval step', async t => {
  const store = createMemoryRunStore()
  const tools = {
    context: 'tools-context',
    manifest: 'tools-manifest',
    schemas: [toolSchema('read')],
    executor: {
      async execute() {
        return { isError: false, content: [{ type: 'text', text: 'read result' }] }
      },
    },
  }
  const runtime = runtimeWith(async input => {
    await input.tools.call('read', { path: 'notes.md' })
    return {
      status: 'failed',
      usage: { modelCalls: 1 },
      error: { category: 'provider-network', code: 'PROVIDER_NETWORK', retryable: true },
    }
  })
  const controller = new RunController({ store, runtime, providers, retryDelayMs: 0 })
  t.after(() => controller.close())

  const snapshot = await controller.start(
    plan(owner, {
      contributions: [
        {
          name: 'fixture-tools',
          async contribute() {
            return { tools }
          },
        },
      ],
    }),
  )
  await waitFor(() => controller.get(snapshot.requestId).status === 'failed')

  assert.equal(runtime.calls.length, 1)
  assert.equal(
    store.events(snapshot.requestId).some(event => event.kind === 'notice'),
    false,
  )
  assert.equal(controller.get(snapshot.requestId).errorCode, 'PROVIDER_NETWORK')
})

test('RunController does not retry after an approval step is created', async t => {
  const store = createMemoryRunStore()
  const tools = {
    context: 'tools-context',
    manifest: 'tools-manifest',
    schemas: [toolSchema('ask')],
    executor: {
      async execute(_name, _args, context) {
        const allowed = await context.approve({
          key: 'read:outside',
          operation: 'read-file',
          target: 'C:/outside.txt',
          reason: 'outside the project folder',
        })
        return { isError: !allowed, content: [{ type: 'text', text: String(allowed) }] }
      },
    },
  }
  let active
  const runtime = runtimeWith(async input => {
    input.onApprovalWait(waiting => {
      if (!waiting) return
      const pending = active.get(input.requestId).pendingApproval
      active.decide(input.requestId, pending.approvalId, 'allow-once')
    })
    await input.tools.call('ask', {})
    return {
      status: 'failed',
      usage: { modelCalls: 1 },
      error: { category: 'provider-network', code: 'PROVIDER_NETWORK', retryable: true },
    }
  })
  active = new RunController({ store, runtime, providers, hasTools: true, retryDelayMs: 0 })
  t.after(() => active.close())

  const snapshot = await active.start(
    plan(owner, {
      contributions: [
        {
          name: 'fixture-tools',
          async contribute() {
            return { tools }
          },
        },
      ],
    }),
  )
  await waitFor(() => active.get(snapshot.requestId).status === 'failed')

  assert.equal(runtime.calls.length, 1)
  assert.equal(
    store.events(snapshot.requestId).some(event => event.kind === 'notice'),
    false,
  )
  assert.equal(active.get(snapshot.requestId).errorCode, 'PROVIDER_NETWORK')
})

test('RunController budget pause commits a runtime result that provides commit', async t => {
  const store = createMemoryRunStore()
  let committedStatus
  const runtime = runtimeWith(async (input, sink) => {
    sink.usage({ modelCalls: 3 })
    return {
      status: 'completed',
      usage: { modelCalls: 3 },
      commit() {
        committedStatus = store.get(input.requestId).status
      },
    }
  })
  const controller = new RunController({ store, runtime, providers, budget: { modelCalls: 2 } })
  t.after(() => controller.close())

  const snapshot = await controller.start(plan(owner))
  await waitFor(() => controller.get(snapshot.requestId).status === 'paused')

  assert.equal(controller.get(snapshot.requestId).stopReason, 'budget-exceeded')
  assert.equal(committedStatus, 'paused')
  assert.equal(store.activeFor(owner), undefined)
})

test('RunController accumulates usage across retry attempts and enforces the budget on the cumulative total', async t => {
  const store = createMemoryRunStore()
  let attempts = 0
  const runtime = runtimeWith(async (_input, sink) => {
    attempts += 1
    if (attempts === 1) {
      sink.usage({ modelCalls: 2, inputTokens: 100, outputTokens: 40 })
      return {
        status: 'failed',
        usage: { modelCalls: 2, inputTokens: 100, outputTokens: 40 },
        error: { category: 'provider-rate-limit', code: 'PROVIDER_RATE_LIMIT', retryable: true },
      }
    }
    sink.usage({ modelCalls: 1, inputTokens: 60, outputTokens: 20 })
    return { status: 'completed', usage: { modelCalls: 1, inputTokens: 60, outputTokens: 20 } }
  })
  const controller = new RunController({ store, runtime, providers, retryDelayMs: 0 })
  t.after(() => controller.close())

  const snapshot = await controller.start(plan(owner))
  await waitFor(() => controller.get(snapshot.requestId).status === 'completed')

  assert.equal(runtime.calls.length, 2)
  assert.deepEqual(controller.get(snapshot.requestId).usage, {
    modelCalls: 3,
    inputTokens: 160,
    outputTokens: 60,
  })
  const usageEvents = store.events(snapshot.requestId).filter(event => event.kind === 'usage')
  assert.deepEqual(usageEvents.at(-1).usage, {
    modelCalls: 3,
    inputTokens: 160,
    outputTokens: 60,
    contextWindow: 200000,
  })
})

test('RunController budget triggers across cumulative retry usage and pauses the run', async t => {
  const store = createMemoryRunStore()
  let attempts = 0
  const runtime = runtimeWith(async (input, sink) => {
    attempts += 1
    if (attempts === 1) {
      sink.usage({ modelCalls: 2 })
      return {
        status: 'failed',
        usage: { modelCalls: 2 },
        error: { category: 'provider-rate-limit', code: 'PROVIDER_RATE_LIMIT', retryable: true },
      }
    }
    sink.usage({ modelCalls: 2 })
    return input.signal.aborted
      ? { status: 'failed', usage: { modelCalls: 2 }, error: { category: 'stopped', code: 'STOPPED' } }
      : { status: 'completed', usage: { modelCalls: 2 } }
  })
  const controller = new RunController({
    store,
    runtime,
    providers,
    retryDelayMs: 0,
    budget: { modelCalls: 3 },
  })
  t.after(() => controller.close())

  const snapshot = await controller.start(plan(owner))
  await waitFor(() => controller.get(snapshot.requestId).status === 'paused')

  assert.equal(runtime.calls.length, 2)
  const saved = controller.get(snapshot.requestId)
  assert.equal(saved.stopReason, 'budget-exceeded')
  assert.equal(saved.usage.modelCalls, 4)
  const usageEvents = store.events(snapshot.requestId).filter(event => event.kind === 'usage')
  assert.equal(usageEvents.at(-1).usage.modelCalls, 4)
})

test('RunController stops during retry backoff without calling the runtime again', async t => {
  const store = createMemoryRunStore()
  const runtime = runtimeWith(async () => ({
    status: 'failed',
    usage: { modelCalls: 1 },
    error: { category: 'provider-rate-limit', code: 'PROVIDER_RATE_LIMIT', retryable: true },
  }))
  const controller = new RunController({ store, runtime, providers, retryDelayMs: 60000 })
  t.after(() => controller.close())

  const snapshot = await controller.start(plan(owner))
  await waitFor(() => store.events(snapshot.requestId).some(event => event.kind === 'notice'))
  assert.equal(store.events(snapshot.requestId).find(event => event.kind === 'notice').detail.delayMs, 60000)

  const stopped = controller.stop(snapshot.requestId)
  assert.equal(stopped.status, 'stopped')
  await controller.close()
  assert.equal(runtime.calls.length, 1, 'The backoff abort ends the run before a second runtime attempt')
  assert.equal(controller.get(snapshot.requestId).status, 'stopped')
})

test('RunController pauses with budget-exceeded instead of STOPPED when the budget aborts a run', async t => {
  const store = createMemoryRunStore()
  let abortedWhenChecked
  const runtime = runtimeWith(async (input, sink) => {
    sink.usage({ modelCalls: 3, inputTokens: 20, outputTokens: 10 })
    abortedWhenChecked = input.signal.aborted
    return {
      status: 'failed',
      usage: { modelCalls: 3 },
      error: { category: 'stopped', code: 'STOPPED' },
    }
  })
  const controller = new RunController({ store, runtime, providers, budget: { modelCalls: 2 } })
  t.after(() => controller.close())

  const snapshot = await controller.start(plan(owner))
  await waitFor(() => controller.get(snapshot.requestId).status === 'paused')

  const saved = controller.get(snapshot.requestId)
  assert.equal(abortedWhenChecked, true)
  assert.equal(saved.status, 'paused')
  assert.equal(saved.stopReason, 'budget-exceeded')
  assert.equal(saved.errorCode, undefined)
  assert.equal(saved.usage.modelCalls, 3)
  const usageEvents = store.events(snapshot.requestId).filter(event => event.kind === 'usage')
  assert.deepEqual(
    usageEvents.map(event => event.usage),
    [{ modelCalls: 3, inputTokens: 20, outputTokens: 10, contextWindow: 200000 }],
  )
  assert.equal(store.activeFor(owner), undefined)
})

test('RunController usage events deduplicate identical totals and carry the context window', async t => {
  const store = createMemoryRunStore()
  const runtime = runtimeWith(async (_input, sink) => {
    sink.usage({ modelCalls: 1, inputTokens: 10 })
    sink.usage({ modelCalls: 1, inputTokens: 10 })
    sink.usage({ modelCalls: 2, inputTokens: 30, outputTokens: 5 })
    return { status: 'completed', usage: { modelCalls: 2, inputTokens: 30, outputTokens: 5 } }
  })
  const controller = new RunController({ store, runtime, providers })
  t.after(() => controller.close())

  const snapshot = await controller.start(plan(owner))
  await waitFor(() => controller.get(snapshot.requestId).status === 'completed')

  assert.deepEqual(
    store
      .events(snapshot.requestId)
      .filter(event => event.kind === 'usage')
      .map(event => event.usage),
    [
      { modelCalls: 1, inputTokens: 10, contextWindow: 200000 },
      { modelCalls: 2, inputTokens: 30, outputTokens: 5, contextWindow: 200000 },
    ],
  )
  assert.equal(controller.get(snapshot.requestId).usage.modelCalls, 2)
})

test('RunController persists paused step-limit, commits the native session and releases the active slot', async t => {
  const store = createMemoryRunStore()
  let commitStatus
  let commitStopReason
  const runtime = runtimeWith(async input => ({
    status: 'paused',
    reason: 'step-limit',
    usage: { modelCalls: 4, inputTokens: 200, outputTokens: 80 },
    commit() {
      commitStatus = store.get(input.requestId).status
      commitStopReason = store.get(input.requestId).stopReason
    },
  }))
  const controller = new RunController({ store, runtime, providers })
  t.after(() => controller.close())

  const snapshot = await controller.start(plan(owner))
  await waitFor(() => controller.get(snapshot.requestId).status === 'paused')

  const saved = controller.get(snapshot.requestId)
  assert.equal(saved.status, 'paused')
  assert.equal(saved.stopReason, 'step-limit')
  assert.equal(saved.errorCode, undefined)
  assert.deepEqual(saved.usage, { modelCalls: 4, inputTokens: 200, outputTokens: 80 })
  assert.equal(commitStatus, 'paused')
  assert.equal(commitStopReason, 'step-limit')
  assert.equal(store.activeFor(owner), undefined)

  const next = await controller.start(plan(owner))
  await waitFor(() => controller.get(next.requestId).status === 'paused')
  assert.notEqual(next.requestId, snapshot.requestId)
})

test('RunController stops a tool-calling loop with TOOL_LOOP_WARNING and TOOL_LOOP_HALTED', async t => {
  const store = createMemoryRunStore()
  let executions = 0
  const tools = {
    context: 'tools-context',
    manifest: 'tools-manifest',
    schemas: [toolSchema('read')],
    executor: {
      async execute() {
        executions += 1
        return { isError: true, content: [{ type: 'text', text: 'missing file' }] }
      },
    },
  }
  const runtime = runtimeWith(async input => {
    for (let index = 0; index < 8; index += 1) {
      await input.tools.call('read', { path: 'missing.txt' })
      if (input.signal.aborted) break
    }
    return { status: 'completed', usage: { modelCalls: 1 } }
  })
  const controller = new RunController({ store, runtime, providers })
  t.after(() => controller.close())

  const snapshot = await controller.start(
    plan(owner, {
      contributions: [
        {
          name: 'fixture-tools',
          async contribute() {
            return { tools }
          },
        },
      ],
    }),
  )
  await waitFor(() => controller.get(snapshot.requestId).status === 'failed')

  assert.equal(executions, 8)
  assert.equal(controller.get(snapshot.requestId).errorCode, 'TOOL_LOOP_HALTED')
  const warnings = store
    .events(snapshot.requestId)
    .filter(event => event.kind === 'notice' && event.code === 'TOOL_LOOP_WARNING')
  assert.ok(warnings.some(event => event.detail.tool === 'read' && event.detail.count === 4))
  assert.equal(store.activeFor(owner), undefined)
})

test('RunController persists rich redacted tool activities with timestamps, summary and previews', async t => {
  const store = createMemoryRunStore()
  const tools = {
    context: 'tools-context',
    manifest: 'tools-manifest',
    schemas: [toolSchema('read')],
    executor: {
      async execute() {
        return {
          isError: false,
          content: [{ type: 'text', text: 'content sk-secret-value-123456 and Bearer abcdefghijkl' }],
        }
      },
    },
  }
  const runtime = runtimeWith(async input => {
    await input.tools.call('read', {
      path: 'notes.md',
      nested: { authorization: 'Bearer hidden-value-123' },
    })
    return { status: 'completed', usage: { modelCalls: 1 } }
  })
  const controller = new RunController({ store, runtime, providers })
  t.after(() => controller.close())

  const snapshot = await controller.start(
    plan(owner, {
      contributions: [
        {
          name: 'fixture-tools',
          async contribute() {
            return { tools }
          },
        },
      ],
    }),
  )
  await waitFor(() => controller.get(snapshot.requestId).status === 'completed')

  const activities = store.events(snapshot.requestId).filter(event => event.kind === 'activity')
  assert.equal(activities.length, 2)
  const [running, completed] = activities
  assert.equal(running.status, 'running')
  assert.equal(typeof running.startedAt, 'string')
  assert.equal(running.summary, 'notes.md')
  assert.ok(running.inputPreview.includes('notes.md'))
  assert.equal(running.inputPreview.includes('hidden-value-123'), false)
  assert.ok(running.inputPreview.includes('[REDACTED]'))
  assert.equal(completed.status, 'completed')
  assert.equal(typeof completed.endedAt, 'string')
  assert.equal(completed.summary, 'notes.md')
  assert.ok(completed.inputPreview.includes('notes.md'))
  assert.ok(completed.outputPreview.includes('[REDACTED]'))
  assert.equal(completed.outputPreview.includes('sk-secret-value-123456'), false)
  assert.equal(completed.outputPreview.includes('abcdefghijkl'), false)
})

test('RunController tool previews redact Tavily keys, token assignments and live integration secrets', async t => {
  const store = createMemoryRunStore()
  const liveSecret = 'live-tavily-secret-xyz'
  const tools = {
    context: 'tools-context',
    manifest: 'tools-manifest',
    schemas: [toolSchema('read')],
    executor: {
      async execute() {
        return {
          isError: false,
          content: [{ type: 'text', text: 'tvly-secret-123 token=abc123 live-tavily-secret-xyz' }],
        }
      },
    },
  }
  const runtime = runtimeWith(async input => {
    await input.tools.call('read', { path: 'notes.md', token: 'abc123' })
    return { status: 'completed', usage: { modelCalls: 1 } }
  })
  const controller = new RunController({ store, runtime, providers, secrets: () => [liveSecret] })
  t.after(() => controller.close())

  const snapshot = await controller.start(
    plan(owner, {
      contributions: [
        {
          name: 'fixture-tools',
          async contribute() {
            return { tools }
          },
        },
      ],
    }),
  )
  await waitFor(() => controller.get(snapshot.requestId).status === 'completed')

  const activities = store.events(snapshot.requestId).filter(event => event.kind === 'activity')
  const completed = activities.find(event => event.status === 'completed')
  assert.ok(completed)
  assert.equal(completed.inputPreview.includes('abc123'), false)
  assert.equal(completed.outputPreview.includes('tvly-secret-123'), false)
  assert.equal(completed.outputPreview.includes('abc123'), false)
  assert.equal(completed.outputPreview.includes(liveSecret), false)
  assert.ok(completed.outputPreview.includes('[REDACTED]'))
})

test('POST /api/requests/:requestId/continue resumes a paused request and refuses other requests', async t => {
  const store = createMemoryRunStore()
  let pausedFirst = true
  const grantsSeen = []
  const runtime = runtimeWith(async () => {
    if (pausedFirst) {
      pausedFirst = false
      return { status: 'paused', reason: 'step-limit', usage: { modelCalls: 2 } }
    }
    return { status: 'completed', usage: { modelCalls: 1 } }
  })
  const controller = new RunController({
    store,
    runtime,
    providers,
    contributions: [
      {
        name: 'capture-grants',
        async contribute(context) {
          grantsSeen.push(context.grants)
          return {}
        },
      },
    ],
  })
  t.after(() => controller.close())
  const chats = memoryChats({ 'chat-1': { info: { selection } } })
  const { service } = createRequestService({ chats, controller })
  const host = await startLoopback(t, [context => createChatRequestRoutes(service, 5, context.streams)])

  const paused = await controller.start(plan(owner))
  await waitFor(() => controller.get(paused.requestId).status === 'paused')
  grantsSeen.length = 0

  const continued = await host.request('POST', `/api/requests/${paused.requestId}/continue`)
  assert.equal(continued.status, 202)
  assert.equal(continued.body.status, 'active')
  assert.notEqual(continued.body.requestId, paused.requestId)
  assert.equal(continued.body.sessionId, 'chat-1')
  await waitFor(() => controller.get(continued.body.requestId).status === 'completed')
  assert.equal(store.admitCalls.at(-1).input, 'Continue from where you paused.')
  assert.deepEqual(store.admitCalls.at(-1).selection, selection)
  assert.equal(runtime.calls.at(-1).stepLimit, 8)
  assert.deepEqual(grantsSeen.at(-1), {
    publicResearch: false,
    sourceKinds: ['workspace-files', 'attachments', 'research'],
  })

  const notPaused = await host.request('POST', `/api/requests/${continued.body.requestId}/continue`)
  assert.equal(notPaused.status, 409)
  assert.equal(notPaused.body.error.code, 'REQUEST_NOT_PAUSED')

  const missing = await host.request('POST', '/api/requests/req-missing/continue')
  assert.equal(missing.status, 404)
  assert.equal(missing.body.error.code, 'REQUEST_NOT_FOUND')
})

test('POST /api/requests/:requestId/continue refuses a paused request superseded by a newer request', async t => {
  const store = createMemoryRunStore()
  const runtime = runtimeWith(async () => ({ status: 'paused', reason: 'step-limit', usage: { modelCalls: 1 } }))
  const controller = new RunController({ store, runtime, providers })
  t.after(() => controller.close())
  const chats = memoryChats({ 'chat-1': { info: { selection } } })
  const { service } = createRequestService({ chats, controller })
  const host = await startLoopback(t, [context => createChatRequestRoutes(service, 5, context.streams)])

  const oldPaused = await controller.start(plan(owner))
  await waitFor(() => controller.get(oldPaused.requestId).status === 'paused')
  const newer = await controller.start(plan(owner))
  await waitFor(() => controller.get(newer.requestId).status === 'paused')
  assert.notEqual(newer.requestId, oldPaused.requestId)

  const stale = await host.request('POST', `/api/requests/${oldPaused.requestId}/continue`)
  assert.equal(stale.status, 409)
  assert.equal(stale.body.error.code, 'REQUEST_NOT_PAUSED')
  assert.equal(store.admitCalls.length, 2)
})

test('POST /api/sessions/:sessionId/compact summarizes an idle chat and rejects a busy chat', async t => {
  const store = createMemoryRunStore()
  let releaseBusy
  const busyGate = new Promise(resolve => {
    releaseBusy = resolve
  })
  let holdBusy = false
  const runtimeInputs = []
  const runtime = runtimeWith(async input => {
    runtimeInputs.push(input)
    if (holdBusy) {
      await busyGate
      return {
        status: 'failed',
        usage: { modelCalls: 0 },
        error: { category: 'stopped', code: 'STOPPED' },
      }
    }
    return { status: 'completed', usage: { modelCalls: 1 } }
  })
  const controller = new RunController({
    store,
    runtime,
    providers,
    contributions: [createConversationContribution(id => chats.read(id))],
  })
  t.after(async () => {
    releaseBusy()
    await controller.close()
  })
  const chats = memoryChats({
    'chat-idle': {
      info: { selection },
      messages: [
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi' },
      ],
    },
    'chat-busy': {
      info: { selection },
      messages: [{ role: 'user', content: 'Working' }],
    },
  })
  const { service } = createRequestService({ chats, controller })
  const host = await startLoopback(t, [context => createChatRequestRoutes(service, 5, context.streams)])

  const compacted = await host.request('POST', '/api/sessions/chat-idle/compact')
  assert.equal(compacted.status, 200)
  assert.deepEqual(compacted.body, { compacted: true, requestId: compacted.body.requestId })
  assert.equal(controller.get(compacted.body.requestId).status, 'completed')
  assert.ok(
    store
      .events(compacted.body.requestId)
      .some(event => event.kind === 'notice' && event.code === 'CONVERSATION_SUMMARIZED'),
  )
  assert.match(runtimeInputs.at(-1).instructions.join('\n'), /summar/i)
  assert.equal(runtimeInputs.at(-1).stepLimit, 1)

  holdBusy = true
  const busy = await controller.start(plan({ kind: 'chat', id: 'chat-busy' }))
  await waitFor(() => runtimeInputs.length === 2)
  const admitsBefore = store.admitCalls.length
  const rejected = await host.request('POST', '/api/sessions/chat-busy/compact')
  assert.equal(rejected.status, 409)
  assert.equal(rejected.body.error.code, 'SESSION_BUSY')
  assert.equal(store.admitCalls.length, admitsBefore)
  assert.equal(controller.get(busy.requestId).status, 'active')
})

test('compact validates chat existence, history and model selection', async t => {
  const store = createMemoryRunStore()
  const runtime = runtimeWith(async () => ({ status: 'completed', usage: { modelCalls: 1 } }))
  const controller = new RunController({ store, runtime, providers })
  t.after(() => controller.close())
  const chats = memoryChats({
    'chat-empty': { info: { selection }, messages: [] },
    'chat-no-model': { info: {}, messages: [{ role: 'user', content: 'Hello' }] },
    'chat-corrupt': { info: { selection }, messages: [], corrupt: true },
  })
  const { service } = createRequestService({ chats, controller })
  const host = await startLoopback(t, [context => createChatRequestRoutes(service, 5, context.streams)])

  const empty = await host.request('POST', '/api/sessions/chat-empty/compact')
  assert.equal(empty.status, 400)
  assert.equal(empty.body.error.code, 'REQUEST_EMPTY')

  const noModel = await host.request('POST', '/api/sessions/chat-no-model/compact')
  assert.equal(noModel.status, 400)
  assert.equal(noModel.body.error.code, 'MODEL_NOT_SELECTED')

  const missing = await host.request('POST', '/api/sessions/chat-missing/compact')
  assert.equal(missing.status, 404)
  assert.equal(missing.body.error.code, 'SESSION_NOT_FOUND')

  const corrupt = await host.request('POST', '/api/sessions/chat-corrupt/compact')
  assert.equal(corrupt.status, 409)
  assert.equal(corrupt.body.error.code, 'CHAT_UNREADABLE')
  assert.equal(store.admitCalls.length, 0)
})

test('POST /api/sessions/:sessionId/compact rejects a paused or stopped compact run instead of returning compacted', async t => {
  const store = createMemoryRunStore()
  let mode = 'paused'
  const runtime = runtimeWith(async input => {
    if (mode === 'paused') return { status: 'paused', reason: 'budget-exceeded', usage: { modelCalls: 1 } }
    await new Promise(resolve => {
      if (input.signal.aborted) {
        resolve()
        return
      }
      input.signal.addEventListener('abort', resolve, { once: true })
    })
    return { status: 'failed', usage: { modelCalls: 1 }, error: { category: 'stopped', code: 'STOPPED' } }
  })
  const controller = new RunController({ store, runtime, providers })
  t.after(() => controller.close())
  const chats = memoryChats({
    'chat-paused': {
      info: { selection },
      messages: [
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi' },
      ],
    },
    'chat-stopped': {
      info: { selection },
      messages: [
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi' },
      ],
    },
  })
  const { service } = createRequestService({ chats, controller })
  const host = await startLoopback(t, [context => createChatRequestRoutes(service, 5, context.streams)])

  const paused = await host.request('POST', '/api/sessions/chat-paused/compact')
  assert.equal(paused.status, 409)
  assert.equal(paused.body.error.code, 'REQUEST_NOT_COMPLETED')

  mode = 'stopped'
  const pending = host.request('POST', '/api/sessions/chat-stopped/compact')
  await waitFor(() => store.activeFor({ kind: 'chat', id: 'chat-stopped' }) !== undefined)
  controller.stop(store.activeFor({ kind: 'chat', id: 'chat-stopped' }))
  const stopped = await pending
  assert.equal(stopped.status, 409)
  assert.equal(stopped.body.error.code, 'REQUEST_NOT_COMPLETED')
})

test('POST /api/requests/:requestId/continue delegates a paused generation request to its continuation plan', async t => {
  const store = createMemoryRunStore()
  let pausedFirst = true
  const runtime = runtimeWith(async () => {
    if (pausedFirst) {
      pausedFirst = false
      return { status: 'paused', reason: 'step-limit', usage: { modelCalls: 1 } }
    }
    return { status: 'completed', usage: { modelCalls: 1 } }
  })
  const controller = new RunController({ store, runtime, providers })
  t.after(() => controller.close())
  const chats = memoryChats({ 'chat-1': { info: { selection } } })
  const seen = []
  const { service } = createRequestService({
    chats,
    controller,
    extra: {
      continueGeneration: async (sessionId, requestId, selected) => {
        seen.push({ sessionId, requestId, selected })
        return {
          plan: {
            owner: { kind: 'chat', id: sessionId },
            input: 'Continue the generation.',
            selection: selected,
            grants: { publicResearch: false, sourceKinds: [] },
            stepLimit: 'none',
            contributions: [],
          },
        }
      },
    },
  })
  const host = await startLoopback(t, [context => createChatRequestRoutes(service, 5, context.streams)])

  const paused = await controller.start(plan(owner))
  await waitFor(() => controller.get(paused.requestId).status === 'paused')
  const continued = await host.request('POST', `/api/requests/${paused.requestId}/continue`)
  assert.equal(continued.status, 202, JSON.stringify(continued.body))
  assert.deepEqual(seen, [{ sessionId: 'chat-1', requestId: paused.requestId, selected: selection }])
  await waitFor(() => controller.get(continued.body.requestId).status === 'completed')
  assert.equal(store.admitCalls.at(-1).input, 'Continue the generation.')
  assert.equal(runtime.calls.at(-1).stepLimit, 'none')
})

test('ChatService.create remembers an explicit selection for a later chat without a selection', async () => {
  let lastSelection
  let counter = 0
  const sessions = new Map()
  const store = {
    async getInfo(id) {
      return sessions.get(id)
    },
    async read() {
      return []
    },
    async chats() {
      return [...sessions.values()].map(entry => ({ ...entry, messageCount: 0, title: '', readable: true }))
    },
    async list() {
      return []
    },
    async create(workspaceId, selection) {
      counter += 1
      const sessionId = `chat-${counter}`
      sessions.set(sessionId, {
        sessionId,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        workspaceId,
        ...(selection ? { selection } : {}),
      })
      return { sessionId }
    },
    async select() {},
    async search() {
      return []
    },
    async moveToDefault() {},
  }
  const service = new ChatService(
    store,
    { activeFor: () => undefined, activities: () => [], list: () => [] },
    { selectedId: () => 'default' },
    {
      lastSelection: () => lastSelection,
      selectable: value => !!value && value.provider === 'fixture',
      rememberSelection: value => {
        lastSelection = value
      },
    },
    { hasSlides: () => false, hasDraft: () => false },
  )
  const model = { provider: 'fixture', model: 'model-b' }
  const first = await service.create(model)
  assert.deepEqual(first.selection, model)
  const second = await service.create()
  assert.deepEqual(second.selection, model)
})

test('POST /api/settings/runtime/check calls rescan and returns updated runtime availability', async t => {
  let rescanCalls = 0
  let available = false
  const settings = new SettingsService(
    {},
    {
      providers: {
        selectable: () => true,
        providerSettings: () => [],
        version: () => 0,
        persistentKeys: true,
        builtIns: [],
      },
      readResearch: () => ({ provider: 'tavily', configured: false, environmentKey: false, freeOnly: true }),
      runtimeAvailability: async () => ({ available: true }),
      rescanRuntime: async () => {
        rescanCalls += 1
        return available ? { available: true } : { available: false, code: 'RUNTIME_UNAVAILABLE' }
      },
    },
  )
  const host = await startLoopback(t, [createSettingsRoutes(settings)])

  const unavailable = await host.request('POST', '/api/settings/runtime/check')
  assert.equal(unavailable.status, 200)
  assert.deepEqual(unavailable.body, {
    runtime: { available: false, reason: 'RUNTIME_UNAVAILABLE' },
    runtimes: [],
  })
  assert.equal(rescanCalls, 1)

  available = true
  const ready = await host.request('POST', '/api/settings/runtime/check')
  assert.equal(ready.status, 200)
  assert.deepEqual(ready.body, { runtime: { available: true }, runtimes: [] })
  assert.equal(rescanCalls, 2)
})

test('RunController resolves runtime from RuntimeRegistry and throws RUNTIME_UNAVAILABLE for unknown runtimeId', async t => {
  const store = createMemoryRunStore()
  const runtime = runtimeWith()
  const controller = new RunController({
    store,
    runtimes: {
      defaultId: 'fixture',
      get: id => (id === 'fixture' || id === undefined ? runtime : undefined),
      list: () => [runtime],
    },
    providers,
  })
  t.after(() => controller.close())

  const started = await controller.start(plan(owner, { selection: { ...selection, runtimeId: 'fixture' } }))
  await waitFor(() => controller.get(started.requestId).status === 'completed')

  await assert.rejects(
    controller.start(plan(owner, { selection: { ...selection, runtimeId: 'missing' } })),
    error => error instanceof RunFailure && error.code === 'RUNTIME_UNAVAILABLE',
  )
  assert.equal(store.admitCalls.length, 1)
})

test('RunController failed result persists usage and redacted-preview bounds stay within contract limits', async t => {
  const store = createMemoryRunStore()
  const tools = {
    context: 'tools-context',
    manifest: 'tools-manifest',
    schemas: [toolSchema('read')],
    executor: {
      async execute() {
        return {
          isError: true,
          content: [{ type: 'text', text: `failed ${'x'.repeat(10000)}` }],
        }
      },
    },
  }
  const runtime = runtimeWith(async input => {
    await input.tools.call('read', {
      path: 'p'.repeat(5000),
      extra: 'y'.repeat(5000),
    })
    return {
      status: 'failed',
      usage: { modelCalls: 1, inputTokens: 3, outputTokens: 2 },
      error: {
        category: 'provider-other',
        code: 'PROVIDER_HTTP',
        detail: { httpStatus: 500, errorType: 'server_error', retryable: false },
      },
    }
  })
  const controller = new RunController({ store, runtime, providers })
  t.after(() => controller.close())

  const snapshot = await controller.start(
    plan(owner, {
      contributions: [
        {
          name: 'fixture-tools',
          async contribute() {
            return { tools }
          },
        },
      ],
    }),
  )
  await waitFor(() => controller.get(snapshot.requestId).status === 'failed')

  const saved = controller.get(snapshot.requestId)
  assert.equal(saved.errorCode, 'PROVIDER_HTTP')
  assert.equal(saved.usage.modelCalls, 1)
  assert.equal(saved.errorDetail.httpStatus, 500)
  const activities = store.events(snapshot.requestId).filter(event => event.kind === 'activity')
  const failed = activities.at(-1)
  assert.equal(failed.status, 'failed')
  assert.ok(failed.summary.length <= 200)
  assert.ok(failed.inputPreview.length <= 2048)
  assert.ok(failed.errorDetail.length <= 4096)
  assert.equal('outputPreview' in failed, false)
})
