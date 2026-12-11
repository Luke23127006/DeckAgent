/**
 * Tests: a reading gives the layouts that fit the content and the content that no layout fits.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/preferred-layouts.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V12, FR-096.j) and the rules table of
 * docs/build/feature/design-systems/plan/task-98-propose-the-deck-kind-and-the-preferred-layouts.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyBrandReading, builtInDesignCatalog, createDesignCatalog } from '@deckagent/design'

const neutral = builtInDesignCatalog.designSystems[0]
const base = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {}, ruleSources: [] }

test('A reading gives the preferred layouts and the uncovered content', () => {
  const result = applyBrandReading(
    neutral,
    { ...base, layouts: ['big-number', 'timeline'], uncovered: ['A 3D model'] },
    [],
  )
  assert.deepEqual(result.preferredLayouts, ['big-number', 'timeline'])
  assert.deepEqual(result.uncoveredContent, ['A 3D model'])
  assert.deepEqual(applyBrandReading(neutral, base, []).preferredLayouts, [])
})

test('A layout that is not a layout of v4, a repeat or one key alone is not valid', () => {
  for (const extra of [
    { layouts: ['hero'], uncovered: [] },
    { layouts: ['quote', 'quote'], uncovered: [] },
    { layouts: ['quote'] },
  ])
    assert.throws(() => applyBrandReading(neutral, { ...base, ...extra }, []), { code: 'DESIGN_READING_INVALID' })
})

test('A design system takes valid preferred layouts only', () => {
  const system = preferredLayouts => ({
    id: 'ds-p',
    version: 1,
    name: 'P',
    theme: neutral.theme,
    rules: [],
    brandAssets: [],
    preferredLayouts,
  })
  assert.doesNotThrow(() => createDesignCatalog([system(['table', 'cards'])]))
  assert.throws(() => createDesignCatalog([system([])]), { code: 'DESIGN_CATALOG_INVALID' })
})
