/**
 * Tests: Task 02 chat CRUD, deterministic auto-title, multi-store delete with startup orphan sweep, FTS5 search,
 * active request status projection and pinned ordering.
 * Environment: real `node:sqlite` databases and temporary folders; real `DeckStore` and `OpenCodeAgentRuntime` cleanup.
 * Fault checks: skipping FTS sync, FK delete order, rollback on failure, orphan sweep protection for `shared/`, or
 * approval notice publishing makes the matching assertions fail.
 * Run: node --test tests/unit/host/chat-crud-and-fts5.test.mjs
 * Expected values source: docs/active/feature/wave-2-agent-app/plan/task-02-host-chat-crud-and-fts5.md.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { DeckStore } from '@deckagent/deck'
import { validateLegacySlideHtml } from '@deckagent/html-format'
import { ChatDatabase, SqliteRunStore } from '../../../apps/host/lib/types/db/index.js'
import {
  AttachmentFileStore,
  AttachmentService,
  SqliteAttachmentStore,
  SqliteDraftStore,
} from '../../../apps/host/lib/types/modules/attachments/index.js'
import { ChatError, ChatService, SqliteChatStore } from '../../../apps/host/lib/types/modules/chats/index.js'
import { deriveAutoTitle } from '../../../apps/host/lib/types/modules/chats/chat-text.js'
import { OpenCodeAgentRuntime } from '../../../apps/host/lib/types/runtimes/opencode/index.js'
import { AttachmentParser } from '../../../apps/host/lib/types/tools/index.js'

const selection = { provider: 'fixture', model: 'model-a' }
const open = []

async function tempDir(t, prefix = 'deckagent-chat-crud-') {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  t.after(async () => {
    for (const item of open.splice(0).toReversed()) {
      try {
        item()
      } catch {
        /* A test may close its store early. */
      }
    }
    await rm(dir, { recursive: true, force: true })
  })
  return dir
}

function closeLater(t, close) {
  open.push(close)
}

function openHarness(t, dir) {
  const path = join(dir, 'sessions.sqlite')
  const db = new ChatDatabase(path)
  const notices = []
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
      const ready = (input.attachmentIds ?? []).map(id => attachments.get(input.owner.id, id))
      return chats.admitUserMessageInTx(input.owner.id, input.input, ready, input.markedRegions ?? [])
    },
    afterQueuedAdmit: (input, messageSequence) => {
      if (input.attachmentIds?.length)
        attachments.linkToRequestInTx(input.requestId, messageSequence, input.attachmentIds)
    },
    afterEnqueue: input => {
      chats.requireSessionInTx(input.owner.id)
      if (input.attachmentIds?.length) attachments.linkToRequestInTx(input.requestId, undefined, input.attachmentIds)
    },
    onSettle: (owner, status, text) => {
      chats.appendAssistantMessageInTx(owner.id, text, status !== 'completed')
    },
  })
  closeLater(t, () => db.close())
  return { db, path, chats, attachments, runs, notices }
}

function workspaceRegistry(ids) {
  return {
    selectedId: () => ids[0] ?? 'default',
    folders: () => [],
    get: async id => {
      if (!ids.includes(id)) {
        const error = new Error('WORKSPACE_NOT_FOUND')
        error.code = 'WORKSPACE_NOT_FOUND'
        throw error
      }
      return { id }
    },
  }
}

function cancellableRuns(harness) {
  return {
    activeFor: owner => harness.runs.activeFor(owner),
    activities: owner => harness.runs.activities(owner),
    list: owner => harness.runs.list(owner),
    activeStatus: owner => harness.runs.activeStatus(owner),
    queuedCount: owner => harness.runs.queuedCount(owner),
    unbind: key => harness.runs.unbind(key),
    stopAndWaitIdle: async owner => {
      const active = harness.runs.activeFor(owner)
      if (active) harness.runs.finish(active, 'stopped')
    },
  }
}

function chatService(
  harness,
  { runs = harness.runs, cleanup, registryIds = ['default', 'workspace-a', 'workspace-b'] } = {},
) {
  return new ChatService(
    harness.chats,
    runs,
    workspaceRegistry(registryIds),
    { lastSelection: () => undefined, selectable: () => true, rememberSelection: () => {} },
    { hasSlides: () => false, hasDraft: () => false },
    cleanup,
  )
}

test('deriveAutoTitle strips markdown and URLs, breaks on a word boundary and falls back to New chat', () => {
  assert.equal(deriveAutoTitle('  # Plan **launch** `now`\n\nhttps://example.com/x  '), 'Plan launch now')
  assert.equal(deriveAutoTitle('```ts\nconst value = 1\n```'), 'const value = 1')
  const long = `${'word '.repeat(20)}end`
  const title = deriveAutoTitle(long)
  assert.ok([...title].length <= 60)
  assert.equal(title.endsWith(' '), false)
  assert.ok(title.startsWith('word word'))
  assert.equal(deriveAutoTitle('x'.repeat(80)), 'x'.repeat(60))
  assert.equal(deriveAutoTitle('### *** ___'), 'New chat')
  assert.equal(deriveAutoTitle('https://example.com/only-url'), 'New chat')
  assert.equal(deriveAutoTitle('   '), 'New chat')
})

test('first user message writes an auto title, manual PATCH wins and later messages never overwrite it', async t => {
  const dir = await tempDir(t)
  const path = join(dir, 'sessions.sqlite')
  const harness = openHarness(t, dir)
  const chat = await harness.chats.create('default', selection)
  const owner = { kind: 'chat', id: chat.sessionId }
  harness.runs.admit({ requestId: 'req-title-1', owner, input: '# Quarterly https://example.com plan', selection })
  const listed = (await harness.chats.chats()).find(item => item.sessionId === chat.sessionId)
  assert.equal(listed.title, 'Quarterly plan')
  assert.equal(listed.titleSource, 'auto')
  harness.runs.finish('req-title-1', 'completed')
  harness.runs.admit({ requestId: 'req-title-2', owner, input: 'Second prompt', selection })
  harness.runs.finish('req-title-2', 'completed')
  assert.equal((await harness.chats.chats()).find(item => item.sessionId === chat.sessionId).title, 'Quarterly plan')

  const service = chatService(harness)
  const patched = await service.patch(chat.sessionId, { title: '  Manual name  ' })
  assert.equal(patched.title, 'Manual name')
  assert.equal(patched.titleSource, 'manual')
  harness.runs.admit({ requestId: 'req-title-3', owner, input: 'Later prompt must not overwrite', selection })
  const after = await service.list()
  assert.equal(after.find(item => item.sessionId === chat.sessionId).title, 'Manual name')
  assert.equal(after.find(item => item.sessionId === chat.sessionId).titleSource, 'manual')

  harness.db.close()
  const reopened = new DatabaseSync(path)
  const row = reopened.prepare('SELECT title, title_source FROM sessions WHERE id = ?').get(chat.sessionId)
  reopened.close()
  assert.deepEqual({ ...row }, { title: 'Manual name', title_source: 'manual' })
  const reopenedHarness = openHarness(t, dir)
  assert.equal(
    (await reopenedHarness.chats.chats()).find(item => item.sessionId === chat.sessionId).title,
    'Manual name',
  )
})

test('PATCH toggles pinned and archived, moves workspaces and clears runtime bindings; active moves are refused', async t => {
  const dir = await tempDir(t)
  const harness = openHarness(t, dir)
  const service = chatService(harness)
  const first = await harness.chats.create('workspace-a', selection)
  const second = await harness.chats.create('workspace-a', selection)
  const firstOwner = { kind: 'chat', id: first.sessionId }
  harness.runs.admit({ requestId: 'req-old', owner: firstOwner, input: 'Completed', selection })
  harness.runs.finish('req-old', 'completed')
  harness.runs.bind({
    ownerKey: `chat:${first.sessionId}`,
    nativeSessionId: 'ses-native',
    selection,
    context: 'ctx',
    lastRequestId: 'req-old',
  })

  const pinned = await service.patch(first.sessionId, { pinned: true })
  assert.equal(typeof pinned.pinnedAt, 'string')
  const listed = await service.list()
  assert.equal(listed[0].sessionId, first.sessionId, 'Pinned chats sort first')
  assert.equal(listed.find(item => item.sessionId === second.sessionId).pinnedAt, null)

  const unpinned = await service.patch(first.sessionId, { pinned: false, archived: true })
  assert.equal(unpinned.pinnedAt, null)
  assert.equal(typeof unpinned.archivedAt, 'string')
  const unarchived = await service.patch(first.sessionId, { archived: false })
  assert.equal(unarchived.archivedAt, null)

  const moved = await service.patch(first.sessionId, { workspaceId: 'workspace-b' })
  assert.equal(moved.workspaceId, 'workspace-b')
  assert.equal(harness.runs.binding(`chat:${first.sessionId}`), undefined)

  await assert.rejects(
    service.patch(first.sessionId, { workspaceId: 'missing-workspace' }),
    error => error instanceof ChatError && error.code === 'WORKSPACE_NOT_FOUND',
  )
  assert.equal((await harness.chats.getInfo(first.sessionId)).workspaceId, 'workspace-b')

  const secondOwner = { kind: 'chat', id: second.sessionId }
  harness.runs.admit({ requestId: 'req-done-2', owner: secondOwner, input: 'Completed', selection })
  harness.runs.finish('req-done-2', 'completed')
  harness.runs.bind({
    ownerKey: `chat:${second.sessionId}`,
    nativeSessionId: 'ses-active',
    selection,
    context: 'ctx-active',
    lastRequestId: 'req-done-2',
  })
  harness.runs.admit({ requestId: 'req-active', owner: secondOwner, input: 'Busy', selection })
  await assert.rejects(
    service.patch(second.sessionId, { workspaceId: 'workspace-b', title: 'Must not apply' }),
    error => error instanceof ChatError && error.code === 'SESSION_BUSY',
  )
  assert.equal((await harness.chats.getInfo(second.sessionId)).workspaceId, 'workspace-a')
  assert.equal(harness.runs.binding(`chat:${second.sessionId}`).nativeSessionId, 'ses-active')
  assert.notEqual((await harness.chats.chats()).find(item => item.sessionId === second.sessionId).titleSource, 'manual')
})

test('ChatService delete orders the active stop, attachment cleanup, database delete, deck cleanup and runtime cleanup', async t => {
  const events = []
  const store = {
    async getInfo() {
      return { workspaceId: 'default' }
    },
    async read() {
      return []
    },
    async chats() {
      return []
    },
    async list() {
      return []
    },
    async create() {
      return { sessionId: 'chat-one' }
    },
    async select() {},
    async search() {
      return []
    },
    async searchFts() {
      return { matches: [], total: 0 }
    },
    async patch() {
      throw new Error('unused')
    },
    async delete(id) {
      events.push(`store.delete:${id}`)
    },
    async moveToDefault() {},
  }
  const service = new ChatService(
    store,
    {
      activeFor: () => undefined,
      activities: () => [],
      list: () => [],
      stopAndWaitIdle: async () => {
        events.push('runs.stopAndWaitIdle')
      },
    },
    workspaceRegistry(['default']),
    { lastSelection: () => undefined, selectable: () => true, rememberSelection: () => {} },
    { hasSlides: () => false, hasDraft: () => false },
    {
      attachments: {
        prepareDeleteChat: async id => {
          events.push(`attachments.prepareDeleteChat:${id}`)
          return []
        },
        finishDeleteChat: async id => {
          events.push(`attachments.finishDeleteChat:${id}`)
        },
      },
      deck: {
        deleteChat: async id => {
          events.push(`deck.deleteChat:${id}`)
        },
      },
      runtime: {
        deleteOwnerData: async key => {
          events.push(`runtime.deleteOwnerData:${key}`)
        },
      },
    },
  )
  assert.deepEqual(await service.delete('chat-one'), { deleted: true, sessionId: 'chat-one' })
  assert.deepEqual(events, [
    'runs.stopAndWaitIdle',
    'attachments.prepareDeleteChat:chat-one',
    'store.delete:chat-one',
    'attachments.finishDeleteChat:chat-one',
    'deck.deleteChat:chat-one',
    'runtime.deleteOwnerData:chat:chat-one',
  ])

  const failing = new ChatService(
    store,
    {
      activeFor: () => undefined,
      activities: () => [],
      list: () => [],
      stopAndWaitIdle: async () => {},
    },
    workspaceRegistry(['default']),
    { lastSelection: () => undefined, selectable: () => true, rememberSelection: () => {} },
    { hasSlides: () => false, hasDraft: () => false },
    {
      attachments: {
        prepareDeleteChat: async () => {
          throw new Error('upload lock is stuck')
        },
        finishDeleteChat: async () => {},
      },
    },
  )
  await assert.rejects(failing.delete('chat-two'), /upload lock is stuck/)
  const missing = chatService(openHarness(t, await tempDir(t)))
  await assert.rejects(
    missing.delete('chat-missing'),
    error => error instanceof ChatError && error.code === 'SESSION_NOT_FOUND',
  )
})

test('PATCH move rechecks active work after the workspace lookup yields, and DELETE stops a run started during cleanup', async t => {
  const dir = await tempDir(t)
  const harness = openHarness(t, dir)
  const chat = await harness.chats.create('workspace-a', selection)
  const sessionId = chat.sessionId
  let active = false
  const models = { lastSelection: () => undefined, selectable: () => true, rememberSelection: () => {} }
  const marks = { hasSlides: () => false, hasDraft: () => false }
  const runs = {
    activeFor: () => (active ? 'req-race' : undefined),
    activities: () => [],
    list: () => [],
    stopAndWaitIdle: async () => {
      active = false
    },
  }
  const service = new ChatService(
    harness.chats,
    runs,
    {
      selectedId: () => 'default',
      folders: () => [],
      get: async id => {
        active = true
        return { id }
      },
    },
    models,
    marks,
    {
      attachments: {
        prepareDeleteChat: async () => {
          active = true
          return []
        },
        finishDeleteChat: async () => {},
      },
      deck: { deleteChat: async () => {} },
      runtime: { deleteOwnerData: async () => {} },
    },
  )
  await assert.rejects(
    service.patch(sessionId, { workspaceId: 'workspace-b' }),
    error => error instanceof ChatError && error.code === 'SESSION_BUSY',
  )
  assert.equal((await harness.chats.getInfo(sessionId)).workspaceId, 'workspace-a')
  active = true
  assert.deepEqual(await service.delete(sessionId), { deleted: true, sessionId })
  assert.equal(await harness.chats.getInfo(sessionId), undefined)
})

test('chat delete stops trying after five active-run cancellation attempts and keeps the chat', async t => {
  const dir = await tempDir(t)
  const harness = openHarness(t, dir)
  const chat = await harness.chats.create('default', selection)
  let stops = 0
  const service = new ChatService(
    harness.chats,
    {
      activeFor: () => 'req-stuck',
      activities: () => [],
      list: () => [],
      stopAndWaitIdle: async () => {
        stops += 1
      },
    },
    workspaceRegistry(['default']),
    { lastSelection: () => undefined, selectable: () => true, rememberSelection: () => {} },
    { hasSlides: () => false, hasDraft: () => false },
  )
  await assert.rejects(
    service.delete(chat.sessionId),
    error => error instanceof ChatError && error.code === 'SESSION_BUSY',
  )
  assert.equal(stops, 5)
  assert.equal((await harness.chats.getInfo(chat.sessionId)).sessionId, chat.sessionId)
})

test('DELETE removes every sessions.sqlite, FTS, deck, file and runtime row in FK-safe order and keeps shared data', async t => {
  const dir = await tempDir(t)
  const harness = openHarness(t, dir)
  const chat = await harness.chats.create('default', selection)
  const sessionId = chat.sessionId
  const owner = { kind: 'chat', id: sessionId }
  harness.runs.admit({ requestId: 'req-delete', owner, input: 'Delete this chat', selection })
  harness.runs.append('req-delete', { kind: 'text', part: 'answer', text: 'Reply' })
  harness.runs.approvals.create('req-delete', {
    key: 'a'.repeat(64),
    operation: 'read-file',
    target: 'C:/notes.md',
    reason: 'Read notes',
  })
  harness.runs.finish('req-delete', 'completed')
  harness.runs.bind({
    ownerKey: `chat:${sessionId}`,
    nativeSessionId: 'ses-delete',
    selection,
    context: 'ctx-delete',
    lastRequestId: 'req-delete',
  })
  const db = harness.db.db
  db.prepare("INSERT INTO drafts (session_id, text, updated_at) VALUES (?, 'draft', '2026-01-01T00:00:00.000Z')").run(
    sessionId,
  )
  const attachmentId = 'att-11111111-1111-4111-8111-111111111111'
  db.prepare(
    `INSERT INTO attachments (id, session_id, name, state, byte_size, fingerprint, request_id)
     VALUES (?, ?, 'note.txt', 'ready', 4, ?, 'req-delete')`,
  ).run(attachmentId, sessionId, 'a'.repeat(64))
  db.prepare(
    "INSERT INTO sources (id, version, session_id, attachment_id, fingerprint, label) VALUES ('src-delete', 1, ?, ?, ?, 'note.txt')",
  ).run(sessionId, attachmentId, 'a'.repeat(64))
  db.prepare(
    "INSERT INTO research_sources (id, request_id, session_id, payload) VALUES ('research-delete', 'req-delete', ?, '{}')",
  ).run(sessionId)
  db.prepare(
    `INSERT INTO source_reads (source_id, version, session_id, origin, label, fingerprint, line_count, kind, request_id)
     VALUES ('src-delete', 1, ?, 'note.txt', 'note.txt', ?, 1, 'project-file', 'req-delete')`,
  ).run(sessionId, 'a'.repeat(64))

  const deckDir = join(dir, 'decks')
  const deckPath = join(deckDir, 'decks.sqlite')
  const artifactRoot = join(deckDir, 'files')
  await mkdir(artifactRoot, { recursive: true })
  const seedDeck = new DeckStore(deckPath, { legacyHtmlPolicy: validateLegacySlideHtml, artifactRoot })
  seedDeck.confirm(sessionId, { outlineId: 'outline-delete', slides: [{ slideId: 's1', title: 'One' }] })
  seedDeck.publish(sessionId, {
    outlineId: 'outline-delete',
    slideId: 's1',
    expectedRevision: 0,
    publicationId: 'pub-delete',
    html: '<h1>One</h1>',
  })
  seedDeck.confirm('other-chat', { outlineId: 'outline-keep', slides: [{ slideId: 's1', title: 'Keep' }] })
  seedDeck.publish('other-chat', {
    outlineId: 'outline-keep',
    slideId: 's1',
    expectedRevision: 0,
    publicationId: 'pub-keep',
    html: '<h1>Keep</h1>',
  })
  seedDeck.close()
  const artifactName = 'artifact-11111111-1111-4111-8111-111111111111.html'
  const assetName = 'asset-11111111-1111-4111-8111-111111111111.png'
  await writeFile(join(artifactRoot, artifactName), '<h1>Artifact</h1>')
  await writeFile(join(artifactRoot, assetName), 'png')
  const seedRaw = new DatabaseSync(deckPath)
  seedRaw.exec('PRAGMA foreign_keys = ON;')
  seedRaw
    .prepare(
      `INSERT INTO artifact_revisions (session_id, slide_id, revision, artifact_id, digest, manifest)
       VALUES (?, 's1', 1, ?, ?, ?)`,
    )
    .run(
      sessionId,
      'artifact-11111111-1111-4111-8111-111111111111',
      'b'.repeat(64),
      JSON.stringify({
        artifact: {
          format: 'html',
          mediaType: 'text/html',
          extension: 'html',
          policyVersion: 'b04-artifact-v1',
          template: { id: 'clean', version: 1 },
        },
        assets: [{ assetId: 'asset-11111111-1111-4111-8111-111111111111' }],
      }),
    )
  seedRaw
    .prepare(
      `INSERT INTO outline_heads (session_id, version, current_id, confirmed_id) VALUES (?, 1, 'outline-delete', 'outline-delete')`,
    )
    .run(sessionId)
  seedRaw
    .prepare(
      `INSERT INTO outline_proposals (session_id, outline_id, version, request_id, response_index, payload)
       VALUES (?, 'outline-delete', 1, 'req-outline', 0, '{}')`,
    )
    .run(sessionId)
  seedRaw
    .prepare("INSERT INTO outline_details (session_id, outline_id, payload) VALUES (?, 'outline-delete', '{}')")
    .run(sessionId)
  seedRaw
    .prepare(
      `INSERT INTO prepared_images (session_id, outline_id, image_key, payload) VALUES (?, 'outline-delete', 'k', ?)`,
    )
    .run(
      sessionId,
      JSON.stringify({
        query: 'q',
        asset: {
          assetId: 'asset-11111111-1111-4111-8111-111111111111',
          source: { sourceId: 'src-research', version: 1, kind: 'research' },
          digest: 'd'.repeat(64),
          originalDigest: 'e'.repeat(64),
          parsedDigest: 'f'.repeat(64),
          byteSize: 3,
        },
      }),
    )
  seedRaw.prepare("INSERT INTO image_search_attempts VALUES ('req-delete', ?, 1)").run(sessionId)
  seedRaw
    .prepare("INSERT INTO brief_heads (session_id, brief_id, version) VALUES (?, 'brief-delete', 1)")
    .run(sessionId)
  seedRaw
    .prepare(
      `INSERT INTO brief_versions (brief_id, version, session_id, payload, created_at)
       VALUES ('brief-delete', 1, ?, '{}', '2026-01-01T00:00:00.000Z')`,
    )
    .run(sessionId)
  seedRaw
    .prepare(
      `INSERT INTO brief_request_receipts (request_id, session_id, brief_id, version, fingerprint)
       VALUES ('req-brief', ?, 'brief-delete', 1, 'c')`,
    )
    .run(sessionId)
  seedRaw.close()

  const decks = new DeckStore(deckPath, { legacyHtmlPolicy: validateLegacySlideHtml, artifactRoot })
  closeLater(t, () => decks.close())
  const runtimeRoot = join(dir, 'runtime')
  const ownerKey = `chat:${sessionId}`
  const ownerHash = createHash('sha256').update(ownerKey).digest('hex').slice(0, 32)
  await mkdir(join(runtimeRoot, 'chats', ownerHash), { recursive: true })
  await mkdir(join(runtimeRoot, 'shared'), { recursive: true })
  await writeFile(join(runtimeRoot, 'chats', ownerHash, 'data.txt'), 'owner data')
  await writeFile(join(runtimeRoot, 'shared', 'keep.txt'), 'shared')
  const runtime = new OpenCodeAgentRuntime(undefined, runtimeRoot, {
    binding: () => undefined,
    bind: () => {},
    unbind: () => {},
    lastCompletedRequestId: () => undefined,
  })

  const listenerCalls = []
  decks.subscribe(sessionId, change => listenerCalls.push(change))
  const versionBefore = harness.chats.chatsVersion()
  const service = chatService(harness, {
    runs: {
      activeFor: owner => harness.runs.activeFor(owner),
      activities: owner => harness.runs.activities(owner),
      list: owner => harness.runs.list(owner),
      activeStatus: owner => harness.runs.activeStatus(owner),
      queuedCount: owner => harness.runs.queuedCount(owner),
      unbind: ownerKey => harness.runs.unbind(ownerKey),
      stopAndWaitIdle: async () => {},
    },
    cleanup: {
      attachments: { prepareDeleteChat: async () => [], finishDeleteChat: async () => {} },
      deck: { deleteChat: id => decks.deleteSession(id) },
      runtime: { deleteOwnerData: key => runtime.deleteOwnerData(key) },
    },
  })

  assert.deepEqual(await service.delete(sessionId), { deleted: true, sessionId })
  assert.equal(harness.chats.chatsVersion(), versionBefore + 1)
  assert.equal(decks.snapshot(sessionId).version, 0)
  assert.equal(decks.snapshot('other-chat').version, 2, 'Another chat deck stays untouched')
  assert.equal(existsSync(join(artifactRoot, artifactName)), false)
  assert.equal(existsSync(join(artifactRoot, assetName)), false)
  assert.equal(existsSync(join(runtimeRoot, 'chats', ownerHash)), false)
  assert.equal(existsSync(join(runtimeRoot, 'shared', 'keep.txt')), true)
  assert.equal(listenerCalls.length, 0)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
  for (const table of [
    'drafts',
    'sources',
    'attachments',
    'research_sources',
    'source_reads',
    'requests',
    'messages',
  ]) {
    const column = table === 'requests' ? 'owner_id' : 'session_id'
    assert.equal(
      Number(db.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE ${column} = ?`).get(sessionId).count),
      0,
      `${table} rows are removed`,
    )
  }
  for (const table of ['request_approvals', 'request_events', 'request_research'])
    assert.equal(Number(db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count), 0)
  assert.equal(Number(db.prepare('SELECT COUNT(*) AS count FROM runtime_bindings').get().count), 0)
  assert.equal(
    Number(db.prepare('SELECT COUNT(*) AS count FROM sessions_fts WHERE session_id = ?').get(sessionId).count),
    0,
  )
  assert.equal(
    Number(db.prepare('SELECT COUNT(*) AS count FROM messages_fts WHERE session_id = ?').get(sessionId).count),
    0,
  )
  assert.equal(Number(db.prepare('SELECT COUNT(*) AS count FROM sessions WHERE id = ?').get(sessionId).count), 0)
  const deckDb = new DatabaseSync(deckPath)
  assert.deepEqual(deckDb.prepare('PRAGMA foreign_key_check').all(), [])
  for (const table of [
    'artifact_revisions',
    'revisions',
    'slides',
    'publications',
    'generation_intents',
    'decks',
    'prepared_images',
    'outline_details',
    'outline_proposals',
    'outline_heads',
    'image_search_attempts',
    'brief_request_receipts',
    'brief_versions',
    'brief_heads',
  ]) {
    assert.equal(
      Number(deckDb.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE session_id = ?`).get(sessionId).count),
      0,
      `${table} rows are removed`,
    )
  }
  assert.equal(
    Number(deckDb.prepare("SELECT COUNT(*) AS count FROM decks WHERE session_id = 'other-chat'").get().count),
    1,
  )
  deckDb.close()
  await assert.rejects(
    service.delete(sessionId),
    error => error instanceof ChatError && error.code === 'SESSION_NOT_FOUND',
  )
})

test('delete rollback keeps every sessions row and FTS entry when the transaction fails, and empty chats delete cleanly', async t => {
  const dir = await tempDir(t)
  const harness = openHarness(t, dir)
  const chat = await harness.chats.create('default', selection)
  harness.runs.admit({
    requestId: 'req-rollback-delete',
    owner: { kind: 'chat', id: chat.sessionId },
    input: 'Keep me',
    selection,
  })
  harness.db.db.exec(
    "CREATE TRIGGER fail_session_delete BEFORE DELETE ON sessions BEGIN SELECT RAISE(ABORT, 'boom'); END;",
  )
  const service = chatService(harness, { runs: cancellableRuns(harness) })
  await assert.rejects(service.delete(chat.sessionId))
  assert.equal((await harness.chats.getInfo(chat.sessionId)).sessionId, chat.sessionId)
  assert.equal(
    Number(
      harness.db.db.prepare('SELECT COUNT(*) AS count FROM requests WHERE owner_id = ?').get(chat.sessionId).count,
    ),
    1,
  )
  assert.equal(
    Number(
      harness.db.db.prepare('SELECT COUNT(*) AS count FROM messages_fts WHERE session_id = ?').get(chat.sessionId)
        .count,
    ),
    1,
  )
  assert.equal(
    Number(
      harness.db.db.prepare('SELECT COUNT(*) AS count FROM sessions_fts WHERE session_id = ?').get(chat.sessionId)
        .count,
    ),
    1,
  )
  harness.db.db.exec('DROP TRIGGER fail_session_delete;')
  assert.deepEqual(await service.delete(chat.sessionId), { deleted: true, sessionId: chat.sessionId })

  const empty = await harness.chats.create('default')
  const runtimeRoot = join(dir, 'empty-runtime')
  const runtime = new OpenCodeAgentRuntime(undefined, runtimeRoot, {
    binding: () => undefined,
    bind: () => {},
    unbind: () => {},
    lastCompletedRequestId: () => undefined,
  })
  const deckPath = join(dir, 'empty-decks.sqlite')
  const decks = new DeckStore(deckPath, { legacyHtmlPolicy: validateLegacySlideHtml })
  closeLater(t, () => decks.close())
  const cleanService = chatService(harness, {
    cleanup: {
      attachments: { prepareDeleteChat: async () => [], finishDeleteChat: async () => {} },
      deck: { deleteChat: id => decks.deleteSession(id) },
      runtime: { deleteOwnerData: key => runtime.deleteOwnerData(key) },
    },
  })
  assert.deepEqual(await cleanService.delete(empty.sessionId), { deleted: true, sessionId: empty.sessionId })
})

test('ChatService.delete restores attachments when the second stopForDelete fails after prepareDeleteChat', async t => {
  const dir = await tempDir(t)
  const harness = openHarness(t, dir)
  const chat = await harness.chats.create('default', selection)
  const sessionId = chat.sessionId
  const drafts = new SqliteDraftStore(harness.db)
  const files = await AttachmentFileStore.open(join(dir, 'delete-files'), harness.attachments, drafts)
  const parser = new AttachmentParser()
  const inputs = new AttachmentService(harness.chats, harness.attachments, drafts, files, parser, {
    files: 10,
    bytes: 1024 * 1024,
  })
  let active = false
  let stops = 0
  let restores = 0
  const service = chatService(harness, {
    runs: {
      activeFor: () => (active ? 'req-started-during-delete' : undefined),
      activities: () => [],
      list: () => [],
      stopAndWaitIdle: async () => {
        stops += 1
      },
    },
    cleanup: {
      attachments: {
        prepareDeleteChat: async id => {
          const ids = await inputs.prepareDeleteChat(id)
          active = true
          return ids
        },
        finishDeleteChat: (id, ids) => inputs.finishDeleteChat(id, ids),
        restoreDeleteChat: id => {
          restores += 1
          inputs.restoreDeleteChat(id)
        },
      },
      deck: { deleteChat: async () => {} },
      runtime: { deleteOwnerData: async () => {} },
    },
  })
  try {
    await assert.rejects(
      service.delete(sessionId),
      error => error instanceof ChatError && error.code === 'SESSION_BUSY',
    )
    assert.equal(restores, 1, 'restoreDeleteChat ran for the failed second stopForDelete')
    assert.equal(stops, 6, 'stopForDelete attempted the first stop and five bounded retries after prepareDeleteChat')
    assert.equal((await harness.chats.getInfo(sessionId)).sessionId, sessionId)
    assert.equal(harness.runs.activeFor({ kind: 'chat', id: sessionId }), undefined)

    const draft = await inputs.save(sessionId, { text: 'still alive', expectedRevision: 0 })
    assert.equal(draft.text, 'still alive')
    const uploaded = await inputs.upload({
      sessionId,
      name: 'alive.txt',
      expectedRevision: draft.revision,
      bytes: (async function* () {
        yield Buffer.from('attachment still works')
      })(),
      signal: new AbortController().signal,
    })
    assert.equal(uploaded.attachment.name, 'alive.txt')
    assert.equal(uploaded.draft.attachmentIds.includes(uploaded.attachment.attachmentId), true)
    assert.equal((await inputs.draft(sessionId)).text, 'still alive')
  } finally {
    await inputs.close()
  }
})

test('startup orphan sweep removes only unknown chat folders and keeps the live chat and shared folders', async t => {
  const dir = await tempDir(t)
  const runtimeRoot = join(dir, 'runtime')
  const live = createHash('sha256').update('chat:chat-live').digest('hex').slice(0, 32)
  const orphan = createHash('sha256').update('chat:chat-orphan').digest('hex').slice(0, 32)
  await mkdir(join(runtimeRoot, 'chats', live), { recursive: true })
  await mkdir(join(runtimeRoot, 'chats', orphan), { recursive: true })
  await mkdir(join(runtimeRoot, 'shared'), { recursive: true })
  await writeFile(join(runtimeRoot, 'chats', live, 'state.txt'), 'live')
  await writeFile(join(runtimeRoot, 'chats', orphan, 'state.txt'), 'orphan')
  await writeFile(join(runtimeRoot, 'shared', 'shared.txt'), 'shared')
  const runtime = new OpenCodeAgentRuntime(undefined, runtimeRoot, {
    binding: () => undefined,
    bind: () => {},
    unbind: () => {},
    lastCompletedRequestId: () => undefined,
  })
  assert.equal(await runtime.sweepOrphanOwnerDirs(['chat:chat-live']), 1)
  assert.equal(existsSync(join(runtimeRoot, 'chats', live, 'state.txt')), true)
  assert.equal(existsSync(join(runtimeRoot, 'chats', orphan)), false)
  assert.equal(existsSync(join(runtimeRoot, 'shared', 'shared.txt')), true)
  await runtime.deleteOwnerData('chat:chat-live')
  await runtime.deleteOwnerData('chat:chat-live')
  assert.equal(existsSync(join(runtimeRoot, 'chats', live)), false)
  assert.equal(existsSync(join(runtimeRoot, 'shared', 'shared.txt')), true)
})

test('deck orphan sweep removes deck sessions without a live chat and keeps live ones', async t => {
  const dir = await tempDir(t)
  const artifactRoot = join(dir, 'sweep-artifacts')
  await mkdir(artifactRoot, { recursive: true })
  const decks = new DeckStore(join(dir, 'sweep-decks.sqlite'), {
    legacyHtmlPolicy: validateLegacySlideHtml,
    artifactRoot,
  })
  closeLater(t, () => decks.close())
  decks.confirm('keep-chat', { outlineId: 'outline-keep', slides: [{ slideId: 's1', title: 'Keep' }] })
  decks.confirm('orphan-chat', { outlineId: 'outline-orphan', slides: [{ slideId: 's1', title: 'Orphan' }] })
  assert.equal(decks.snapshot('keep-chat').version, 1)
  assert.equal(decks.snapshot('orphan-chat').version, 1)
  assert.equal(decks.sweepOrphans(new Set(['keep-chat'])), 1)
  assert.equal(decks.snapshot('keep-chat').version, 1)
  assert.equal(decks.snapshot('orphan-chat').version, 0)
})

test('FTS5 search handles punctuation, filters workspaces and archived chats, caps chats and snippets', async t => {
  const dir = await tempDir(t)
  const harness = openHarness(t, dir)
  const service = chatService(harness)
  const seed = async (workspaceId, messages) => {
    const chat = await harness.chats.create(workspaceId)
    await harness.chats.append(chat.sessionId, messages)
    return chat.sessionId
  }
  const alpha = await seed('workspace-a', [
    { role: 'user', content: 'C++ compiler guide' },
    { role: 'assistant', content: 'quoted "a-b" and foo-bar' },
    { role: 'user', content: 'hello again' },
    { role: 'assistant', content: 'hello fourth mention' },
    { role: 'user', content: 'hello fifth mention' },
  ])
  const beta = await seed('workspace-b', [{ role: 'assistant', content: 'hello in beta' }])
  const archived = await seed('workspace-a', [{ role: 'user', content: 'hello archived' }])
  await harness.chats.patch(archived, { archived: true })

  const cpp = await service.search({ words: 'C++' })
  assert.equal(
    cpp.matches.some(match => match.sessionId === alpha),
    true,
  )
  const quoted = await service.search({ words: '"a-b"' })
  assert.equal(
    quoted.matches.some(match => match.sessionId === alpha),
    true,
  )
  const punctuationOnly = await service.search({ words: '+++ --- ***' })
  assert.deepEqual(punctuationOnly, { matches: [], total: 0 })

  const helloAlpha = await service.search({ words: 'hello', workspaceId: 'workspace-a' })
  assert.deepEqual(
    helloAlpha.matches.map(match => match.sessionId),
    [alpha],
    'Archived chats are excluded by default',
  )
  assert.ok(helloAlpha.matches[0].snippets.length <= 3)
  assert.ok(helloAlpha.matches[0].snippets.length > 0)
  assert.ok(helloAlpha.matches[0].snippets.every(snippet => typeof snippet.messageSequence === 'number'))

  const withArchived = await service.search({ words: 'hello', workspaceId: 'workspace-a', includeArchived: true })
  assert.equal(
    withArchived.matches.some(match => match.sessionId === archived),
    true,
  )
  const workspaceFiltered = await service.search({ words: 'hello', workspaceId: 'workspace-b' })
  assert.deepEqual(
    workspaceFiltered.matches.map(match => match.sessionId),
    [beta],
  )

  for (let index = 0; index < 55; index += 1) {
    await seed('workspace-a', [{ role: 'user', content: `needle marker ${index}` }])
  }
  const many = await service.search({ words: 'needle' })
  assert.equal(many.matches.length, 50)
  assert.equal(many.total, 50)
  assert.ok(many.matches.every(match => match.snippets.length <= 3))

  const manual = await seed('workspace-a', [{ role: 'user', content: 'unrelated body' }])
  await harness.chats.patch(manual, { title: 'Unique Manual Title' })
  const byTitle = await service.search({ words: 'Unique Manual' })
  assert.equal(
    byTitle.matches.some(match => match.sessionId === manual),
    true,
  )
})

test('list projects active request status, reflects approval transitions with chats notices and sorts pinned first', async t => {
  const dir = await tempDir(t)
  const harness = openHarness(t, dir)
  const service = chatService(harness)
  const first = await harness.chats.create('workspace-a', selection)
  const second = await harness.chats.create('workspace-a', selection)
  const owner = { kind: 'chat', id: first.sessionId }
  await service.patch(first.sessionId, { pinned: true })
  harness.runs.admit({ requestId: 'req-active-status', owner, input: 'Check approval', selection })

  let listed = await service.list()
  assert.equal(listed[0].sessionId, first.sessionId)
  assert.equal(listed.find(item => item.sessionId === first.sessionId).activeRequestStatus, 'active')
  assert.equal(listed.find(item => item.sessionId === first.sessionId).queuedCount, 0)

  const before = harness.notices.length
  const change = harness.runs.approvals.create('req-active-status', {
    key: 'b'.repeat(64),
    operation: 'read-file',
    target: 'C:/notes.md',
    reason: 'Read notes',
  })
  listed = await service.list()
  assert.equal(listed.find(item => item.sessionId === first.sessionId).activeRequestStatus, 'waiting_approval')
  assert.ok(harness.notices.length > before, 'Approval wait publishes a chats notice')

  const beforeDecide = harness.notices.length
  harness.runs.approvals.decide('req-active-status', change.approval.approvalId, 'allow-once')
  listed = await service.list()
  assert.equal(listed.find(item => item.sessionId === first.sessionId).activeRequestStatus, 'active')
  assert.ok(harness.notices.length > beforeDecide, 'Approval decision publishes a chats notice')
  assert.equal(listed.find(item => item.sessionId === second.sessionId).activeRequestStatus, undefined)
})

test('ChatService workspace helpers report active chats and move or delete chats by workspace', async t => {
  const dir = await tempDir(t)
  const harness = openHarness(t, dir)
  const service = chatService(harness, { runs: cancellableRuns(harness) })
  const active = await harness.chats.create('workspace-a', selection)
  const idle = await harness.chats.create('workspace-a', selection)
  harness.runs.admit({
    requestId: 'req-workspace-active',
    owner: { kind: 'chat', id: active.sessionId },
    input: 'Busy workspace',
    selection,
  })
  assert.equal(await service.activeRequestSessionId('workspace-a'), active.sessionId)
  assert.equal(await service.activeRequestSessionId('workspace-b'), undefined)
  await service.moveToWorkspace('workspace-a', 'workspace-b')
  assert.equal((await harness.chats.getInfo(active.sessionId)).workspaceId, 'workspace-b')
  assert.equal((await harness.chats.getInfo(idle.sessionId)).workspaceId, 'workspace-b')
  await service.deleteWorkspaceChats('workspace-b')
  assert.equal((await harness.chats.list()).length, 0)
})
