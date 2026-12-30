/**
 * Tests durable per-chat drafts in `sessions.sqlite`: isolated state, 16,000-codepoint limit, marked-region and
 * context-reference preservation, the two-counter revision/notice contract, admission clearing, delete and TTL prune.
 * Environment: real `ChatDatabase` in a temporary directory, `SqliteDraftStore`, and in-process `AttachmentService`;
 * the clock is injected through the store constructor so TTL assertions never read real time.
 * Run: `pnpm build && node --test tests/unit/host/draft-store.test.mjs` (also in `pnpm test:unit`).
 * Expected results: literal values from Wave 2 Task 06 draft requirements and FR-038/FR-131 draft behavior.
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { ChatDatabase } from '../../../apps/host/lib/types/db/index.js'
import { SqliteChatStore } from '../../../apps/host/lib/types/modules/chats/index.js'
import { AttachmentService, SqliteDraftStore } from '../../../apps/host/lib/types/modules/attachments/index.js'

const attachmentId = 'att-11111111-1111-4111-8111-111111111111'

async function fixture(t, now = () => '2026-01-01T00:00:00.000Z') {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-draft-store-'))
  const db = new ChatDatabase(join(dir, 'sessions.sqlite'))
  const chats = new SqliteChatStore(db)
  await chats.open('a')
  await chats.open('b')
  const drafts = new SqliteDraftStore(db, undefined, now)
  t.after(async () => {
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  return { dir, db, chats, drafts }
}

test('draft state, revision and context survive a database restart while touch changes only the notice version', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-draft-reopen-'))
  const path = join(dir, 'sessions.sqlite')
  const db = new ChatDatabase(path)
  const chats = new SqliteChatStore(db)
  await chats.open('a')
  await chats.open('b')

  const changes = []
  const drafts = new SqliteDraftStore(
    db,
    (sessionId, version) => changes.push([sessionId, version]),
    () => '2026-06-01T12:00:00.000Z',
  )
  const regions = [
    { slideId: 'slide-1', nodeId: 'node-1', subPath: 'items.0', label: 'First bullet' },
    { slideId: 'slide-2', nodeId: 'node-2', label: 'Headline' },
  ]
  const contextRefs = [
    { kind: 'workspace-file', path: 'docs/notes.md', label: 'Notes' },
    { kind: 'attachment', attachmentId, label: 'Data' },
    { kind: 'slide', slideId: 'slide-1' },
  ]
  const saved = drafts.save(
    'a',
    {
      text: 'Tighten headline',
      attachmentIds: [attachmentId],
      markedRegions: regions,
      contextRefs,
      publicResearch: true,
    },
    0,
  )
  assert.deepEqual(saved, {
    text: 'Tighten headline',
    attachmentIds: [attachmentId],
    markedRegions: regions,
    contextRefs,
    publicResearch: true,
    revision: 1,
  })
  assert.equal(drafts.version('a'), 1)
  assert.deepEqual(changes, [['a', 1]])
  assert.equal(drafts.get('b'), '')
  assert.equal(drafts.hasDraft('a'), true)
  assert.equal(drafts.hasDraft('b'), false)

  assert.equal(drafts.touch('a'), 2)
  assert.deepEqual(changes.at(-1), ['a', 2])
  assert.equal(drafts.version('a'), 2)
  assert.deepEqual(drafts.snapshot('a'), saved, 'touch leaves revision and stored draft unchanged')
  db.close()

  const reopened = new ChatDatabase(path)
  t.after(async () => {
    reopened.close()
    await rm(dir, { recursive: true, force: true })
  })
  const restored = new SqliteDraftStore(reopened)
  assert.deepEqual(restored.snapshot('a'), saved)
  assert.equal(restored.get('a'), 'Tighten headline')
  assert.equal(restored.hasDraft('a'), true)
  assert.equal(restored.version('a'), 0, 'notice versions are process-local and restart at zero')
})

test('drafts cap code points, reject stale revisions, deduplicate regions and keep context references', async t => {
  const { drafts } = await fixture(t)
  const duplicated = [
    { slideId: 'slide-1', nodeId: 'node-1', subPath: 'items.0', label: 'First bullet' },
    { slideId: 'slide-2', nodeId: 'node-2', label: 'Headline' },
    { slideId: 'slide-1', nodeId: 'node-1', subPath: 'items.0', label: 'Same region again' },
    { slideId: 'slide-1', nodeId: 'node-1', label: 'Whole node' },
  ]
  const saved = drafts.save('a', { text: 'Tighten headline', attachmentIds: [], markedRegions: duplicated }, 0)
  assert.equal(saved.revision, 1)
  assert.deepEqual(saved.markedRegions, [
    { slideId: 'slide-1', nodeId: 'node-1', subPath: 'items.0', label: 'First bullet' },
    { slideId: 'slide-2', nodeId: 'node-2', label: 'Headline' },
    { slideId: 'slide-1', nodeId: 'node-1', label: 'Whole node' },
  ])

  const many = Array.from({ length: 25 }, (_, index) => ({
    slideId: `slide-${index}`,
    nodeId: `node-${index}`,
    label: `Region ${index}`,
  }))
  const capped = drafts.save('a', { text: 'Tighten headline', attachmentIds: [], markedRegions: many }, 1)
  assert.equal(capped.revision, 2)
  assert.equal(capped.markedRegions.length, 20)
  assert.deepEqual(capped.markedRegions[0], many[0])
  assert.deepEqual(capped.markedRegions[19], many[19])

  assert.throws(() => drafts.save('a', { text: '', attachmentIds: [], markedRegions: many }, 1), {
    code: 'DRAFT_CONFLICT',
  })
  assert.equal(drafts.snapshot('a').markedRegions?.length, 20, 'A stale save keeps the marked regions')

  const refs = [
    { kind: 'workspace-file', path: 'notes.md', label: 'Notes' },
    { kind: 'workspace-file', path: 'notes.md', label: 'Duplicate path' },
    { kind: 'workspace-folder', path: 'docs' },
    { kind: 'attachment', attachmentId },
    { kind: 'slide', slideId: 'slide-1' },
  ]
  const referenced = drafts.save('a', { text: 'Use context', attachmentIds: [], contextRefs: refs }, 2)
  assert.equal(referenced.revision, 3)
  assert.deepEqual(referenced.contextRefs, [refs[0], refs[2], refs[3], refs[4]])
  assert.throws(
    () => drafts.save('a', { text: 'bad', attachmentIds: [], contextRefs: [{ kind: 'workspace-file', path: '' }] }, 3),
    { code: 'INVALID_REQUEST' },
  )
  assert.throws(() => drafts.save('a', { text: 'bad', attachmentIds: [], publicResearch: 'yes' }, 3), {
    code: 'INVALID_REQUEST',
  })

  drafts.save('b', { text: '', attachmentIds: [] }, 0)
  assert.equal(drafts.set('b', 'đ'.repeat(16000)).length, 16000)
  assert.throws(() => drafts.set('b', 'x'.repeat(16001)), { code: 'DRAFT_TOO_LARGE' })
  assert.deepEqual(drafts.snapshot('a').contextRefs, [refs[0], refs[2], refs[3], refs[4]])
})

test('attachment mutations bump revision and preserve text, marked regions, context and public research', async t => {
  const { drafts } = await fixture(t)
  const region = { slideId: 'slide-1', nodeId: 'node-1', label: 'Headline' }
  const refs = [{ kind: 'workspace-file', path: 'notes.md' }]
  drafts.save(
    'a',
    { text: 'Draft', attachmentIds: [], markedRegions: [region], contextRefs: refs, publicResearch: true },
    0,
  )
  assert.equal(drafts.version('a'), 1)
  drafts.touch('a')
  assert.equal(drafts.version('a'), 2)

  const appended = drafts.appendAttachment('a', attachmentId, 1)
  assert.equal(appended.revision, 2)
  assert.equal(drafts.version('a'), 3)
  assert.deepEqual(appended.attachmentIds, [attachmentId])
  assert.deepEqual(appended.markedRegions, [region])
  assert.deepEqual(appended.contextRefs, refs)
  assert.equal(appended.publicResearch, true)

  const removed = drafts.removeAttachment('a', attachmentId, 2)
  assert.equal(removed.revision, 3)
  assert.equal(drafts.version('a'), 4)
  assert.deepEqual(removed.attachmentIds, [])

  assert.equal(drafts.clear('a', 2), false, 'Only the exact submitted revision clears')
  assert.equal(drafts.version('a'), 4)
  assert.equal(drafts.clear('a', 3), true)
  assert.equal(drafts.version('a'), 5)
  assert.deepEqual(drafts.snapshot('a'), { text: '', attachmentIds: [], revision: 4 })
  assert.equal(drafts.hasDraft('a'), false)
})

test('marked regions alone make a draft, and admission clears text, attachments, context and marked regions', async t => {
  const { drafts } = await fixture(t)
  const region = { slideId: 'slide-1', nodeId: 'node-1', label: 'Headline' }
  const refs = [{ kind: 'workspace-file', path: 'notes.md' }]
  drafts.save(
    'a',
    { text: '   ', attachmentIds: [], markedRegions: [region], contextRefs: refs, publicResearch: true },
    0,
  )
  assert.equal(drafts.hasDraft('a'), true)
  assert.equal(drafts.get('a'), '   ')

  const service = new AttachmentService(
    { getInfo: async () => ({ workspaceId: 'default' }) },
    {},
    drafts,
    {},
    {},
    { files: 10, bytes: 1024 },
  )
  assert.throws(
    () => service.admitDraft({ sessionId: 'a', input: '   ', draftRevision: 1, draftText: '   ' }, () => 'unused'),
    { code: 'REQUEST_EMPTY' },
  )
  assert.deepEqual(drafts.snapshot('a').markedRegions, [region], 'A refused admission keeps the draft')

  drafts.save(
    'a',
    { text: 'Tighten headline', attachmentIds: [], markedRegions: [region], contextRefs: refs, publicResearch: true },
    1,
  )
  assert.throws(
    () =>
      service.admitDraft(
        { sessionId: 'a', input: 'Tighten headline', draftRevision: 1, draftText: 'Tighten headline' },
        () => 'unused',
      ),
    { code: 'DRAFT_CONFLICT' },
  )
  assert.equal(drafts.snapshot('a').text, 'Tighten headline')
  assert.deepEqual(drafts.snapshot('a').markedRegions, [region])
  assert.deepEqual(drafts.snapshot('a').contextRefs, refs)
  assert.equal(drafts.snapshot('a').publicResearch, true)

  assert.throws(
    () =>
      service.admitDraft(
        { sessionId: 'a', input: 'Tighten headline', draftRevision: 2, draftText: 'Tighten headline' },
        () => {
          throw new Error('ADMISSION_FAILED')
        },
      ),
    /ADMISSION_FAILED/,
  )
  assert.deepEqual(drafts.snapshot('a'), {
    text: 'Tighten headline',
    attachmentIds: [],
    markedRegions: [region],
    contextRefs: refs,
    publicResearch: true,
    revision: 2,
  })

  let admittedInput
  const result = service.admitDraft(
    { sessionId: 'a', input: 'Tighten headline', draftRevision: 2, draftText: 'Tighten headline' },
    input => {
      admittedInput = input
      return 'admitted'
    },
  )
  assert.equal(result, 'admitted')
  assert.equal(admittedInput.draftText, 'Tighten headline')
  assert.deepEqual(drafts.snapshot('a'), { text: '', attachmentIds: [], revision: 3 })
  assert.equal(drafts.snapshot('a').contextRefs, undefined)
  assert.equal(drafts.snapshot('a').publicResearch, undefined)
  assert.equal(drafts.hasDraft('a'), false)

  drafts.save('a', { text: '', attachmentIds: [], markedRegions: [region] }, 3)
  assert.equal(drafts.clear('a', 3), false, 'Only the exact submitted revision clears')
  assert.deepEqual(drafts.snapshot('a').markedRegions, [region])
  assert.equal(drafts.clear('a', 4), true)
  assert.equal(drafts.hasDraft('a'), false)
})

test('delete removes one chat draft and pruneExpired deletes only drafts older than the cutoff', async t => {
  let now = '2026-01-01T00:00:00.000Z'
  const { drafts } = await fixture(t, () => now)
  drafts.save('a', { text: 'old', attachmentIds: [] }, 0)
  now = '2026-01-02T00:00:00.000Z'
  drafts.save('b', { text: 'recent', attachmentIds: [] }, 0)

  assert.equal(drafts.pruneExpired('2026-01-02T00:00:00.000Z'), 1)
  assert.deepEqual(drafts.snapshot('a'), { text: '', attachmentIds: [], revision: 0 })
  assert.equal(drafts.get('b'), 'recent')

  drafts.delete('b')
  assert.deepEqual(drafts.snapshot('b'), { text: '', attachmentIds: [], revision: 0 })
  assert.equal(drafts.hasDraft('b'), false)
})
