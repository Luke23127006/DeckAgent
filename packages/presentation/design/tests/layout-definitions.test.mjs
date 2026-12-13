/**
 * Tests: one data definition for each layout of template HTML Basic v4.
 * Environment: the built design package. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/layout-definitions.test.mjs
 * Expected values source: docs/UCs/deck.md (BR-018.V4), the report of Task 106 (the table Layouts),
 * and the Decisions of docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { layoutDefinitions, layoutIds, listTemplates } from '../lib/index.js'

const ids = [
  'cover',
  'section',
  'title-body',
  'two-column',
  'key-figures',
  'image-text',
  'image-pair',
  'agenda',
  'cards',
  'big-number',
  'timeline',
  'quote',
  'table',
  'closing',
]

test('Template v4 has the 14 layouts in the order of the definition', () => {
  assert.deepEqual([...layoutIds], ids)
  assert.deepEqual(
    listTemplates('html')[0].layouts.map(layout => layout.id),
    ids,
  )
})

test('Each layout has the composition and the image count of the HTML renderer', () => {
  const composition = Object.fromEntries(ids.map(id => [id, layoutDefinitions[id].composition]))
  assert.deepEqual(composition, {
    cover: 'words',
    section: 'words',
    closing: 'words',
    quote: 'words',
    'title-body': 'composition-words',
    agenda: 'composition-words',
    'two-column': 'composition',
    cards: 'composition',
    table: 'composition',
    'key-figures': 'metric-words',
    'big-number': 'metric-words',
    timeline: 'metric-words',
    'image-text': 'image-text',
    'image-pair': 'image-pair',
  })
  const images = Object.fromEntries(ids.map(id => [id, layoutDefinitions[id].images]))
  assert.deepEqual(images, { ...Object.fromEntries(ids.map(id => [id, 0])), 'image-text': 1, 'image-pair': 2 })
})

test('The template layouts have no composition and no image count', () => {
  for (const layout of listTemplates('html')[0].layouts)
    assert.deepEqual(Object.keys(layout).toSorted(), ['capacity', 'contentKinds', 'id'])
})
