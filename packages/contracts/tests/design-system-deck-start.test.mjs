/**
 * Tests: the logo placement, the start from a deck and the deck list in the boundary decoders of
 * `@deckagent/host-contracts`.
 * Environment: the built package in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/contracts/tests/design-system-deck-start.test.mjs
 * Expected values source: docs/UCs/design-systems.md (UC-010.A11, BR-017.V8, FR-097.h, FR-099.h) and the Decisions
 * of docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decodeDeckStartList,
  decodeDesignSystemList,
  decodeDesignSystemProposalStart,
  decodeDesignSystemProposalView,
  decodeDesignSystemSaveBody,
  RequestValidationError,
} from '../lib/index.js'

const theme = {
  'color.background': '#FFFFFF',
  'color.surface': '#F1F5F9',
  'color.text': '#0F172A',
  'color.muted': '#475569',
  'color.accent': '#E4572E',
  'color.accent2': '#0D9488',
  'color.accent3': '#D97706',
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

const placement = { corner: 'top-right', size: 'medium' }
const logo = { id: `ba-${'a'.repeat(64)}`, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null }

const heading = {
  id: `ba-${'b'.repeat(64)}`,
  kind: 'font',
  name: 'Brand.ttf',
  mediaType: 'font/ttf',
  role: 'font.heading',
}

const system = {
  id: 'ds-1',
  version: 1,
  name: 'Acme',
  origin: 'custom',
  theme,
  rules: [],
  brandAssets: [logo, heading],
  frame: [],
  savedAt: '2026-12-10T00:00:00.000Z',
}

const list = brandAssets => ({ version: 1, designSystems: [{ ...system, brandAssets }] })
const sources = Object.fromEntries(Object.keys(theme).map(role => [role, 'kept']))

const proposal = {
  from: { id: 'deckagent-neutral', version: 1, name: 'Quarterly review' },
  target: null,
  theme,
  sources,
  rules: [],
  notUsed: [],
  conflicts: [],
  fileSources: {},
  ruleSources: [],
  brandAssets: [{ ...logo, placement }],
  deck: 'chat-1',
  logoPlacementFrom: 'words',
  logoPlacementFile: null,
  frame: [],
  frameFrom: null,
  frameFile: null,
  slideLayout: null,
  slideLayoutFrom: null,
  slideLayoutFile: null,
}

const view = proposal => ({
  requestId: 'req-1',
  setupId: 'setup-1',
  status: 'proposed',
  selection: { provider: 'test', model: 'model-a' },
  errorCode: null,
  proposal,
})

const start = {
  setupId: 'setup-1',
  selection: { provider: 'test', model: 'model-a' },
  words: '',
  from: { id: 'deckagent-neutral', version: 1 },
  change: false,
}

const deck = {
  sessionId: 'chat-1',
  title: 'Quarterly review',
  workspaceId: 'ws-1',
  updatedAt: '2026-12-10T08:00:00.000Z',
  designSystem: { id: 'deckagent-neutral', version: 1 },
  theme,
  rules: ['One idea per slide.'],
  brandAssets: [{ ...logo, placement }],
  frame: [],
  slideLayout: null,
}

const refused = error => error instanceof RequestValidationError && error.code === 'INVALID_REQUEST'

test('A logo can have a placement, and a font cannot', () => {
  assert.deepEqual(decodeDesignSystemList(list([{ ...logo, placement }, heading])).designSystems[0].brandAssets, [
    { ...logo, placement },
    heading,
  ])
  assert.deepEqual(decodeDesignSystemList(list([logo])).designSystems[0].brandAssets, [logo])
  for (const brandAssets of [
    [{ ...heading, placement }],
    [{ ...logo, placement: { corner: 'center', size: 'medium' } }],
    [{ ...logo, placement: { corner: 'top-left', size: 'huge' } }],
    [{ ...logo, placement: { ...placement, extra: 1 } }],
  ])
    assert.throws(() => decodeDesignSystemList(list(brandAssets)), /INVALID_RESPONSE/)
})

test('A start can name a deck only for a new design system', () => {
  assert.deepEqual(decodeDesignSystemProposalStart({ ...start, deck: 'chat-1' }), { ...start, deck: 'chat-1' })
  assert.deepEqual(decodeDesignSystemProposalStart(start), start)
  for (const value of [
    { ...start, deck: 'chat 1' },
    { ...start, deck: '' },
    { ...start, deck: 'chat-1', change: true },
  ])
    assert.throws(() => decodeDesignSystemProposalStart(value), refused)
})

test('Only a revision can carry the place that the user chose for the logo', () => {
  const revision = { ...start, previousRequestId: 'req-1', logoPlacement: placement }
  assert.deepEqual(decodeDesignSystemProposalStart(revision), revision)
  for (const value of [
    { ...start, logoPlacement: placement },
    { ...revision, logoPlacement: { corner: 'top-left' } },
    { ...revision, logoPlacement: null },
  ])
    assert.throws(() => decodeDesignSystemProposalStart(value), refused)
})

test('A proposal names the deck and the source of the logo placement', () => {
  assert.deepEqual(decodeDesignSystemProposalView(view(proposal)), view(proposal))
  const file = { file: 'brand.pdf', location: 'p. 2' }
  const fromFile = { ...proposal, logoPlacementFrom: 'file', logoPlacementFile: file }
  assert.deepEqual(decodeDesignSystemProposalView(view(fromFile)), view(fromFile))
  const none = { ...proposal, deck: null, brandAssets: [logo], logoPlacementFrom: null }
  assert.deepEqual(decodeDesignSystemProposalView(view(none)), view(none))
  for (const value of [
    { ...proposal, logoPlacementFrom: 'file' },
    { ...proposal, logoPlacementFile: file },
    { ...proposal, brandAssets: [logo] },
    { ...none, logoPlacementFrom: 'kept' },
    { ...proposal, deck: undefined },
  ])
    assert.throws(() => decodeDesignSystemProposalView(view(value)), /INVALID_RESPONSE/)
})

test('A save body can set the logo placement', () => {
  const body = { requestId: 'req-1', name: 'Acme', expectedVersion: 3 }
  assert.deepEqual(decodeDesignSystemSaveBody({ ...body, logoPlacement: placement }), {
    ...body,
    logoPlacement: placement,
  })
  assert.equal(decodeDesignSystemSaveBody({ ...body, logoPlacement: null }).logoPlacement, null)
  assert.deepEqual(decodeDesignSystemSaveBody(body), body)
  assert.throws(() => decodeDesignSystemSaveBody({ ...body, logoPlacement: { corner: 'top-right' } }), refused)
})

test('A deck list has the theme, the rules and the logo and fonts of each deck', () => {
  assert.deepEqual(decodeDeckStartList({ decks: [deck, { ...deck, sessionId: 'chat-2', title: null }] }), {
    decks: [deck, { ...deck, sessionId: 'chat-2', title: null }],
  })
  for (const value of [
    { decks: [{ ...deck, title: '' }] },
    { decks: [{ ...deck, updatedAt: 'today' }] },
    { decks: [{ ...deck, theme: { ...theme, 'color.accent': 'orange' } }] },
    { decks: [{ ...deck, slides: [] }] },
    { decks: [{ ...deck, brandAssets: [logo, logo] }] },
  ])
    assert.throws(() => decodeDeckStartList(value), /INVALID_RESPONSE/)
})
