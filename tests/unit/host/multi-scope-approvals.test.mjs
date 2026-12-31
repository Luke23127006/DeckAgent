/**
 * Tests: multi-scope approval lifecycle in RunController and SqliteRunStore: allow-chat grants skip repeat pauses,
 * refusal guidance reaches tools and persisted events, auto-read and plan mode gating, link-folder grant failure keeps
 * the approval pending, and session_grants CRUD.
 * Environment: real SQLite `sessions.sqlite` databases in temporary folders, compiled Host modules and in-memory
 * runtime/tool fakes. No network or external process is used.
 * Fault check: removing grant recording, ignoring guidance, skipping plan/auto-read gates, committing approval before
 * recordGrant, or skipping session grant idempotency makes assertions below fail.
 * Run: `node --test tests/unit/host/multi-scope-approvals.test.mjs` or `pnpm test:unit`.
 * Expected values source: Wave 3 Task 02 multi-scope approvals specification.
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { ChatDatabase, SqliteRunStore } from '../../../apps/host/lib/types/db/index.js'
import { RunController } from '../../../apps/host/lib/types/runs/lifecycle/index.js'
import { waitFor } from '../../fixtures/host/wait-for.mjs'

const owner = { kind: 'chat', id: 'chat-1' }

const settings = {
  provider: 'fixture',
  protocol: 'chat-completions',
  baseUrl: 'http://127.0.0.1:9/v1',
  model: 'model-a',
}

const providers = { resolve: async () => settings }

async function openStore(t) {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-multi-approval-'))
  const database = new ChatDatabase(join(dir, 'sessions.sqlite'))
  t.after(async () => {
    database.close()
    await rm(dir, { recursive: true, force: true })
  })
  database.db
    .prepare('INSERT INTO sessions (id, created_at, updated_at) VALUES (?, ?, ?)')
    .run('chat-1', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
  return { database, store: new SqliteRunStore(database) }
}

function schema(name) {
  return {
    name,
    description: `${name} description`,
    inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false },
  }
}

function toolContribution(execute) {
  return [
    {
      name: 'fixture-tools',
      async contribute() {
        return {
          tools: {
            context: 'fixture-context',
            manifest: 'fixture-manifest',
            schemas: [schema('ask')],
            executor: { execute },
          },
        }
      },
    },
  ]
}

function plan(contributions, grants = {}) {
  return {
    owner,
    input: 'question',
    selection: { provider: 'fixture', model: 'model-a' },
    grants: { publicResearch: false, sourceKinds: ['workspace-files'], ...grants },
    stepLimit: 4,
    contributions,
  }
}

function step(overrides = {}) {
  return {
    key: 'a'.repeat(64),
    operation: 'mcp-tool-call',
    target: 'notion/search',
    reason: 'Call an MCP tool',
    metadata: { serverId: 'notion', toolName: 'search', readOnlyHint: true },
    scopeKey: 'mcp:notion:search',
    readOnlyHint: true,
    ...overrides,
  }
}

async function setup(t, config) {
  const { store } = await openStore(t)
  const pauses = []
  const decisions = []
  const noteDecision = value => {
    if (value !== undefined) decisions.push(Promise.resolve(value))
  }
  let controller
  const runtime = {
    name: 'fixture',
    async availability() {
      return { available: true }
    },
    async run(input) {
      input.onApprovalWait(waiting => {
        if (!waiting) return
        pauses.push(true)
        const pending = store.approvals.pending(input.requestId)
        noteDecision(config.onPause?.(controller, input.requestId, pending))
      })
      await input.tools.call('ask', {})
      return { status: 'completed', usage: { modelCalls: 1 } }
    },
  }
  controller = new RunController({
    store,
    runtime,
    providers,
    hasTools: true,
    ...(config.grants ? { grants: config.grants } : {}),
  })
  t.after(() => controller.close())
  const snapshot = await controller.start(plan(config.contributions ?? [], config.planGrants))
  return { controller, store, snapshot, pauses, decisions }
}

test('allow-chat records a grant and a second identical MCP tool call skips the pause', async t => {
  const grantedKeys = new Set()
  const recorded = []
  const outcomes = []
  const grants = {
    isGranted: (_owner, candidate) => grantedKeys.has(`${candidate.operation}\u0000${candidate.scopeKey}`),
    recordGrant: async (_owner, candidate, decision) => {
      recorded.push({ candidate, decision })
      grantedKeys.add(`${candidate.operation}\u0000${candidate.scopeKey}`)
    },
  }
  const { controller, store, snapshot, pauses, decisions } = await setup(t, {
    grants,
    contributions: toolContribution(async (_name, _args, context) => {
      const first = step()
      outcomes.push(await context.approve(first))
      outcomes.push(await context.approve({ ...first }))
      return { isError: false, content: [{ type: 'text', text: outcomes.map(item => item.allowed).join(',') }] }
    }),
    onPause: (active, requestId, pending) => active.decide(requestId, pending.approvalId, { decision: 'allow-chat' }),
  })
  await waitFor(() => controller.get(snapshot.requestId).status === 'completed')
  await Promise.all(decisions)

  assert.equal(pauses.length, 1)
  assert.equal(recorded.length, 1)
  assert.equal(recorded[0].decision, 'allow-chat')
  assert.equal(recorded[0].candidate.scopeKey, 'mcp:notion:search')
  assert.deepEqual(
    outcomes.map(item => item.allowed),
    [true, true],
  )
  const approvalEvents = store.events(snapshot.requestId).filter(event => event.kind === 'approval')
  assert.equal(approvalEvents.at(-1).approval.decisionScope, 'allow-chat')
  assert.equal(approvalEvents.at(-1).approval.metadata.serverId, 'notion')
})

test('refusal guidance reaches the tool outcome and persists on the approval event', async t => {
  const outcomes = []
  const { controller, store, snapshot, decisions } = await setup(t, {
    contributions: toolContribution(async (_name, _args, context) => {
      outcomes.push(await context.approve(step()))
      return { isError: true, content: [{ type: 'text', text: outcomes[0].guidance ?? 'STEP_REFUSED' }] }
    }),
    onPause: (active, requestId, pending) =>
      active.decide(requestId, pending.approvalId, { decision: 'refuse', guidance: 'Use local data only' }),
  })
  await waitFor(() => controller.get(snapshot.requestId).status === 'completed')
  await Promise.all(decisions)

  assert.deepEqual(outcomes, [{ allowed: false, decision: 'refuse', guidance: 'Use local data only' }])
  const refused = store
    .events(snapshot.requestId)
    .find(event => event.kind === 'approval' && event.approval.state === 'refused')
  assert.equal(refused.approval.guidance, 'Use local data only')
  assert.equal(refused.approval.decisionScope, undefined)
})

test('auto-read allows read-file, web-fetch and read-only MCP calls while pausing on a mutating MCP call', async t => {
  const outcomes = []
  const { controller, store, snapshot, pauses, decisions } = await setup(t, {
    planGrants: { permissionMode: 'auto-read' },
    contributions: toolContribution(async (_name, _args, context) => {
      outcomes.push(
        await context.approve(
          step({
            key: 'a'.repeat(64),
            operation: 'read-file',
            target: 'C:/outside/notes.txt',
            reason: 'Read outside the project',
            metadata: { folderPath: 'C:/outside' },
            scopeKey: 'read-file:C:/outside',
            readOnlyHint: true,
          }),
        ),
      )
      outcomes.push(
        await context.approve(
          step({
            key: 'b'.repeat(64),
            operation: 'web-fetch',
            target: 'https://example.com/page',
            reason: 'Fetch a public page',
            metadata: { url: 'https://example.com/page', host: 'example.com' },
            scopeKey: 'web-fetch:example.com',
            readOnlyHint: true,
          }),
        ),
      )
      outcomes.push(await context.approve(step({ key: 'c'.repeat(64) })))
      outcomes.push(
        await context.approve(
          step({
            key: 'd'.repeat(64),
            target: 'notion/write',
            metadata: { serverId: 'notion', toolName: 'write', readOnlyHint: false },
            scopeKey: 'mcp:notion:write',
            readOnlyHint: false,
          }),
        ),
      )
      return { isError: false, content: [{ type: 'text', text: outcomes.map(item => item.allowed).join(',') }] }
    }),
    onPause: (active, requestId, pending) => active.decide(requestId, pending.approvalId, { decision: 'allow-once' }),
  })
  await waitFor(() => controller.get(snapshot.requestId).status === 'completed')
  await Promise.all(decisions)

  assert.equal(pauses.length, 1)
  assert.deepEqual(
    outcomes.map(item => item.allowed),
    [true, true, true, true],
  )
  assert.equal(outcomes[3].decision, 'allow-once')
  const approvalEvents = store.events(snapshot.requestId).filter(event => event.kind === 'approval')
  assert.deepEqual(
    approvalEvents.map(event => event.approval.target),
    ['notion/write', 'notion/write'],
  )
})

test('plan mode denies a mutating MCP tool immediately without pausing even under auto-read', async t => {
  const outcomes = []
  const { controller, store, snapshot, pauses } = await setup(t, {
    planGrants: { mode: 'plan', permissionMode: 'auto-read' },
    contributions: toolContribution(async (_name, _args, context) => {
      outcomes.push(
        await context.approve(
          step({
            key: 'a'.repeat(64),
            operation: 'read-file',
            target: 'C:/outside/notes.txt',
            reason: 'Read outside the project',
            metadata: { folderPath: 'C:/outside' },
            scopeKey: 'read-file:C:/outside',
            readOnlyHint: true,
          }),
        ),
      )
      outcomes.push(
        await context.approve(
          step({
            key: 'b'.repeat(64),
            operation: 'web-fetch',
            target: 'https://example.com/page',
            reason: 'Fetch a public page',
            metadata: { url: 'https://example.com/page', host: 'example.com' },
            scopeKey: 'web-fetch:example.com',
            readOnlyHint: true,
          }),
        ),
      )
      outcomes.push(await context.approve(step({ key: 'c'.repeat(64) })))
      outcomes.push(
        await context.approve(
          step({
            key: 'd'.repeat(64),
            target: 'notion/write',
            metadata: { serverId: 'notion', toolName: 'write', readOnlyHint: false },
            scopeKey: 'mcp:notion:write',
            readOnlyHint: false,
          }),
        ),
      )
      return { isError: false, content: [{ type: 'text', text: outcomes.length.toString() }] }
    }),
  })
  await waitFor(() => controller.get(snapshot.requestId).status === 'completed')

  assert.equal(pauses.length, 0)
  assert.deepEqual(outcomes[3], {
    allowed: false,
    guidance: 'Plan mode is read-only. Mutating tools are blocked.',
  })
  assert.deepEqual(
    outcomes.slice(0, 3).map(item => item.allowed),
    [true, true, true],
  )
  assert.equal(
    store.events(snapshot.requestId).some(event => event.kind === 'approval'),
    false,
  )
})

test('a failing link-folder recordGrant keeps the approval pending and the run waiting for allow-once', async t => {
  const refusal = new Error('folder refused')
  refusal.code = 'WORKSPACE_FOLDER_REFUSED'
  const recorded = []
  const outcomes = []
  const grants = {
    isGranted: () => false,
    recordGrant: async (_owner, candidate, decision) => {
      recorded.push({ candidate, decision })
      throw refusal
    },
  }
  const { controller, store, snapshot, pauses } = await setup(t, {
    grants,
    contributions: toolContribution(async (_name, _args, context) => {
      outcomes.push(
        await context.approve(
          step({
            key: 'e'.repeat(64),
            operation: 'read-file',
            target: 'C:/outside/secret.txt',
            reason: 'Read outside the workspace',
            metadata: { folderPath: 'C:/outside' },
            scopeKey: 'read-file:C:/outside',
            readOnlyHint: true,
          }),
        ),
      )
      return { isError: false, content: [{ type: 'text', text: outcomes[0].allowed ? 'ok' : 'refused' }] }
    }),
  })
  const pendingApproval = await waitFor(() => store.approvals.pending(snapshot.requestId))
  assert.equal(controller.get(snapshot.requestId).status, 'waiting_approval')

  await assert.rejects(
    controller.decide(snapshot.requestId, pendingApproval.approvalId, { decision: 'link-folder' }),
    error => error === refusal,
  )

  assert.equal(recorded.length, 1)
  assert.equal(recorded[0].decision, 'link-folder')
  assert.equal(store.approvals.pending(snapshot.requestId)?.approvalId, pendingApproval.approvalId)
  assert.equal(controller.get(snapshot.requestId).status, 'waiting_approval')
  assert.equal(pauses.length, 1)

  await controller.decide(snapshot.requestId, pendingApproval.approvalId, 'allow-once')
  await waitFor(() => controller.get(snapshot.requestId).status === 'completed')
  assert.equal(outcomes[0].allowed, true)
})

test('approval store persists metadata and decision scope and rejects guidance on allow decisions', async t => {
  const { store } = await openStore(t)
  store.admit({
    requestId: 'req-approval',
    owner,
    input: 'Call search',
    selection: { provider: 'fixture', model: 'model-a' },
  })
  const key = 'b'.repeat(64)
  const created = store.approvals.create('req-approval', step({ key }))
  assert.deepEqual(created.approval.metadata, { serverId: 'notion', toolName: 'search', readOnlyHint: true })
  assert.equal(created.approval.operation, 'mcp-tool-call')
  assert.throws(
    () =>
      store.approvals.decide('req-approval', created.approval.approvalId, {
        decision: 'allow-workspace',
        guidance: 'Not allowed here',
      }),
    error => error.code === 'INVALID_REQUEST',
  )
  assert.equal(store.approvals.pending('req-approval')?.approvalId, created.approval.approvalId)

  const decided = store.approvals.decide('req-approval', created.approval.approvalId, { decision: 'allow-workspace' })
  assert.equal(decided.stepKey, key)
  assert.equal(decided.operation, 'mcp-tool-call')
  assert.equal(decided.metadata.serverId, 'notion')
  assert.equal(decided.approval.state, 'allowed')
  assert.equal(decided.approval.decisionScope, 'allow-workspace')
})

test('session_grants CRUD is idempotent and scoped to a session, operation and scope key', async t => {
  const { store } = await openStore(t)
  assert.deepEqual(store.listSessionGrants('chat-1'), [])

  const first = store.addSessionGrant('chat-1', 'read-file', 'read-file:C:/docs')
  assert.equal(typeof first.id, 'string')
  assert.equal(first.id.length > 0, true)
  assert.equal(first.operation, 'read-file')
  assert.equal(first.scopeKey, 'read-file:C:/docs')
  assert.equal(typeof first.createdAt, 'string')
  assert.equal(store.hasSessionGrant('chat-1', 'read-file', 'read-file:C:/docs'), true)
  assert.equal(store.hasSessionGrant('chat-1', 'read-file', 'read-file:C:/other'), false)

  const repeated = store.addSessionGrant('chat-1', 'read-file', 'read-file:C:/docs')
  assert.equal(repeated.id, first.id)
  assert.deepEqual(
    store.listSessionGrants('chat-1').map(item => item.id),
    [first.id],
  )

  const second = store.addSessionGrant('chat-1', 'web-fetch', 'web-fetch:example.com')
  assert.notEqual(second.id, first.id)
  assert.deepEqual(
    store.listSessionGrants('chat-1').map(item => item.scopeKey),
    ['read-file:C:/docs', 'web-fetch:example.com'],
  )

  assert.equal(store.revokeSessionGrant('chat-1', first.id), true)
  assert.equal(store.revokeSessionGrant('chat-1', first.id), false)
  assert.equal(store.revokeSessionGrant('other-chat', second.id), false)
  assert.equal(store.hasSessionGrant('chat-1', 'read-file', 'read-file:C:/docs'), false)
  assert.deepEqual(
    store.listSessionGrants('chat-1').map(item => item.id),
    [second.id],
  )
})
