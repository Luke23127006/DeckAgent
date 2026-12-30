/**
 * Tests volatile per-chat draft storage (FR-038): isolation per chat, 16,000-codepoint limit, marked regions
 * deduplication and admission clearing, and in-memory lifetime.
 * Environment: in-process Node test runner against the real MemoryDraftStore and AttachmentService (no mocks or
 * external services; only storage boundaries are inert doubles).
 * Run: `pnpm build && node --test tests/unit/host/draft-store.test.mjs` (also in `pnpm test:unit`).
 * Expected results: literal values derived from FR-038, FR-131 draft requirements and AttachmentError codes.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { AttachmentService, MemoryDraftStore } from '../../../apps/host/lib/types/modules/attachments/index.js'

test('drafts belong to one chat each, are capped, and live only in memory', () => {
  const drafts = new MemoryDraftStore()
  drafts.set('a', 'Draft A')
  drafts.set('b', 'Draft B')
  assert.equal(drafts.get('a'), 'Draft A')
  assert.equal(drafts.get('b'), 'Draft B')
  assert.equal(drafts.get('c'), '')
  drafts.set('a', '')
  assert.equal(drafts.get('a'), '')
  assert.equal(drafts.get('b'), 'Draft B')
  assert.equal(drafts.set('a', 'đ'.repeat(16000)).length, 16000)
  assert.throws(() => drafts.set('a', 'x'.repeat(16001)), { code: 'DRAFT_TOO_LARGE' })
  assert.equal(new MemoryDraftStore().get('b'), '', 'A new store, as after a restart, keeps no draft')
})

test('draft marked regions deduplicate by slide, node and subPath, keep first order, and cap at 20', () => {
  const drafts = new MemoryDraftStore()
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
  assert.deepEqual(drafts.snapshot('a'), saved)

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
})

test('marked regions alone make a draft, and admission clears text, attachments and marked regions', () => {
  const drafts = new MemoryDraftStore()
  const region = { slideId: 'slide-1', nodeId: 'node-1', label: 'Headline' }
  drafts.save('a', { text: '   ', attachmentIds: [], markedRegions: [region] }, 0)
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

  drafts.save('a', { text: 'Tighten headline', attachmentIds: [], markedRegions: [region] }, 1)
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
  assert.equal(drafts.hasDraft('a'), false)

  drafts.save('a', { text: '', attachmentIds: [], markedRegions: [region] }, 3)
  assert.equal(drafts.clear('a', 3), false, 'Only the exact submitted revision clears')
  assert.deepEqual(drafts.snapshot('a').markedRegions, [region])
  assert.equal(drafts.clear('a', 4), true)
  assert.equal(drafts.hasDraft('a'), false)
})
