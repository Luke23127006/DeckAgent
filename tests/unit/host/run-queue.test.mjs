/**
 * Tests: Task 03 persisted run queue: bounded FIFO enqueue, edit/reorder/remove, auto-drain only after completed,
 * send-now promotion, restart interruption, race-safe claims and queue HTTP routes.
 * Environment: real `node:sqlite` databases, real `RunController` with a controllable fake runtime, and a loopback Host
 * only for the queue route checks. No CLI, provider network or user database runs.
 * Fault checks: allowing queued rows to collide with `requests_one_active`, draining after stopped/failed/paused,
 * dropping queued rows on `interruptActive`, or permitting two claims of one row makes the matching assertion fail.
 * Run: node --test tests/unit/host/run-queue.test.mjs
 * Expected values source: docs/active/feature/wave-2-agent-app/plan/task-03-host-run-queue.md.
 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { ChatDatabase, DatabaseError, SqliteRunStore } from '../../../apps/host/lib/types/db/index.js'
import {
  AttachmentFileStore,
  AttachmentService,
  SqliteAttachmentStore,
  SqliteDraftStore,
} from '../../../apps/host/lib/types/modules/attachments/index.js'
import { AttachmentParser } from '../../../apps/host/lib/types/tools/index.js'
import {
  ChatError,
  ChatRequestService,
  ChatService,
  SqliteChatStore,
  createChatRequestRoutes,
  createConversationContribution,
  mapChatError,
} from '../../../apps/host/lib/types/modules/chats/index.js'
import { startHost } from '../../../apps/host/lib/types/http/start-host.js'
import { RunController } from '../../../apps/host/lib/types/runs/lifecycle/index.js'
import { RunFailure } from '../../../apps/host/lib/types/runs/ports.js'
import { waitFor } from '../../fixtures/host/wait-for.mjs'

const selection = { provider: 'fixture', model: 'model-a' }

function deferred() {
  let resolve = () => {}
  const promise = new Promise(done => {
    resolve = done
  })
  return { promise, resolve }
}

function lastPrompt(input) {
  const resource = input.resources.find(item => item.kind === 'conversation')
  return resource?.messages.at(-1)?.content ?? ''
}

async function openQueueStorage(path, notices = []) {
  const db = new ChatDatabase(path)
  const callback = version => notices.push(version)
  const chats = new SqliteChatStore(db, { onChatsChanged: callback })
  const attachments = new SqliteAttachmentStore(db)
  const runs = new SqliteRunStore(db, {
    onChatsChanged: callback,
    beforeAdmit: input => {
      chats.requireSessionInTx(input.owner.id)
      const ready = attachments.validateReadyInTx(input.owner.id, input.attachmentIds ?? [])
      return chats.admitUserMessageInTx(input.owner.id, input.input, ready, input.markedRegions ?? [])
    },
    afterAdmit: (input, messageSequence) => {
      if (input.attachmentIds?.length)
        attachments.linkToRequestInTx(input.requestId, messageSequence, input.attachmentIds)
    },
    beforeQueuedAdmit: input => {
      chats.requireSessionInTx(input.owner.id)
      const ready = (input.attachmentIds ?? []).map(id => {
        const item = attachments.get(input.owner.id, id)
        if (item.state === 'rejected')
          throw new DatabaseError('ATTACHMENT_REJECTED', 'Remove the rejected attachment before sending')
        if (item.state !== 'ready') throw new DatabaseError('ATTACHMENT_NOT_READY', 'Wait for attachment preparation')
        return item
      })
      return chats.admitUserMessageInTx(input.owner.id, input.input, ready, input.markedRegions ?? [])
    },
    afterQueuedAdmit: (input, messageSequence) => {
      if (input.attachmentIds?.length)
        attachments.linkToRequestInTx(input.requestId, messageSequence, input.attachmentIds)
    },
    afterEnqueue: input => {
      chats.requireSessionInTx(input.owner.id)
      for (const id of input.attachmentIds ?? []) {
        const item = attachments.get(input.owner.id, id)
        if (item.state === 'rejected')
          throw new DatabaseError('ATTACHMENT_REJECTED', 'Remove the rejected attachment before sending')
        if (item.state !== 'ready') throw new DatabaseError('ATTACHMENT_NOT_READY', 'Wait for attachment preparation')
      }
      if (input.attachmentIds?.length) attachments.linkToRequestInTx(input.requestId, undefined, input.attachmentIds)
    },
    onSettle: (owner, status, text) => {
      chats.appendAssistantMessageInTx(owner.id, text, status !== 'completed')
    },
  })
  return { db, chats, attachments, runs, notices }
}

async function createQueueFixture(t, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-run-queue-'))
  const notices = []
  const storage = await openQueueStorage(join(dir, 'sessions.sqlite'), notices)
  const calls = []
  let behavior = async (input, sink) => {
    await sink.emit({ kind: 'text', part: 'answer', text: 'done' })
    return { status: 'completed', usage: { modelCalls: 1 } }
  }
  const runtime = {
    name: 'fixture',
    async availability() {
      return { available: true }
    },
    async run(input, sink) {
      calls.push(input)
      return behavior(input, sink)
    },
  }
  let requests
  const controller = new RunController({
    store: storage.runs,
    enqueue: (input, persist) => persist(input),
    onOwnerIdle: owner => requests?.drainNextQueued(owner.id) ?? Promise.resolve(),
    runtime,
    providers: {
      resolve: async selected => ({ ...selected, protocol: 'chat-completions', baseUrl: 'http://127.0.0.1:9/v1' }),
    },
    contributions: [createConversationContribution(id => storage.chats.read(id))],
  })
  requests = new ChatRequestService({
    chats: storage.chats,
    providers: {
      providerSettings: () => [{ models: ['model-a'] }],
      selectable: value => value.provider === 'fixture' && value.model === 'model-a',
    },
    runs: controller,
    deckPlanner: {
      prepare: async () => {
        throw new Error('unused')
      },
    },
    preflightResearch: async () => {},
    ...(options.discardAttachments ? { discardAttachments: options.discardAttachments } : {}),
  })
  t.after(async () => {
    await controller.close()
    storage.db.close()
    await rm(dir, { recursive: true, force: true })
  })
  const chat = await storage.chats.create('default', selection)
  return {
    dir,
    storage,
    controller,
    requests,
    runtime,
    calls,
    chat,
    notices,
    setBehavior(fn) {
      behavior = fn
    },
  }
}

async function createAttachmentQueueFixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-run-queue-attachments-'))
  const notices = []
  const db = new ChatDatabase(join(dir, 'sessions.sqlite'))
  const callback = version => notices.push(version)
  const chats = new SqliteChatStore(db, { onChatsChanged: callback })
  const attachments = new SqliteAttachmentStore(db)
  const drafts = new SqliteDraftStore(db)
  const files = await AttachmentFileStore.open(join(dir, 'files'), attachments, drafts)
  const parser = new AttachmentParser()
  const inputs = new AttachmentService(chats, attachments, drafts, files, parser, {
    files: 10,
    bytes: 1024 * 1024,
  })
  const runs = new SqliteRunStore(db, {
    onChatsChanged: callback,
    beforeAdmit: input => {
      chats.requireSessionInTx(input.owner.id)
      const ready = attachments.validateReadyInTx(input.owner.id, input.attachmentIds ?? [])
      return chats.admitUserMessageInTx(input.owner.id, input.input, ready, input.markedRegions ?? [])
    },
    afterAdmit: (input, messageSequence) => {
      if (input.attachmentIds?.length)
        attachments.linkToRequestInTx(input.requestId, messageSequence, input.attachmentIds)
    },
    beforeQueuedAdmit: input => {
      chats.requireSessionInTx(input.owner.id)
      const ready = (input.attachmentIds ?? []).map(id => {
        const item = attachments.get(input.owner.id, id)
        if (item.state === 'rejected')
          throw new DatabaseError('ATTACHMENT_REJECTED', 'Remove the rejected attachment before sending')
        if (item.state !== 'ready') throw new DatabaseError('ATTACHMENT_NOT_READY', 'Wait for attachment preparation')
        return item
      })
      return chats.admitUserMessageInTx(input.owner.id, input.input, ready, input.markedRegions ?? [])
    },
    afterQueuedAdmit: (input, messageSequence) => {
      if (input.attachmentIds?.length)
        attachments.linkToRequestInTx(input.requestId, messageSequence, input.attachmentIds)
    },
    afterEnqueue: input => {
      chats.requireSessionInTx(input.owner.id)
      for (const id of input.attachmentIds ?? []) {
        const item = attachments.get(input.owner.id, id)
        if (item.state === 'rejected')
          throw new DatabaseError('ATTACHMENT_REJECTED', 'Remove the rejected attachment before sending')
        if (item.state !== 'ready') throw new DatabaseError('ATTACHMENT_NOT_READY', 'Wait for attachment preparation')
      }
      if (input.attachmentIds?.length) attachments.linkToRequestInTx(input.requestId, undefined, input.attachmentIds)
    },
    onSettle: (owner, status, text) => {
      chats.appendAssistantMessageInTx(owner.id, text, status !== 'completed')
    },
  })
  const calls = []
  let behavior = async (input, sink) => {
    await sink.emit({ kind: 'text', part: 'answer', text: 'done' })
    return { status: 'completed', usage: { modelCalls: 1 } }
  }
  const runtime = {
    name: 'fixture',
    async availability() {
      return { available: true }
    },
    async run(input, sink) {
      calls.push(input)
      return behavior(input, sink)
    },
  }
  let requests
  const controller = new RunController({
    store: runs,
    enqueue: (input, persist) => inputs.admitDraft({ ...input, sessionId: input.owner.id }, () => persist(input)),
    onOwnerIdle: owner => requests?.drainNextQueued(owner.id) ?? Promise.resolve(),
    runtime,
    providers: {
      resolve: async selected => ({ ...selected, protocol: 'chat-completions', baseUrl: 'http://127.0.0.1:9/v1' }),
    },
    contributions: [createConversationContribution(id => chats.read(id))],
  })
  requests = new ChatRequestService({
    chats,
    providers: {
      providerSettings: () => [{ models: ['model-a'] }],
      selectable: value => value.provider === 'fixture' && value.model === 'model-a',
    },
    runs: controller,
    deckPlanner: {
      prepare: async () => {
        throw new Error('unused')
      },
    },
    preflightResearch: async () => {},
    discardAttachments: (sessionId, attachmentIds) => inputs.discardUnsentAttachments(sessionId, attachmentIds),
  })
  t.after(async () => {
    await controller.close()
    await inputs.close()
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  const chat = await chats.create('default', selection)
  const filesRoot = join(await realpath(join(dir, 'files')), 'attachments')
  const uploadReady = async (name, content) => {
    const uploaded = await inputs.upload({
      sessionId: chat.sessionId,
      name,
      bytes: (async function* () {
        yield Buffer.from(content)
      })(),
      signal: new AbortController().signal,
    })
    await waitFor(async () => {
      const draft = await inputs.draft(chat.sessionId)
      return draft.attachments.find(item => item.attachmentId === uploaded.attachment.attachmentId)?.state === 'ready'
    })
    return uploaded.attachment.attachmentId
  }
  const enqueueWithAttachment = async (attachmentId, inputText) => {
    let draft = await inputs.draft(chat.sessionId)
    draft = await inputs.save(chat.sessionId, { text: inputText, expectedRevision: draft.revision })
    return requests.enqueue(chat.sessionId, {
      sessionId: chat.sessionId,
      input: inputText,
      attachmentIds: [attachmentId],
      draftRevision: draft.revision,
    })
  }
  return {
    dir,
    db,
    chats,
    attachments,
    drafts,
    files,
    inputs,
    runs,
    controller,
    requests,
    runtime,
    calls,
    chat,
    notices,
    filesRoot,
    uploadReady,
    enqueueWithAttachment,
    setBehavior(fn) {
      behavior = fn
    },
  }
}

function abortableHold(gate, signal) {
  return Promise.race([
    gate,
    new Promise(resolve => {
      if (signal.aborted) {
        resolve()
        return
      }
      signal.addEventListener('abort', () => resolve(), { once: true })
    }),
  ])
}

test('enqueue saves up to 10 queued turns with ascending order and rejects the 11th with QUEUE_FULL', async t => {
  const fixture = await createQueueFixture(t)
  const { requests, chat, controller, storage, calls } = fixture
  const sessionId = chat.sessionId
  const firstGate = deferred()
  fixture.setBehavior(async (input, sink) => {
    if (calls.length === 1) {
      await abortableHold(firstGate.promise, input.signal)
      if (input.signal.aborted)
        return { status: 'failed', usage: { modelCalls: 1 }, error: { category: 'stopped', code: 'STOPPED' } }
    }
    await sink.emit({ kind: 'text', part: 'answer', text: 'done' })
    return { status: 'completed', usage: { modelCalls: 1 } }
  })

  const active = await requests.submit({ sessionId, input: 'active prompt' })
  await waitFor(() => calls.length === 1)
  const queued = []
  for (let index = 1; index <= 10; index += 1)
    queued.push(await requests.enqueue(sessionId, { sessionId, input: `queued-${index}` }))
  assert.deepEqual(
    queued.map(item => item.queueOrder),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  )
  assert.equal(new Set(queued.map(item => item.requestId)).size, 10)
  assert.equal(controller.get(active.requestId).status, 'active')
  const rows = new DatabaseSync(join(fixture.dir, 'sessions.sqlite'))
  const dbRows = rows
    .prepare(
      "SELECT id, status, queue_order, queued_payload FROM requests WHERE owner_id = ? AND status = 'queued' ORDER BY queue_order",
    )
    .all(sessionId)
  rows.close()
  assert.equal(dbRows.length, 10)
  assert.equal(
    dbRows.every(row => row.status === 'queued'),
    true,
  )
  assert.equal(JSON.parse(String(dbRows[0].queued_payload)).input, 'queued-1')

  await assert.rejects(
    requests.enqueue(sessionId, { sessionId, input: 'queued-11' }),
    error => error instanceof ChatError && error.code === 'QUEUE_FULL',
  )
  assert.equal(storage.runs.queuedCount({ kind: 'chat', id: sessionId }), 10)
  firstGate.resolve()
  await waitFor(() => controller.get(active.requestId).status === 'completed')
})

test('queued turns can be edited, reordered and removed; mismatched reorder IDs are rejected', async t => {
  const fixture = await createQueueFixture(t)
  const { requests, chat, storage, controller } = fixture
  const sessionId = chat.sessionId
  const first = await requests.enqueue(sessionId, { sessionId, input: 'first' })
  const second = await requests.enqueue(sessionId, { sessionId, input: 'second' })
  const third = await requests.enqueue(sessionId, { sessionId, input: 'third' })
  assert.equal((await requests.listQueue(sessionId)).items.length, 3)

  const edited = await requests.updateQueued(sessionId, first.requestId, 'first edited')
  assert.equal(edited.input, 'first edited')
  assert.equal(edited.queueOrder, 1)

  const reordered = await requests.reorderQueue(sessionId, [third.requestId, first.requestId, second.requestId])
  assert.deepEqual(
    reordered.items.map(item => item.requestId),
    [third.requestId, first.requestId, second.requestId],
  )
  assert.deepEqual(
    reordered.items.map(item => item.queueOrder),
    [1, 2, 3],
  )
  const rows = new DatabaseSync(join(fixture.dir, 'sessions.sqlite'))
  const orders = rows
    .prepare("SELECT id, queue_order FROM requests WHERE owner_id = ? AND status = 'queued' ORDER BY queue_order")
    .all(sessionId)
  rows.close()
  assert.deepEqual(
    orders.map(row => [String(row.id), Number(row.queue_order)]),
    [
      [third.requestId, 1],
      [first.requestId, 2],
      [second.requestId, 3],
    ],
  )
  await assert.rejects(
    requests.reorderQueue(sessionId, [third.requestId, first.requestId]),
    error => error instanceof ChatError && error.code === 'INVALID_REQUEST',
  )
  await assert.rejects(
    requests.reorderQueue(sessionId, [third.requestId, first.requestId, second.requestId, 'req-missing']),
    error => error instanceof ChatError && error.code === 'INVALID_REQUEST',
  )
  await assert.rejects(
    requests.reorderQueue(sessionId, [third.requestId, first.requestId, first.requestId]),
    error => error instanceof ChatError && error.code === 'INVALID_REQUEST',
  )

  const chatService = new ChatService(
    storage.chats,
    storage.runs,
    { selectedId: () => 'default', get: async () => ({ id: 'default' }), folders: () => [] },
    { lastSelection: () => undefined, selectable: () => true, rememberSelection: () => {} },
    { hasSlides: () => false, hasDraft: () => false },
  )
  assert.equal((await chatService.list()).find(item => item.sessionId === sessionId).queuedCount, 3)

  assert.deepEqual(await requests.removeQueued(sessionId, first.requestId), {
    deleted: true,
    requestId: first.requestId,
  })
  const remaining = await requests.listQueue(sessionId)
  assert.deepEqual(
    remaining.items.map(item => item.requestId),
    [third.requestId, second.requestId],
  )
  assert.equal((await chatService.list()).find(item => item.sessionId === sessionId).queuedCount, 2)
  await assert.rejects(
    requests.updateQueued(sessionId, first.requestId, 'missing'),
    error => error instanceof ChatError && error.code === 'QUEUED_REQUEST_NOT_FOUND',
  )
  await assert.rejects(
    requests.removeQueued(sessionId, first.requestId),
    error => error instanceof ChatError && error.code === 'QUEUED_REQUEST_NOT_FOUND',
  )
  await assert.rejects(
    requests.sendQueuedNow(sessionId, first.requestId),
    error => error instanceof ChatError && error.code === 'QUEUED_REQUEST_NOT_FOUND',
  )
  assert.equal(controller.listQueued({ kind: 'chat', id: sessionId }).length, 2)
})

test('a completed run auto-drains queued turns in FIFO order with exact user message chronology', async t => {
  const fixture = await createQueueFixture(t)
  const { requests, chat, controller, storage, calls } = fixture
  const sessionId = chat.sessionId
  const firstGate = deferred()
  fixture.setBehavior(async (input, sink) => {
    if (calls.length === 1) {
      await abortableHold(firstGate.promise, input.signal)
      if (input.signal.aborted)
        return { status: 'failed', usage: { modelCalls: 1 }, error: { category: 'stopped', code: 'STOPPED' } }
    }
    await sink.emit({ kind: 'text', part: 'answer', text: `reply ${lastPrompt(input)}` })
    return { status: 'completed', usage: { modelCalls: 1 } }
  })
  const active = await requests.submit({ sessionId, input: 'active prompt' })
  await waitFor(() => calls.length === 1)
  const item1 = await requests.enqueue(sessionId, { sessionId, input: 'queued one' })
  const item2 = await requests.enqueue(sessionId, { sessionId, input: 'queued two' })
  firstGate.resolve()
  await waitFor(() => controller.get(active.requestId).status === 'completed')
  await waitFor(() => controller.get(item1.requestId).status === 'completed')
  await waitFor(() => controller.get(item2.requestId).status === 'completed')
  assert.deepEqual(
    calls.map(input => lastPrompt(input)),
    ['active prompt', 'queued one', 'queued two'],
  )
  const history = await storage.chats.read(sessionId)
  assert.deepEqual(
    history.filter(message => message.role === 'user').map(message => message.content),
    ['active prompt', 'queued one', 'queued two'],
  )
  assert.deepEqual(
    history.filter(message => message.role === 'assistant').map(message => message.content),
    ['reply active prompt', 'reply queued one', 'reply queued two'],
  )
  assert.equal((await requests.listQueue(sessionId)).items.length, 0)
})

test('stopped, failed and paused runs never auto-drain queued turns', async t => {
  for (const mode of ['stopped', 'failed', 'paused']) {
    const fixture = await createQueueFixture(t)
    const { requests, chat, controller, calls } = fixture
    const sessionId = chat.sessionId
    const gate = deferred()
    fixture.setBehavior(async (input, sink) => {
      if (calls.length === 1) {
        await abortableHold(gate.promise, input.signal)
        if (input.signal.aborted || mode === 'stopped')
          return { status: 'failed', usage: { modelCalls: 1 }, error: { category: 'stopped', code: 'STOPPED' } }
        if (mode === 'failed')
          return {
            status: 'failed',
            usage: { modelCalls: 1 },
            error: { category: 'provider-other', code: 'PROVIDER_ERROR' },
          }
        return { status: 'paused', reason: 'step-limit', usage: { modelCalls: 1 } }
      }
      await sink.emit({ kind: 'text', part: 'answer', text: 'must not run' })
      return { status: 'completed', usage: { modelCalls: 1 } }
    })
    const active = await requests.submit({ sessionId, input: `${mode} prompt` })
    await waitFor(() => calls.length === 1)
    const queued = await requests.enqueue(sessionId, { sessionId, input: `after ${mode}` })
    if (mode === 'stopped') controller.stop(active.requestId)
    else gate.resolve()
    await waitFor(() => controller.get(active.requestId).status === mode)
    await new Promise(resolve => setTimeout(resolve, 40))
    assert.equal(calls.length, 1, `${mode} does not start another run`)
    assert.deepEqual(
      controller.listQueued({ kind: 'chat', id: sessionId }).map(item => item.requestId),
      [queued.requestId],
      `${mode} keeps queued turns`,
    )
    assert.equal(controller.get(queued.requestId).status, 'queued')
  }
})

test('send-now promotes item #2, stops the active run and starts the promoted request while item #1 stays queued', async t => {
  const fixture = await createQueueFixture(t)
  const { requests, chat, controller, calls } = fixture
  const sessionId = chat.sessionId
  const gates = [deferred(), deferred()]
  fixture.setBehavior(async (input, sink) => {
    const index = calls.length - 1
    if (index < 2) {
      await abortableHold(gates[index].promise, input.signal)
      if (input.signal.aborted)
        return { status: 'failed', usage: { modelCalls: 1 }, error: { category: 'stopped', code: 'STOPPED' } }
    }
    await sink.emit({ kind: 'text', part: 'answer', text: `reply ${lastPrompt(input)}` })
    return { status: 'completed', usage: { modelCalls: 1 } }
  })
  const active = await requests.submit({ sessionId, input: 'active prompt' })
  await waitFor(() => calls.length === 1)
  const item1 = await requests.enqueue(sessionId, { sessionId, input: 'queued one' })
  const item2 = await requests.enqueue(sessionId, { sessionId, input: 'queued two' })
  await waitFor(() => controller.listQueued({ kind: 'chat', id: sessionId }).length === 2)
  const promoted = await requests.sendQueuedNow(sessionId, item2.requestId)
  assert.equal(promoted.requestId, item2.requestId)
  assert.equal(promoted.sessionId, sessionId)
  assert.equal(promoted.status, 'active')
  assert.equal(controller.get(active.requestId).status, 'stopped')
  assert.deepEqual(
    controller.listQueued({ kind: 'chat', id: sessionId }).map(item => item.requestId),
    [item1.requestId],
  )
  await waitFor(() => calls.length === 2)
  assert.deepEqual(calls.map(input => lastPrompt(input)).slice(0, 2), ['active prompt', 'queued two'])
  gates[1].resolve()
  await waitFor(() => controller.get(item2.requestId).status === 'completed')
  await waitFor(() => controller.get(item1.requestId).status === 'completed')
})

test('restart interruption marks only active runs interrupted and keeps queued payloads intact', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-run-queue-restart-'))
  const path = join(dir, 'sessions.sqlite')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const first = await openQueueStorage(path)
  const chat = await first.chats.create('default', selection)
  const owner = { kind: 'chat', id: chat.sessionId }
  first.runs.admit({ requestId: 'req-before-restart', owner, input: 'active before restart', selection })
  first.runs.enqueue({ requestId: 'req-queued-1', owner, selection, input: 'queued before restart one' })
  first.runs.enqueue({
    requestId: 'req-queued-2',
    owner,
    selection,
    input: 'queued before restart two',
    publicResearch: true,
  })
  assert.equal(first.runs.interruptActive(), 1)
  assert.equal(first.runs.get('req-before-restart').status, 'interrupted')
  assert.deepEqual(
    first.runs.listQueued(owner).map(item => [item.requestId, item.input, item.payload.publicResearch]),
    [
      ['req-queued-1', 'queued before restart one', undefined],
      ['req-queued-2', 'queued before restart two', true],
    ],
  )
  first.db.close()

  const reopened = await openQueueStorage(path)
  try {
    assert.equal(reopened.runs.get('req-before-restart').status, 'interrupted')
    assert.deepEqual(
      reopened.runs.listQueued(owner).map(item => [item.requestId, item.input, item.payload.publicResearch]),
      [
        ['req-queued-1', 'queued before restart one', undefined],
        ['req-queued-2', 'queued before restart two', true],
      ],
    )
  } finally {
    reopened.db.close()
  }
})

test('two racing drainNextQueued calls claim only one queued row', async t => {
  const fixture = await createQueueFixture(t)
  const { requests, chat, controller, calls } = fixture
  const sessionId = chat.sessionId
  const gate = deferred()
  fixture.setBehavior(async (input, sink) => {
    if (calls.length === 1) {
      await abortableHold(gate.promise, input.signal)
      if (input.signal.aborted)
        return { status: 'failed', usage: { modelCalls: 1 }, error: { category: 'stopped', code: 'STOPPED' } }
    }
    await sink.emit({ kind: 'text', part: 'answer', text: 'done' })
    return { status: 'completed', usage: { modelCalls: 1 } }
  })
  const item1 = await requests.enqueue(sessionId, { sessionId, input: 'one' })
  const item2 = await requests.enqueue(sessionId, { sessionId, input: 'two' })
  const [first, second] = await Promise.all([requests.drainNextQueued(sessionId), requests.drainNextQueued(sessionId)])
  const started = [first, second].filter(Boolean)
  assert.equal(started.length, 1)
  assert.equal(started[0].requestId, item1.requestId)
  assert.equal(controller.get(item1.requestId).status, 'active')
  await waitFor(() => calls.length === 1)
  assert.equal(calls.length, 1)
  assert.deepEqual(
    controller.listQueued({ kind: 'chat', id: sessionId }).map(item => item.requestId),
    [item2.requestId],
  )
  gate.resolve()
  await waitFor(() => controller.get(item1.requestId).status === 'completed')
  await waitFor(() => controller.get(item2.requestId).status === 'completed')
})

test('drainNextQueued fails a queued turn whose attachment became rejected and continues with the next turn', async t => {
  const fixture = await createQueueFixture(t)
  const { requests, chat, controller, storage } = fixture
  const sessionId = chat.sessionId
  const attachment = storage.attachments.create(sessionId, 'notes.txt')
  storage.attachments.received(sessionId, attachment.attachmentId, {
    byteSize: 5,
    fingerprint: 'a'.repeat(64),
  })
  storage.attachments.ready(sessionId, attachment.attachmentId, 'text/plain')
  const broken = await requests.enqueue(sessionId, {
    sessionId,
    input: 'with a file',
    attachmentIds: [attachment.attachmentId],
  })
  storage.db.db
    .prepare("UPDATE attachments SET state = 'rejected', rejection_code = 'ATTACHMENT_UNREADABLE' WHERE id = ?")
    .run(attachment.attachmentId)
  const next = await requests.enqueue(sessionId, { sessionId, input: 'next prompt' })

  const started = await requests.drainNextQueued(sessionId)
  assert.equal(started.requestId, next.requestId)
  assert.equal(started.status, 'active')
  assert.equal(controller.get(broken.requestId).status, 'failed')
  assert.equal(controller.get(broken.requestId).errorCode, 'ATTACHMENT_REJECTED')
  await waitFor(() => controller.get(next.requestId).status === 'completed')
})

test('lastCompletedRequestId ignores queued rows when another turn starts', async t => {
  const fixture = await createQueueFixture(t)
  const { chat, storage } = fixture
  const owner = { kind: 'chat', id: chat.sessionId }
  storage.runs.admit({ requestId: 'req-active', owner, input: 'active', selection })
  storage.runs.enqueue({ requestId: 'req-q1', owner, selection, input: 'q1' })
  storage.runs.enqueue({ requestId: 'req-q2', owner, selection, input: 'q2' })
  storage.runs.finish('req-active', 'completed')
  const claimed = storage.runs.claimNextQueued(owner)
  assert.equal(claimed.requestId, 'req-q1')
  assert.equal(storage.runs.lastCompletedRequestId(`chat:${chat.sessionId}`, 'req-q1'), 'req-active')
})

test('settling without assistant text and interruptActive both bump the chats change version', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-run-queue-notices-'))
  const notices = []
  const storage = await openQueueStorage(join(dir, 'sessions.sqlite'), notices)
  t.after(async () => {
    storage.db.close()
    await rm(dir, { recursive: true, force: true })
  })
  const chat = await storage.chats.create('default', selection)
  const owner = { kind: 'chat', id: chat.sessionId }
  for (const [requestId, status] of [
    ['req-failed', 'failed'],
    ['req-stopped', 'stopped'],
    ['req-paused', 'paused'],
  ]) {
    storage.runs.admit({ requestId, owner, input: `prompt ${status}`, selection })
    notices.length = 0
    storage.runs.finish(requestId, status)
    assert.equal(notices.length, 1, `${status} bumps the chats version`)
  }
  storage.runs.admit({ requestId: 'req-interrupted', owner, input: 'interrupt', selection })
  notices.length = 0
  assert.equal(storage.runs.interruptActive(), 1)
  assert.equal(notices.length, 1, 'interruptActive bumps the chats version')
})

test('sendQueuedNow returns the active snapshot for an already started target', async t => {
  const fixture = await createQueueFixture(t)
  const { requests, chat, controller, calls } = fixture
  const sessionId = chat.sessionId
  const firstGate = deferred()
  const secondGate = deferred()
  fixture.setBehavior(async (input, sink) => {
    if (calls.length === 1) {
      await abortableHold(firstGate.promise, input.signal)
      if (input.signal.aborted)
        return { status: 'failed', usage: { modelCalls: 1 }, error: { category: 'stopped', code: 'STOPPED' } }
    } else if (calls.length === 2) {
      await abortableHold(secondGate.promise, input.signal)
      if (input.signal.aborted)
        return { status: 'failed', usage: { modelCalls: 1 }, error: { category: 'stopped', code: 'STOPPED' } }
    }
    await sink.emit({ kind: 'text', part: 'answer', text: `reply ${lastPrompt(input)}` })
    return { status: 'completed', usage: { modelCalls: 1 } }
  })
  const active = await requests.submit({ sessionId, input: 'active prompt' })
  await waitFor(() => calls.length === 1)
  const target = await requests.enqueue(sessionId, { sessionId, input: 'target prompt' })
  const started = await requests.sendQueuedNow(sessionId, target.requestId)
  assert.equal(started.requestId, target.requestId)
  assert.equal(started.status, 'active')
  await waitFor(() => calls.length === 2)
  const again = await requests.sendQueuedNow(sessionId, target.requestId)
  assert.equal(again.requestId, target.requestId)
  assert.equal(again.status, 'active')
  assert.equal(controller.get(active.requestId).status, 'stopped')
  secondGate.resolve()
  await waitFor(() => controller.get(target.requestId).status === 'completed')
})

test('sendQueuedNow serializes with a concurrent queue drain after completion', async t => {
  const fixture = await createQueueFixture(t)
  const { requests, chat, controller, calls } = fixture
  const sessionId = chat.sessionId
  const firstGate = deferred()
  const hold = deferred()
  fixture.setBehavior(async (input, sink) => {
    if (calls.length === 1) {
      await abortableHold(firstGate.promise, input.signal)
      if (input.signal.aborted)
        return { status: 'failed', usage: { modelCalls: 1 }, error: { category: 'stopped', code: 'STOPPED' } }
      await sink.emit({ kind: 'text', part: 'answer', text: 'active done' })
      return { status: 'completed', usage: { modelCalls: 1 } }
    }
    await abortableHold(hold.promise, input.signal)
    if (input.signal.aborted)
      return { status: 'failed', usage: { modelCalls: 1 }, error: { category: 'stopped', code: 'STOPPED' } }
    await sink.emit({ kind: 'text', part: 'answer', text: `reply ${lastPrompt(input)}` })
    return { status: 'completed', usage: { modelCalls: 1 } }
  })
  const active = await requests.submit({ sessionId, input: 'active prompt' })
  await waitFor(() => calls.length === 1)
  const first = await requests.enqueue(sessionId, { sessionId, input: 'queued one' })
  const target = await requests.enqueue(sessionId, { sessionId, input: 'queued two' })
  firstGate.resolve()
  await waitFor(() => controller.get(active.requestId).status === 'completed')
  const [, sent] = await Promise.all([
    requests.drainNextQueued(sessionId),
    requests.sendQueuedNow(sessionId, target.requestId),
  ])
  assert.equal(sent.requestId, target.requestId)
  assert.equal(sent.status, 'active')
  hold.resolve()
  await waitFor(() => controller.get(target.requestId).status === 'completed')
  await waitFor(() => controller.get(first.requestId).status !== 'queued')
})

test('stopAndWaitIdle does not stop a claimed row that is still starting', async t => {
  const fixture = await createQueueFixture(t)
  const { requests, chat, controller, storage } = fixture
  const sessionId = chat.sessionId
  const item = await requests.enqueue(sessionId, { sessionId, input: 'claimed' })
  const owner = { kind: 'chat', id: sessionId }
  const claimed = controller.claimNextQueued(owner)
  assert.equal(claimed.requestId, item.requestId)
  assert.equal(storage.runs.get(item.requestId).status, 'active')
  await controller.stopAndWaitIdle(owner)
  assert.equal(storage.runs.get(item.requestId).status, 'active')
  controller.failClaimed(item.requestId, 'REQUEST_NOT_SAVED')
  assert.equal(storage.runs.get(item.requestId).status, 'failed')
})

test('direct runs.enqueue through afterEnqueue refuses rejected and not-ready attachments without saving a row', async t => {
  const fixture = await createQueueFixture(t)
  const { storage, chat } = fixture
  const sessionId = chat.sessionId
  const owner = { kind: 'chat', id: sessionId }

  const preparing = storage.attachments.create(sessionId, 'preparing.txt')
  assert.throws(
    () =>
      storage.runs.enqueue({
        requestId: 'req-not-ready',
        owner,
        selection,
        input: 'not ready',
        attachmentIds: [preparing.attachmentId],
      }),
    error => error instanceof DatabaseError && error.code === 'ATTACHMENT_NOT_READY',
  )
  assert.equal(storage.runs.get('req-not-ready'), undefined)
  assert.equal(storage.runs.queuedCount(owner), 0)

  storage.attachments.reject(sessionId, preparing.attachmentId, 'ATTACHMENT_UNREADABLE')
  assert.throws(
    () =>
      storage.runs.enqueue({
        requestId: 'req-rejected',
        owner,
        selection,
        input: 'rejected',
        attachmentIds: [preparing.attachmentId],
      }),
    error => error instanceof DatabaseError && error.code === 'ATTACHMENT_REJECTED',
  )
  assert.equal(storage.runs.get('req-rejected'), undefined)
  assert.equal(storage.runs.queuedCount(owner), 0)

  assert.throws(
    () =>
      storage.runs.enqueue({
        requestId: 'req-missing-attachment',
        owner,
        selection,
        input: 'missing attachment',
        attachmentIds: ['att-11111111-1111-4111-8111-111111111111'],
      }),
    error => error instanceof DatabaseError && error.code === 'ATTACHMENT_NOT_FOUND',
  )
  assert.equal(storage.runs.queuedCount(owner), 0)

  const ready = storage.attachments.create(sessionId, 'ready.txt')
  storage.attachments.received(sessionId, ready.attachmentId, { byteSize: 5, fingerprint: 'a'.repeat(64) })
  storage.attachments.ready(sessionId, ready.attachmentId, 'text/plain')
  const saved = storage.runs.enqueue({
    requestId: 'req-ready',
    owner,
    selection,
    input: 'ready attachment',
    attachmentIds: [ready.attachmentId],
  })
  assert.equal(saved.requestId, 'req-ready')
  assert.equal(storage.runs.queuedCount(owner), 1)
  const linked = storage.db.db.prepare('SELECT request_id FROM attachments WHERE id = ?').get(ready.attachmentId)
  assert.equal(String(linked.request_id), 'req-ready')
})

test('drainNextQueued fails a rejected-attachment turn, deletes unlinked rows, sources and files while the next turn runs', async t => {
  const fixture = await createAttachmentQueueFixture(t)
  const { requests, chat, controller, db, filesRoot, uploadReady, enqueueWithAttachment } = fixture
  const sessionId = chat.sessionId
  const attachmentId = await uploadReady('notes.txt', 'attachment evidence')
  const binPath = join(filesRoot, `${attachmentId}.bin`)
  const parsedPath = join(filesRoot, `${attachmentId}.parsed`)
  assert.equal(existsSync(binPath), true)
  assert.equal(existsSync(parsedPath), true)

  const broken = await enqueueWithAttachment(attachmentId, 'with a file')
  assert.equal(
    Number(db.db.prepare('SELECT COUNT(*) AS count FROM sources WHERE attachment_id = ?').get(attachmentId).count),
    1,
  )
  db.db
    .prepare("UPDATE attachments SET state = 'rejected', rejection_code = 'ATTACHMENT_UNREADABLE' WHERE id = ?")
    .run(attachmentId)
  const next = await requests.enqueue(sessionId, { sessionId, input: 'next prompt' })

  const gate = deferred()
  fixture.setBehavior(async (input, sink) => {
    if (input.requestId === next.requestId) {
      await abortableHold(gate.promise, input.signal)
      if (input.signal.aborted)
        return { status: 'failed', usage: { modelCalls: 1 }, error: { category: 'stopped', code: 'STOPPED' } }
      await sink.emit({ kind: 'text', part: 'answer', text: 'next done' })
    }
    return { status: 'completed', usage: { modelCalls: 1 } }
  })

  const started = await requests.drainNextQueued(sessionId)
  assert.equal(started.requestId, next.requestId)
  assert.equal(started.status, 'active')
  assert.equal(controller.get(broken.requestId).status, 'failed')
  assert.equal(controller.get(broken.requestId).errorCode, 'ATTACHMENT_REJECTED')
  await waitFor(() => fixture.calls.some(input => input.requestId === next.requestId))
  await waitFor(
    () => Number(db.db.prepare('SELECT COUNT(*) AS count FROM attachments WHERE id = ?').get(attachmentId).count) === 0,
  )
  assert.equal(
    Number(db.db.prepare('SELECT COUNT(*) AS count FROM sources WHERE attachment_id = ?').get(attachmentId).count),
    0,
  )
  assert.equal(existsSync(binPath), false, '.bin file is erased while the next turn is running')
  assert.equal(existsSync(parsedPath), false, '.parsed file is erased while the next turn is running')
  assert.equal(controller.get(next.requestId).status, 'active')
  gate.resolve()
  await waitFor(() => controller.get(next.requestId).status === 'completed')
})

test('drainNextQueued fails poison queue heads with missing attachments or corrupt payloads and drains the next turn', async t => {
  for (const mode of ['missing-attachment', 'corrupt-payload']) {
    const fixture = await createQueueFixture(t)
    const { requests, chat, controller, storage } = fixture
    const sessionId = chat.sessionId
    const owner = { kind: 'chat', id: sessionId }
    let poisonId
    if (mode === 'missing-attachment') {
      const attachment = storage.attachments.create(sessionId, 'gone.txt')
      storage.attachments.received(sessionId, attachment.attachmentId, { byteSize: 5, fingerprint: 'a'.repeat(64) })
      storage.attachments.ready(sessionId, attachment.attachmentId, 'text/plain')
      const poison = await requests.enqueue(sessionId, {
        sessionId,
        input: 'missing attachment',
        attachmentIds: [attachment.attachmentId],
      })
      poisonId = poison.requestId
      storage.db.db.prepare('DELETE FROM sources WHERE attachment_id = ?').run(attachment.attachmentId)
      storage.db.db.prepare('DELETE FROM attachments WHERE id = ?').run(attachment.attachmentId)
    } else {
      const poison = await requests.enqueue(sessionId, { sessionId, input: 'corrupt payload' })
      poisonId = poison.requestId
      storage.db.db.prepare("UPDATE requests SET queued_payload = '{not json' WHERE id = ?").run(poisonId)
    }
    const next = await requests.enqueue(sessionId, { sessionId, input: 'next after poison' })

    const started = await requests.drainNextQueued(sessionId)
    assert.equal(started.requestId, next.requestId, mode)
    assert.equal(started.status, 'active', mode)
    assert.equal(controller.get(poisonId).status, 'failed', mode)
    assert.equal(
      controller.get(poisonId).errorCode,
      mode === 'missing-attachment' ? 'ATTACHMENT_NOT_FOUND' : 'SESSION_CORRUPT',
    )
    await waitFor(() => controller.get(next.requestId).status === 'completed')
    assert.equal(storage.runs.headQueuedId(owner), undefined)
    if (mode === 'corrupt-payload') {
      const row = storage.db.db.prepare('SELECT queued_payload FROM requests WHERE id = ?').get(poisonId)
      assert.equal(row.queued_payload, '{not json', 'failQueued keeps the failed payload without reading it')
    }
  }
})

test('a discardAttachments failure does not re-stall the queue after failing a rejected turn', async t => {
  let discardCalls = 0
  const fixture = await createQueueFixture(t, {
    discardAttachments: async () => {
      discardCalls += 1
      throw new Error('file cleanup failed')
    },
  })
  const { requests, chat, controller, storage } = fixture
  const sessionId = chat.sessionId
  const attachment = storage.attachments.create(sessionId, 'notes.txt')
  storage.attachments.received(sessionId, attachment.attachmentId, { byteSize: 5, fingerprint: 'a'.repeat(64) })
  storage.attachments.ready(sessionId, attachment.attachmentId, 'text/plain')
  const broken = await requests.enqueue(sessionId, {
    sessionId,
    input: 'with a file',
    attachmentIds: [attachment.attachmentId],
  })
  storage.db.db
    .prepare("UPDATE attachments SET state = 'rejected', rejection_code = 'ATTACHMENT_UNREADABLE' WHERE id = ?")
    .run(attachment.attachmentId)
  const next = await requests.enqueue(sessionId, { sessionId, input: 'next prompt' })

  const started = await requests.drainNextQueued(sessionId)
  assert.equal(started.requestId, next.requestId)
  assert.equal(discardCalls, 1)
  assert.equal(controller.get(broken.requestId).status, 'failed')
  assert.equal(controller.get(broken.requestId).errorCode, 'ATTACHMENT_REJECTED')
  await waitFor(() => controller.get(next.requestId).status === 'completed')
})

test('sendQueuedNow returns 404 QUEUED_REQUEST_NOT_FOUND for completed, failed and stopped request IDs', async t => {
  const fixture = await createQueueFixture(t)
  const { requests, chat, storage } = fixture
  const sessionId = chat.sessionId
  const owner = { kind: 'chat', id: sessionId }
  const host = await startHost({
    routes: [context => createChatRequestRoutes(requests, 5, context.streams)],
    mapApplicationFailure: error => mapChatError(error) ?? { status: 500, code: 'UNKNOWN_ERROR' },
  })
  t.after(() => host.close())
  const terminals = []
  for (const [requestId, status] of [
    ['req-completed', 'completed'],
    ['req-failed', 'failed'],
    ['req-stopped', 'stopped'],
  ]) {
    storage.runs.admit({ requestId, owner, input: `prompt ${status}`, selection })
    storage.runs.finish(requestId, status)
    terminals.push([requestId, status])
  }
  for (const [requestId, status] of terminals) {
    const response = await fetch(`${host.origin}/api/sessions/${sessionId}/queue/${requestId}/send-now`, {
      method: 'POST',
      headers: { authorization: `Bearer ${host.token}` },
    })
    assert.equal(response.status, 404, status)
    assert.equal((await response.json()).error.code, 'QUEUED_REQUEST_NOT_FOUND', status)
    await assert.rejects(
      requests.sendQueuedNow(sessionId, requestId),
      error => error instanceof ChatError && error.code === 'QUEUED_REQUEST_NOT_FOUND',
    )
  }
})

test('sendQueuedNow fails a promoted turn whose attachment became rejected, cleans up and leaves the earlier turn queued', async t => {
  const fixture = await createAttachmentQueueFixture(t)
  const { requests, chat, controller, runs, db, filesRoot, calls, uploadReady, enqueueWithAttachment } = fixture
  const sessionId = chat.sessionId
  const owner = { kind: 'chat', id: sessionId }
  const first = await requests.enqueue(sessionId, { sessionId, input: 'first queued' })
  const attachmentId = await uploadReady('later-rejected.txt', 'attachment evidence')
  const broken = await enqueueWithAttachment(attachmentId, 'second with file')
  const binPath = join(filesRoot, `${attachmentId}.bin`)
  const parsedPath = join(filesRoot, `${attachmentId}.parsed`)
  assert.equal(existsSync(binPath), true)
  assert.equal(existsSync(parsedPath), true)
  db.db
    .prepare("UPDATE attachments SET state = 'rejected', rejection_code = 'ATTACHMENT_UNREADABLE' WHERE id = ?")
    .run(attachmentId)

  await assert.rejects(
    requests.sendQueuedNow(sessionId, broken.requestId),
    error => error instanceof RunFailure && error.code === 'ATTACHMENT_REJECTED',
  )
  assert.equal(calls.length, 0, 'The failed promoted turn never starts or returns the earlier queued turn')
  assert.equal(controller.get(broken.requestId).status, 'failed')
  assert.equal(controller.get(broken.requestId).errorCode, 'ATTACHMENT_REJECTED')
  assert.equal(controller.get(first.requestId).status, 'queued')
  assert.deepEqual(
    runs.listQueued(owner).map(item => item.requestId),
    [first.requestId],
  )
  assert.equal(
    Number(db.db.prepare('SELECT COUNT(*) AS count FROM attachments WHERE id = ?').get(attachmentId).count),
    0,
  )
  assert.equal(
    Number(db.db.prepare('SELECT COUNT(*) AS count FROM sources WHERE attachment_id = ?').get(attachmentId).count),
    0,
  )
  assert.equal(existsSync(binPath), false)
  assert.equal(existsSync(parsedPath), false)
})

test('removeQueued waits for an in-progress sendQueuedNow and then rejects the promoted turn as no longer queued', async t => {
  const fixture = await createQueueFixture(t)
  const { requests, chat, controller, calls } = fixture
  const sessionId = chat.sessionId
  const owner = { kind: 'chat', id: sessionId }
  const stopGate = deferred()
  const promotedGate = deferred()
  fixture.setBehavior(async (input, sink) => {
    if (calls.length === 1) {
      await new Promise(resolve => {
        if (input.signal.aborted) resolve()
        else input.signal.addEventListener('abort', resolve, { once: true })
      })
      await stopGate.promise
      return { status: 'failed', usage: { modelCalls: 1 }, error: { category: 'stopped', code: 'STOPPED' } }
    }
    await abortableHold(promotedGate.promise, input.signal)
    if (input.signal.aborted)
      return { status: 'failed', usage: { modelCalls: 1 }, error: { category: 'stopped', code: 'STOPPED' } }
    await sink.emit({ kind: 'text', part: 'answer', text: 'promoted done' })
    return { status: 'completed', usage: { modelCalls: 1 } }
  })
  const active = await requests.submit({ sessionId, input: 'active prompt' })
  await waitFor(() => calls.length === 1)
  const item1 = await requests.enqueue(sessionId, { sessionId, input: 'first' })
  const item2 = await requests.enqueue(sessionId, { sessionId, input: 'second' })
  const sending = requests.sendQueuedNow(sessionId, item2.requestId)
  await waitFor(() => controller.get(active.requestId).status === 'stopped')
  let removeSettled = false
  let removeError
  const removing = requests.removeQueued(sessionId, item2.requestId).then(
    () => {
      removeSettled = true
    },
    error => {
      removeSettled = true
      removeError = error
    },
  )
  await new Promise(resolve => setTimeout(resolve, 40))
  assert.equal(removeSettled, false, 'removeQueued is serialized behind sendQueuedNow')
  stopGate.resolve()
  const sent = await sending
  assert.equal(sent.requestId, item2.requestId)
  await removing
  assert.equal(removeError instanceof ChatError, true)
  assert.equal(removeError.code, 'QUEUED_REQUEST_NOT_FOUND')
  assert.equal(controller.get(item2.requestId).status, 'active')
  assert.deepEqual(
    controller.listQueued(owner).map(item => item.requestId),
    [item1.requestId],
  )
  promotedGate.resolve()
  await waitFor(() => controller.get(item2.requestId).status === 'completed')
  await waitFor(() => controller.get(item1.requestId).status === 'completed')
})

test('queue HTTP routes list, enqueue, edit, reorder, remove and reject mismatched input', async t => {
  const fixture = await createQueueFixture(t)
  const { requests, chat, controller, calls } = fixture
  const host = await startHost({
    routes: [context => createChatRequestRoutes(requests, 5, context.streams)],
    mapApplicationFailure: error => {
      if (error instanceof RunFailure)
        return {
          status: error.code === 'REQUEST_EMPTY' ? 400 : 409,
          code: error.code,
          ...(error.detail ? { detail: error.detail } : {}),
        }
      return mapChatError(error)
    },
  })
  t.after(() => host.close())
  const request = async (method, path, body) => {
    const response = await fetch(`${host.origin}${path}`, {
      method,
      headers: { authorization: `Bearer ${host.token}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    return { status: response.status, body: await response.json() }
  }
  const sessionId = chat.sessionId
  const created = await request('POST', `/api/sessions/${sessionId}/queue`, { input: 'queued over HTTP' })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  assert.equal(created.body.input, 'queued over HTTP')
  assert.equal(created.body.queueOrder, 1)
  assert.equal(created.body.sessionId, sessionId)

  const listed = await request('GET', `/api/sessions/${sessionId}/queue`)
  assert.equal(listed.status, 200)
  assert.equal(listed.body.items.length, 1)

  const edited = await request('PATCH', `/api/sessions/${sessionId}/queue/${created.body.requestId}`, {
    input: 'edited over HTTP',
  })
  assert.equal(edited.status, 200)
  assert.equal(edited.body.input, 'edited over HTTP')

  const reordered = await request('PUT', `/api/sessions/${sessionId}/queue/order`, {
    requestIds: [created.body.requestId],
  })
  assert.equal(reordered.status, 200)
  assert.equal(reordered.body.items[0].requestId, created.body.requestId)

  const badOrder = await request('PUT', `/api/sessions/${sessionId}/queue/order`, { requestIds: ['req-missing'] })
  assert.equal(badOrder.status, 400)
  assert.equal(badOrder.body.error.code, 'INVALID_REQUEST')

  const empty = await request('POST', `/api/sessions/${sessionId}/queue`, { sessionId, input: '   ' })
  assert.equal(empty.status, 400)
  assert.equal(empty.body.error.code, 'REQUEST_EMPTY')

  const removed = await request('DELETE', `/api/sessions/${sessionId}/queue/${created.body.requestId}`)
  assert.equal(removed.status, 200)
  assert.deepEqual(removed.body, { deleted: true, requestId: created.body.requestId })
  const missingSend = await request('POST', `/api/sessions/${sessionId}/queue/${created.body.requestId}/send-now`)
  assert.equal(missingSend.status, 404)
  assert.equal(missingSend.body.error.code, 'QUEUED_REQUEST_NOT_FOUND')
  assert.equal(controller.listQueued({ kind: 'chat', id: sessionId }).length, 0)
  assert.equal(calls.length, 0)
})
