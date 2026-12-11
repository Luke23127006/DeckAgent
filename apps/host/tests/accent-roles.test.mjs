/**
 * Tests: the themes have the roles color.accent2 and color.accent3, and a theme with the 15 roles of Revision 10 stays valid.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/accent-roles.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V1) and the rules table of
 * docs/build/feature/design-systems/plan/task-86-add-the-accent-roles.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { isDesignSnapshot } from '@deckagent/host-contracts'
import { builtInDesignCatalog, createDesignCatalog, resolveDesign, validateTheme } from '@deckagent/design'

const neutral = builtInDesignCatalog.designSystems[0]
const old = { ...neutral.theme, 'color.accent': '#C2410C' }
delete old['color.accent2']
delete old['color.accent3']

test('DeckAgent Neutral has the two accent roles', () => {
  assert.equal(neutral.theme['color.accent2'], '#0D9488')
  assert.equal(neutral.theme['color.accent3'], '#D97706')
})

test('A theme with 15 roles takes color.accent for the two new roles', () => {
  const theme = validateTheme(old)
  assert.equal(theme['color.accent2'], '#C2410C')
  assert.equal(theme['color.accent3'], '#C2410C')
  assert.equal(Object.keys(theme).length, 17)
})

test('A theme with an unknown key or without a Revision 10 role is not valid', () => {
  assert.throws(() => validateTheme({ ...old, 'color.accent4': '#000000' }), { code: 'DESIGN_THEME_INVALID' })
  const missing = { ...old }
  delete missing['color.border']
  assert.throws(() => validateTheme(missing), { code: 'DESIGN_THEME_INVALID' })
})

test('A stored design system and a deck snapshot with 15 roles stay valid', () => {
  const catalog = createDesignCatalog([
    { id: 'ds-old', version: 1, name: 'Old', theme: old, rules: [], brandAssets: [] },
  ])
  const snapshot = resolveDesign({ designSystem: { id: 'ds-old', version: 1 } }, catalog)
  assert.equal(snapshot.theme['color.accent3'], '#C2410C')
  const stored = { ...snapshot, theme: old }
  assert.equal(isDesignSnapshot(stored), true)
  assert.equal(isDesignSnapshot(snapshot), true)
})
