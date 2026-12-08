/**
 * Tests: the brand reading and the name rules of `@deckagent/design`.
 * Environment: the built package in `lib/`. No fake. The package has no I/O.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/brand-reading.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V1, FR-096.b, FR-096.c, FR-097, FR-097.f, FR-097.g)
 * and the Decisions of docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyBrandReading,
  builtInDesignCatalog,
  DesignError,
  normalizeDesignSystemName,
  sameDesignSystemName,
} from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]
const invalid = code => error => error instanceof DesignError && error.code === code

test('A reading sets only the roles of the words, keeps each other value and names the fonts that are not used', () => {
  const result = applyBrandReading(neutral, {
    theme: {
      'color.accent': '#f26b1d',
      'type.lineHeight': 1.4,
      'font.heading': 'Bahnschrift SemiBold',
      'font.body': 'system-ui, sans-serif',
    },
    rules: ['One idea per slide.'],
    notUsed: [{ text: 'Animate each chart.', reason: 'Slides have no motion.' }],
    conflicts: [],
  })
  assert.equal(result.theme['color.accent'], '#F26B1D')
  assert.equal(result.theme['type.lineHeight'], 1.4)
  assert.equal(result.theme['color.background'], '#FFFFFF')
  assert.equal(result.theme['font.heading'], 'system-ui, sans-serif')
  assert.deepEqual(result.sources, {
    'color.background': 'kept',
    'color.surface': 'kept',
    'color.text': 'kept',
    'color.muted': 'kept',
    'color.accent': 'words',
    'color.onAccent': 'kept',
    'color.border': 'kept',
    'font.heading': 'kept',
    'font.body': 'words',
    'type.display': 'kept',
    'type.heading': 'kept',
    'type.body': 'kept',
    'type.caption': 'kept',
    'space.unit': 'kept',
    'type.lineHeight': 'words',
  })
  assert.deepEqual(result.rules, ['One idea per slide.'])
  assert.deepEqual(result.notUsed, [
    { kind: 'other', text: 'Animate each chart.', reason: 'Slides have no motion.' },
    { kind: 'font', role: 'font.heading', value: 'Bahnschrift SemiBold' },
  ])
  assert.deepEqual(result.conflicts, [])
  assert.equal(neutral.theme['color.accent'], '#2563EB')
})

test('A reading keeps each conflict and does not choose a value', () => {
  const result = applyBrandReading(neutral, {
    theme: {},
    rules: [],
    notUsed: [],
    conflicts: [{ subject: 'color.accent', values: ['#F26B1D', '#E4572E'] }],
  })
  assert.deepEqual(result.conflicts, [{ subject: 'color.accent', values: ['#F26B1D', '#E4572E'] }])
  assert.equal(result.theme['color.accent'], '#2563EB')
  assert.equal(result.sources['color.accent'], 'kept')
})

test('A reading with an unknown role, a bad value or a missing key is refused', () => {
  const valid = { theme: {}, rules: [], notUsed: [], conflicts: [] }
  for (const reading of [
    { ...valid, theme: { 'color.brand': '#F26B1D' } },
    { ...valid, theme: { 'color.accent': 'orange' } },
    { ...valid, theme: { 'type.body': 0 } },
    { ...valid, theme: { 'font.body': '' } },
    { ...valid, rules: [' '] },
    { ...valid, notUsed: [{ text: 'Animate each chart.' }] },
    { ...valid, conflicts: [{ subject: 'color.accent', values: ['#F26B1D'] }] },
    { theme: {}, rules: [], notUsed: [] },
    { ...valid, extra: true },
    null,
  ])
    assert.throws(() => applyBrandReading(neutral, reading), invalid('DESIGN_READING_INVALID'))
})

test('Two names are the same name after trim, white space, NFC and lower case', () => {
  assert.equal(sameDesignSystemName('Acme Brand', '  acme   BRAND '), true)
  assert.equal(sameDesignSystemName('Café', 'café'), true)
  assert.equal(sameDesignSystemName('Acme', 'Acme 2'), false)
  assert.equal(normalizeDesignSystemName('  Acme \t  Brand  '), 'Acme Brand')
  assert.equal(normalizeDesignSystemName('a'.repeat(200)), 'a'.repeat(200))
  for (const name of ['', '   ', 'a'.repeat(201), 42])
    assert.throws(() => normalizeDesignSystemName(name), invalid('DESIGN_SYSTEM_NAME_INVALID'))
})
