/**
 * Tests: the Brief and a design system have a deck kind, and the instructions take it from the answer of the user.
 * Environment: the built packages and Host module in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/deck-kinds.test.mjs
 * Expected values source: docs/UCs/deck.md (FR-008.d, FR-021.m) and the tables of
 * docs/build/feature/design-systems/plan/task-95-add-the-deck-kinds.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { decodeBriefDraft } from '@deckagent/deck'
import { builtInDesignCatalog, createDesignCatalog, deckKinds } from '@deckagent/design'
import { brief } from '../../../packages/presentation/deck/tests/fixtures/brief.mjs'
import { buildDeckInstructions, buildDeckWorkflowContext } from '../lib/types/modules/deck/brief/brief-prompts.js'

const neutral = builtInDesignCatalog.designSystems[0]

const system = extra => ({
  id: 'ds-kind',
  version: 1,
  name: 'Kind',
  theme: neutral.theme,
  rules: [],
  brandAssets: [],
  ...extra,
})

const command = { action: 'collect', expectedBriefVersion: 0, expectedOutline: null }

const review = {
  staged: undefined,
  outline: undefined,
  previousReviews: undefined,
  resumeImages: false,
  imageReview: undefined,
}

test('The deck kinds have their outline parts', () => {
  assert.deepEqual(
    deckKinds.map(kind => kind.id),
    ['pitch', 'lecture', 'student', 'business'],
  )
  assert.equal(deckKinds[0].outlineParts.at(-1), 'Ask')
  assert.equal(deckKinds[3].outlineParts[0], 'Executive summary')
})

test('A design system takes a known deck kind only', () => {
  assert.doesNotThrow(() => createDesignCatalog([system({ deckKind: 'pitch' })]))
  assert.throws(() => createDesignCatalog([system({ deckKind: 'party' })]), { code: 'DESIGN_CATALOG_INVALID' })
})

test('The Brief takes a known deck kind only', () => {
  assert.equal(decodeBriefDraft({ ...brief(), deckKind: 'lecture' }).deckKind, 'lecture')
  assert.throws(() => decodeBriefDraft({ ...brief(), deckKind: 'party' }), { code: 'BRIEF_INVALID' })
})

test('The context names the deck kind of each design system and the deck kinds', () => {
  const catalog = createDesignCatalog([system({ deckKind: 'pitch' })])
  const context = buildDeckWorkflowContext(command, brief(), undefined, review, null, catalog)
  assert.deepEqual(
    context.catalog.designSystems.find(entry => entry.id === 'ds-kind'),
    { id: 'ds-kind', version: 1, name: 'Kind', deckKind: 'pitch' },
  )
  assert.deepEqual(context.catalog.deckKinds, deckKinds)
})

test('The instructions take the deck kind from the answer of the user and plan the parts from it', () => {
  const text = buildDeckInstructions({})
  assert.ok(
    text.includes(
      'When selectedAnswers has the topic deck-kind, set deckKind to the id of the entry of catalog.deckKinds whose name equals the answer, and omit deckKind for the answer Other. Do not set deckKind in another case.',
    ),
  )
  assert.ok(
    text.includes(
      'When deckKind is set, plan the main parts of the outline in the order of the outlineParts of that kind in catalog.deckKinds; leave out a part that the sources do not support, and keep each part that the user asks for.',
    ),
  )
})
