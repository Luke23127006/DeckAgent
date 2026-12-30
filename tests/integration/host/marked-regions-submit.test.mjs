/**
 * Tests structured marked slide regions through drafts, request admission, history and run preparation:
 * draft save deduplication/clarity, Chat-mode submit without DRAFT_CONFLICT, draft clearing, persisted history
 * fields, empty-input rejection and the `<marked-slide-regions>` instruction block with resolved node text.
 * Environment: real Local Host HTTP server (`startApp` with fake OpenCode CLI and synchronous provider fixture)
 * plus in-process real `ChatRequestService` and `RunController` for run instruction assertions.
 * Run: `pnpm build && node --test tests/integration/host/marked-regions-submit.test.mjs`.
 * Expected values come from Wave 1 Task 02 marked-region requirements (FR-131).
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { DeckStore } from '@deckagent/deck'
import { resolveDesign } from '@deckagent/design'
import { PptxFormatAdapter } from '@deckagent/pptx-format'
import { decodeSlideDocument } from '@deckagent/presentation-document'
import { ChatRequestService } from '../../../apps/host/lib/types/modules/chats/index.js'
import { RunController } from '../../../apps/host/lib/types/runs/lifecycle/index.js'
import { RunFailure } from '../../../apps/host/lib/types/runs/ports.js'
import { finished, MemoryCredentials, runs, startApp, waitFor } from '../../fixtures/host/host-helpers.mjs'

const region = { slideId: 's1', nodeId: 'n1', subPath: 'items.0', label: 'Bullet 1' }

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-marked-regions-'))
  const f = await startApp(dir, {
    options: { providerAccess: { check: async () => {}, catalog: async () => ['model-a'] } },
  })
  t.after(async () => {
    await f.app.close()
    await rm(dir, { recursive: true, force: true })
  })
  await f.call('providers/test', 'PUT', {
    displayName: 'Fixture',
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:9/v1',
    key: 'fixture',
    models: ['model-a'],
    new: true,
    expectedVersion: (await f.call('settings')).data.providersVersion,
  })
  const chat = (await f.call('sessions', 'POST', { selection: { provider: 'test', model: 'model-a' } })).data
  return { ...f, sessionId: chat.sessionId }
}

test('Chat submit with markedRegions admits, clears the draft and saves the regions in history', async t => {
  const f = await fixture(t)
  const path = `sessions/${f.sessionId}`
  const saved = await f.call(`${path}/draft`, 'PUT', {
    text: 'Tighten headline',
    expectedRevision: 0,
    markedRegions: [region, { ...region, label: 'Duplicate label' }],
  })
  assert.equal(saved.status, 200, JSON.stringify(saved.data))
  assert.deepEqual(saved.data.markedRegions, [region])

  const accepted = await f.call('requests', 'POST', {
    sessionId: f.sessionId,
    input: 'Tighten headline',
    draftRevision: saved.data.revision,
    markedRegions: [region],
  })
  assert.equal(accepted.status, 202, JSON.stringify(accepted.data))
  assert.equal(accepted.data.requestId.startsWith('req-'), true)
  const events = await finished(f.client, accepted.data.requestId)
  assert.equal(events.at(-1).kind, 'status')
  assert.equal(events.at(-1).status, 'completed')
  assert.equal(
    events.some(event => event.errorCode === 'DRAFT_CONFLICT'),
    false,
  )

  const draft = await f.call(`${path}/draft`)
  assert.equal(draft.status, 200)
  assert.equal(draft.data.text, '')
  assert.equal(draft.data.markedRegions, undefined)
  assert.deepEqual(draft.data.attachmentIds, [])

  const history = await f.call(`${path}/history`)
  assert.equal(history.status, 200)
  const user = history.data.find(message => message.role === 'user')
  assert.equal(user.content, 'Tighten headline')
  assert.deepEqual(user.markedRegions, [region])

  const empty = await f.call('requests', 'POST', {
    sessionId: f.sessionId,
    input: '   ',
    markedRegions: [region],
  })
  assert.equal(empty.status, 400)
  assert.equal(empty.data.error.code, 'REQUEST_EMPTY')
})

test('a marked-region prefix in the submitted input does not cause DRAFT_CONFLICT', async t => {
  const f = await fixture(t)
  const path = `sessions/${f.sessionId}`
  const saved = await f.call(`${path}/draft`, 'PUT', {
    text: 'Tighten headline',
    expectedRevision: 0,
    markedRegions: [region],
  })
  assert.equal(saved.status, 200)
  const accepted = await f.call('requests', 'POST', {
    sessionId: f.sessionId,
    input: `[${region.slideId}/${region.label}]\nTighten headline`,
    draftRevision: saved.data.revision,
    markedRegions: [region],
  })
  assert.equal(accepted.status, 202, JSON.stringify(accepted.data))
  await finished(f.client, accepted.data.requestId)
  assert.equal((await f.call(`${path}/draft`)).data.text, '')
})

test('a marked region alone counts as a draft, survives text updates, clears explicitly and is visible in chat list', async t => {
  const f = await fixture(t)
  const path = `sessions/${f.sessionId}`
  const tooMany = Array.from({ length: 21 }, (_, index) => ({
    slideId: `slide-${index}`,
    nodeId: `node-${index}`,
    label: `Region ${index}`,
  }))
  const rejected = await f.call(`${path}/draft`, 'PUT', {
    text: '',
    expectedRevision: 0,
    markedRegions: tooMany,
  })
  assert.equal(rejected.status, 400)
  assert.equal(rejected.data.error.code, 'INVALID_REQUEST')

  const saved = await f.call(`${path}/draft`, 'PUT', {
    text: '',
    expectedRevision: 0,
    markedRegions: [region],
  })
  assert.equal(saved.status, 200)
  assert.deepEqual(saved.data.markedRegions, [region])
  const listed = (await f.call('sessions')).data.find(chat => chat.sessionId === f.sessionId)
  assert.equal(listed.hasDraft, true)

  const updated = await f.call(`${path}/draft`, 'PUT', {
    text: 'Now typed',
    expectedRevision: saved.data.revision,
  })
  assert.equal(updated.status, 200)
  assert.equal(updated.data.text, 'Now typed')
  assert.deepEqual(updated.data.markedRegions, [region])

  const cleared = await f.call(`${path}/draft`, 'PUT', {
    text: 'Now typed',
    expectedRevision: updated.data.revision,
    markedRegions: [],
  })
  assert.equal(cleared.status, 200)
  assert.equal(cleared.data.markedRegions, undefined)

  const empty = await f.call(`${path}/draft`, 'PUT', {
    text: '',
    expectedRevision: cleared.data.revision,
  })
  assert.equal(empty.status, 200)
  const after = (await f.call('sessions')).data.find(chat => chat.sessionId === f.sessionId)
  assert.equal(after.hasDraft, false)
})

function makeMemoryRunStore() {
  const records = new Map()
  const logs = new Map()
  return {
    records,
    admit(input) {
      const record = {
        ...input,
        status: 'active',
        historyStart: 0,
        startedAt: '2026-01-01T00:00:00.000Z',
        lastSequence: 0,
      }
      records.set(input.requestId, record)
      logs.set(input.requestId, [])
      return record
    },
    append(requestId, event) {
      const record = records.get(requestId)
      const saved = { ...event, requestId, sequence: ++record.lastSequence, timestamp: '2026-01-01T00:00:01.000Z' }
      logs.get(requestId).push(saved)
      return saved
    },
    finish(requestId, status, errorCode) {
      Object.assign(records.get(requestId), {
        status,
        ...(errorCode === undefined ? {} : { errorCode }),
      })
      return [this.append(requestId, { kind: 'status', status })]
    },
    get: requestId => records.get(requestId),
    events: requestId => logs.get(requestId) ?? [],
    text: () => '',
    activeFor: owner =>
      [...records.values()].find(record => record.owner.id === owner.id && record.status === 'active')?.requestId,
  }
}

function makeRequestService({ readSlideNodeText, captured, store }) {
  const selection = { provider: 'openai', model: 'gpt-4o' }
  const controller = new RunController({
    store,
    providers: { resolve: async value => ({ ...value, protocol: 'chat-completions', baseUrl: 'http://127.0.0.1' }) },
    runtime: {
      name: 'fixture',
      availability: async () => ({ available: true }),
      run: async input => {
        captured.push(input.instructions)
        return { status: 'completed', usage: { modelCalls: 1 } }
      },
    },
  })
  const service = new ChatRequestService({
    chats: { getInfo: async () => ({ selection }), read: async () => [] },
    providers: {
      providerSettings: () => [{ models: ['gpt-4o'] }],
      selectable: value => value.provider === 'openai' && value.model === 'gpt-4o',
    },
    runs: controller,
    deckPlanner: {
      prepare: async () => {
        throw new Error('unused')
      },
    },
    preflightResearch: async () => {},
    ...(readSlideNodeText === undefined ? {} : { readSlideNodeText }),
  })
  return { controller, service }
}

test('run preparation resolves an existing slide node into the marked-slide-regions instruction block', async t => {
  const store = makeMemoryRunStore()
  const captured = []
  const { controller, service } = makeRequestService({
    captured,
    store,
    readSlideNodeText: query =>
      query.sessionId === 'chat-1' && query.slideId === 's1' && query.nodeId === 'n1' && query.subPath === 'items.0'
        ? 'Revenue grew 12 percent this quarter'
        : undefined,
  })
  t.after(() => controller.close())
  const accepted = await service.submit({
    sessionId: 'chat-1',
    input: 'Tighten this bullet',
    markedRegions: [region],
  })
  await waitFor(() => captured.length > 0)
  const instructions = captured[0].join('\n')
  assert.match(instructions, /<marked-slide-regions>/)
  assert.match(instructions, /slideId="s1"/)
  assert.match(instructions, /nodeId="n1"/)
  assert.match(instructions, /subPath="items\.0"/)
  assert.match(instructions, /label="Bullet 1"/)
  assert.match(instructions, /Revenue grew 12 percent this quarter/)
  await waitFor(() => controller.get(accepted.requestId).status === 'completed')
  assert.deepEqual(store.records.get(accepted.requestId).markedRegions, [region])
})

test('run preparation reports a missing slide node without throwing and bounds long excerpts', async t => {
  const store = makeMemoryRunStore()
  const captured = []
  const { controller, service } = makeRequestService({
    captured,
    store,
    readSlideNodeText: query => {
      if (query.slideId === 'long') return 'x'.repeat(600)
      if (query.slideId === 'broken') throw new Error('deck read failed')
      return undefined
    },
  })
  t.after(() => controller.close())
  const accepted = await service.submit({
    sessionId: 'chat-1',
    input: 'Fix marked regions',
    markedRegions: [
      { slideId: 'gone', nodeId: 'missing', label: 'Old node' },
      { slideId: 'broken', nodeId: 'missing-too', label: 'Broken read' },
      { slideId: 'long', nodeId: 'n2', label: 'Long text' },
    ],
  })
  await waitFor(() => captured.length > 0)
  const instructions = captured[0].join('\n')
  assert.equal(instructions.split('node not found in latest revision').length - 1, 2)
  assert.ok(instructions.includes('x'.repeat(500)))
  assert.equal(instructions.includes('x'.repeat(501)), false)
  await waitFor(() => controller.get(accepted.requestId).status === 'completed')
  assert.equal(controller.get(accepted.requestId).status, 'completed')
})

test('ChatRequestService rejects whitespace input even when markedRegions are present', async () => {
  const store = makeMemoryRunStore()
  const captured = []
  const { controller, service } = makeRequestService({
    captured,
    store,
    readSlideNodeText: () => 'unused',
  })
  await assert.rejects(
    service.submit({ sessionId: 'chat-1', input: '   ', markedRegions: [region] }),
    error => error instanceof RunFailure && error.code === 'REQUEST_EMPTY',
  )
  await assert.rejects(
    service.submit({ sessionId: 'chat-1', input: `[${region.slideId}/${region.label}]\n`, markedRegions: [region] }),
    error => error instanceof RunFailure && error.code === 'REQUEST_EMPTY',
  )
  assert.equal(store.records.size, 0)
  await controller.close()
})

test('the Host resolver reads the latest published slide document, includes node text and handles missing nodes', {
  timeout: 60000,
}, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'da-marked-regions-'))
  let f
  t.after(async () => {
    await f?.app.close()
    await rm(dir, { recursive: true, force: true })
  })
  const credentials = new MemoryCredentials()
  const options = { providerAccess: { check: async () => {}, catalog: async () => ['model-a'] } }
  f = await startApp(dir, { credentials, options })
  await f.call('providers/test', 'PUT', {
    displayName: 'Fixture',
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:9/v1',
    key: 'fixture',
    models: ['model-a'],
    new: true,
    expectedVersion: (await f.call('settings')).data.providersVersion,
  })
  const sessionId = (await f.call('sessions', 'POST', { selection: { provider: 'test', model: 'model-a' } })).data
    .sessionId
  await f.app.close()

  const dbPath = join(dir, 'data', 'db', 'decks.sqlite')
  const artifactRoot = join(dir, 'data', 'files', 'decks')
  mkdirSync(artifactRoot, { recursive: true })
  const adapter = new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })
  const design = resolveDesign()
  const document = decodeSlideDocument({
    schemaVersion: 1,
    slideId: 's1',
    title: 'Quarterly Review',
    layoutIntent: 'title-body',
    nodes: [
      { id: 'n1', kind: 'bullets', items: ['Old bullet one', 'Old bullet two'] },
      { id: 'n2', kind: 'text', text: 'Supporting line' },
    ],
    provenance: [
      { text: 'Quarterly Review', kind: 'wording', origin: 'user' },
      { text: 'Old bullet one', kind: 'wording', origin: 'user' },
      { text: 'Old bullet two', kind: 'wording', origin: 'user' },
      { text: 'Supporting line', kind: 'wording', origin: 'user' },
    ],
  })
  const source = adapter.context({ design, layoutId: 'title-body', assets: [], document }).starter
  const built = await adapter.build(source, { design, layoutId: 'title-body', assets: [], document })
  const digest = createHash('sha256').update(built.bytes).digest('hex')
  const seedStore = new DeckStore(dbPath, { formats: [adapter], artifactRoot })
  seedStore.confirm(sessionId, { outlineId: 'out-marked', slides: [{ slideId: 's1', title: 'Quarterly Review' }] })
  seedStore.close()
  writeFileSync(join(artifactRoot, 'artifact-00000000-0000-4000-8000-000000000002.pptx'), built.bytes)
  const db = new DatabaseSync(dbPath)
  db.prepare('UPDATE slides SET revision=1 WHERE session_id=? AND slide_id=?').run(sessionId, 's1')
  db.prepare('INSERT INTO revisions VALUES(?,?,?,?)').run(sessionId, 's1', 1, '')
  db.prepare('INSERT INTO artifact_revisions VALUES(?,?,?,?,?,?)').run(
    sessionId,
    's1',
    1,
    'artifact-00000000-0000-4000-8000-000000000002',
    digest,
    JSON.stringify({
      policyVersion: built.descriptor.policyVersion,
      artifact: built.descriptor,
      document,
      nativeSource: source,
      sourceDigest: createHash('sha256').update(source).digest('hex'),
      assets: [],
      design,
      layoutId: 'title-body',
      sourceRefs: [],
      provenance: document.provenance,
      imageOmissions: [],
      regions: built.regions,
      layoutWarnings: built.layoutWarnings,
    }),
  )
  db.close()

  f = await startApp(dir, { credentials, options })
  const path = `sessions/${sessionId}`
  const saved = await f.call(`${path}/draft`, 'PUT', {
    text: 'Tighten this bullet',
    expectedRevision: 0,
    markedRegions: [region],
  })
  assert.equal(saved.status, 200)
  const accepted = await f.call('requests', 'POST', {
    sessionId,
    input: 'Tighten this bullet',
    draftRevision: saved.data.revision,
    markedRegions: [region],
  })
  assert.equal(accepted.status, 202)
  await finished(f.client, accepted.data.requestId)
  const firstPrompt = runs(f.log).at(-1).configPrompt
  assert.match(firstPrompt, /<marked-slide-regions>/)
  assert.match(firstPrompt, /slideId="s1"/)
  assert.match(firstPrompt, /nodeId="n1"/)
  assert.match(firstPrompt, /subPath="items\.0"/)
  assert.match(firstPrompt, /label="Bullet 1"/)
  assert.match(firstPrompt, /Old bullet one/)

  const nextDraft = await f.call(`${path}/draft`)
  const missingRegion = { slideId: 's1', nodeId: 'gone', label: 'Removed node' }
  const savedMissing = await f.call(`${path}/draft`, 'PUT', {
    text: 'Fix the removed node',
    expectedRevision: nextDraft.data.revision,
    markedRegions: [missingRegion],
  })
  assert.equal(savedMissing.status, 200)
  const missingAccepted = await f.call('requests', 'POST', {
    sessionId,
    input: 'Fix the removed node',
    draftRevision: savedMissing.data.revision,
    markedRegions: [missingRegion],
  })
  assert.equal(missingAccepted.status, 202)
  await finished(f.client, missingAccepted.data.requestId)
  const missingPrompt = runs(f.log).at(-1).configPrompt
  assert.match(missingPrompt, /node not found in latest revision/)
})
