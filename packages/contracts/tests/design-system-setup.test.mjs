/**
 * Tests: the boundary decoders of the design system setup in `@deckagent/host-contracts`.
 * Environment: the built package in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/contracts/tests/design-system-setup.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-096, FR-097.b, FR-135.c, FR-135.d) and the Decisions of
 * docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decodeBrandFileList,
  decodeBrandFileView,
  decodeDesignSystemProposalStart,
  decodeDesignSystemProposalView,
  decodeDesignSystemSaveBody,
  decodeDesignSystemSaveResult,
  RequestValidationError,
} from '../lib/index.js'

const theme = {
  'color.background': '#FFFFFF',
  'color.surface': '#F1F5F9',
  'color.text': '#0F172A',
  'color.muted': '#475569',
  'color.accent': '#F26B1D',
  'color.onAccent': '#FFFFFF',
  'color.border': '#CBD5E1',
  'font.heading': 'system-ui, sans-serif',
  'font.body': 'system-ui, sans-serif',
  'type.display': 48,
  'type.heading': 36,
  'type.body': 24,
  'type.caption': 16,
  'space.unit': 8,
  'type.lineHeight': 1.35,
}

const sources = Object.fromEntries(Object.keys(theme).map(role => [role, role === 'color.accent' ? 'words' : 'kept']))

const start = {
  setupId: 'setup-1',
  selection: { provider: 'test', model: 'model-a' },
  words: 'Accent is #F26B1D.',
  from: { id: 'deckagent-neutral', version: 1 },
  change: false,
}

const proposal = {
  from: { id: 'deckagent-neutral', version: 1, name: 'DeckAgent Neutral' },
  target: null,
  theme,
  sources,
  rules: ['One idea per slide.'],
  notUsed: [
    { kind: 'other', text: 'Animate each chart.', reason: 'Slides have no motion.', from: null },
    { kind: 'font', role: 'font.heading', value: 'Bahnschrift SemiBold' },
  ],
  conflicts: [],
  fileSources: {},
  ruleSources: [null],
}

const fileProposal = {
  ...proposal,
  sources: { ...sources, 'color.accent': 'file' },
  fileSources: { 'color.accent': { file: 'brand.pdf', location: 'p. 3' } },
  ruleSources: [{ file: 'brand.pdf', location: 'p. 4' }],
}

const view = {
  requestId: 'req-1',
  setupId: 'setup-1',
  status: 'proposed',
  selection: { provider: 'test', model: 'model-a' },
  errorCode: null,
  proposal,
}

const refused = error => error instanceof RequestValidationError && error.code === 'INVALID_REQUEST'

test('A reading start has a setup ID, a model, words of at most 16000 characters and a starting design system', () => {
  assert.deepEqual(decodeDesignSystemProposalStart(start), start)
  assert.equal(decodeDesignSystemProposalStart({ ...start, words: 'a'.repeat(16000) }).words.length, 16000)
  assert.equal(decodeDesignSystemProposalStart({ ...start, words: '   ' }).words, '   ')
  for (const value of [
    { ...start, words: 'a'.repeat(16001) },
    { ...start, setupId: 'setup 1' },
    { ...start, from: { id: 'Acme', version: 1 } },
    { ...start, from: { id: 'deckagent-neutral', version: 0 } },
    { ...start, change: 'no' },
    { ...start, extra: true },
  ])
    assert.throws(() => decodeDesignSystemProposalStart(value), refused)
})

test('A save body has a request ID, a name or null, and the list version', () => {
  assert.deepEqual(decodeDesignSystemSaveBody({ requestId: 'req-1', name: 'Acme', expectedVersion: 3 }), {
    requestId: 'req-1',
    name: 'Acme',
    expectedVersion: 3,
  })
  assert.equal(decodeDesignSystemSaveBody({ requestId: 'req-1', name: null, expectedVersion: 0 }).name, null)
  for (const value of [
    { requestId: 'req-1', expectedVersion: 3 },
    { requestId: 'req-1', name: 'Acme', expectedVersion: -1 },
    { requestId: 'req 1', name: 'Acme', expectedVersion: 3 },
  ])
    assert.throws(() => decodeDesignSystemSaveBody(value), refused)
})

test('A proposal view has a proposal only when it is proposed, and an error code only when it failed', () => {
  assert.deepEqual(decodeDesignSystemProposalView(view), view)
  const reading = { ...view, status: 'reading', proposal: null }
  assert.deepEqual(decodeDesignSystemProposalView(reading), reading)
  const failed = { ...view, status: 'failed', errorCode: 'DESIGN_PROPOSAL_MISSING', proposal: null }
  assert.deepEqual(decodeDesignSystemProposalView(failed), failed)
  for (const value of [
    { ...view, proposal: null },
    { ...view, status: 'reading' },
    { ...view, status: 'failed', proposal: null },
    { ...view, errorCode: 'HOST_ERROR' },
    { ...view, proposal: { ...proposal, notUsed: [{ kind: 'font', role: 'color.accent', value: 'x' }] } },
    { ...view, proposal: { ...proposal, conflicts: [{ subject: 'color.accent', values: ['#F26B1D'] }] } },
  ])
    assert.throws(() => decodeDesignSystemProposalView(value), /INVALID_RESPONSE/)
})

test('A save result has the saved reference and the list', () => {
  const result = {
    saved: { id: 'ds-1', version: 1 },
    list: {
      version: 4,
      designSystems: [
        {
          id: 'ds-1',
          version: 1,
          name: 'Acme',
          origin: 'custom',
          theme,
          rules: [],
          brandAssets: [],
          savedAt: '2026-12-07T10:00:00.000Z',
        },
      ],
    },
  }
  assert.deepEqual(decodeDesignSystemSaveResult(result), result)
  assert.throws(() => decodeDesignSystemSaveResult({ ...result, saved: { id: 'ds-1' } }), /INVALID_RESPONSE/)
})

const file = { fileId: 'bf-1', name: 'brand.pdf', byteSize: 2048, state: 'ready', rejectionCode: null, read: true }

const rejectedFile = {
  ...file,
  fileId: 'bf-2',
  name: 'a.exe',
  state: 'rejected',
  rejectionCode: 'ATTACHMENT_TYPE_UNSUPPORTED',
  read: false,
}

test('A brand file has an ID, a name, a size, a state and a rejection code only when it is rejected', () => {
  assert.deepEqual(decodeBrandFileView(file), file)
  assert.deepEqual(decodeBrandFileView(rejectedFile), rejectedFile)
  for (const value of [
    { ...file, fileId: 'file-1' },
    { ...file, name: '' },
    { ...file, byteSize: -1 },
    { ...file, state: 'rejected' },
    { ...rejectedFile, rejectionCode: null },
    { ...rejectedFile, read: true },
    { ...file, extra: true },
  ])
    assert.throws(() => decodeBrandFileView(value), /INVALID_RESPONSE/)
})

test('A brand file list has the setup ID and the files', () => {
  const list = { setupId: 'setup-1', files: [file, rejectedFile] }
  assert.deepEqual(decodeBrandFileList(list), list)
  assert.throws(() => decodeBrandFileList({ setupId: 'setup 1', files: [] }), /INVALID_RESPONSE/)
  assert.throws(() => decodeBrandFileList({ setupId: 'setup-1', files: [{ ...file, extra: 1 }] }), /INVALID_RESPONSE/)
})

test('A proposal names the file and the location of each value and rule that a file gives', () => {
  const result = decodeDesignSystemProposalView({ ...view, proposal: fileProposal })
  assert.deepEqual(result.proposal.fileSources, { 'color.accent': { file: 'brand.pdf', location: 'p. 3' } })
  assert.deepEqual(result.proposal.ruleSources, [{ file: 'brand.pdf', location: 'p. 4' }])
  assert.equal(result.proposal.sources['color.accent'], 'file')
  for (const bad of [
    { ...fileProposal, fileSources: { 'color.accent': { file: '', location: 'p. 3' } } },
    { ...fileProposal, fileSources: { 'color.unknown': { file: 'brand.pdf', location: 'p. 3' } } },
    { ...fileProposal, ruleSources: [{ file: 'brand.pdf' }] },
    { ...fileProposal, sources: { ...sources, 'color.accent': 'brand' } },
  ])
    assert.throws(() => decodeDesignSystemProposalView({ ...view, proposal: bad }), /INVALID_RESPONSE/)
})
