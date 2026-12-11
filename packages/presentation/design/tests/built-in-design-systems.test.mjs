/**
 * Tests: the built-in catalog has DeckAgent Neutral and then 10 valid design systems of the 4 deck kinds.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/built-in-design-systems.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V11) and the data of
 * docs/build/feature/design-systems/plan/task-96-add-the-ten-built-in-design-systems.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog } from '@deckagent/design'

const list = builtInDesignCatalog.designSystems

test('DeckAgent Neutral is first, then the 10 design systems of the deck kinds', () => {
  assert.deepEqual(
    list.map(item => [item.id, item.deckKind]),
    [
      ['deckagent-neutral', undefined],
      ['pitch-minimal', 'pitch'],
      ['pitch-bold', 'pitch'],
      ['pitch-playful', 'pitch'],
      ['lecture-calm', 'lecture'],
      ['lecture-kids', 'lecture'],
      ['student-report', 'student'],
      ['student-creative', 'student'],
      ['student-heritage', 'student'],
      ['business-corporate', 'business'],
      ['business-green', 'business'],
    ],
  )
})

test('Each built-in design system passes the checks of a custom design system', () => {
  assert.doesNotThrow(() => createDesignCatalog(list.slice(1).map(item => ({ ...item, id: `copy-${item.id}` }))))
})

test('A built-in design system has 17 theme roles, the rules of its kind and a numbered section style', () => {
  const heritage = list.find(item => item.id === 'student-heritage')
  assert.equal(Object.keys(heritage.theme).length, 17)
  assert.equal(heritage.theme['color.accent2'], '#B7791F')
  assert.equal(heritage.theme['font.heading'], 'system-ui, sans-serif')
  assert.deepEqual(heritage.rules[0], 'Name the method before the results.')
  assert.equal(heritage.slideLayout.cover.gradient, '#B45309')
  assert.equal(heritage.slideLayout.section.numbered, true)
})
