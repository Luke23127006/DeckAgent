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
const files = ['brand.pdf', 'colors.md']
const base = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {}, ruleSources: [] }

test('A reading sets only the roles of the words, keeps each other value and names the fonts that are not used', () => {
  const result = applyBrandReading(
    neutral,
    {
      theme: {
        'color.accent': '#f26b1d',
        'type.lineHeight': 1.4,
        'font.heading': 'Bahnschrift SemiBold',
        'font.body': 'system-ui, sans-serif',
      },
      rules: ['One idea per slide.'],
      notUsed: [{ text: 'Animate each chart.', reason: 'Slides have no motion.', from: null }],
      conflicts: [],
      fileSources: {},
      ruleSources: [null],
    },
    files,
  )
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
    'color.accent2': 'kept',
    'color.accent3': 'kept',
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
    { kind: 'other', text: 'Animate each chart.', reason: 'Slides have no motion.', from: null },
    { kind: 'font', role: 'font.heading', value: 'Bahnschrift SemiBold' },
  ])
  assert.deepEqual(result.conflicts, [])
  assert.equal(neutral.theme['color.accent'], '#2563EB')
})

test('A reading keeps each conflict and does not choose a value', () => {
  const result = applyBrandReading(
    neutral,
    {
      ...base,
      conflicts: [{ subject: 'color.accent', values: ['#F26B1D', '#E4572E'] }],
    },
    files,
  )
  assert.deepEqual(result.conflicts, [{ subject: 'color.accent', values: ['#F26B1D', '#E4572E'] }])
  assert.equal(result.theme['color.accent'], '#2563EB')
  assert.equal(result.sources['color.accent'], 'kept')
})

test('A reading with an unknown role, a bad value or a missing key is refused', () => {
  const valid = base
  for (const reading of [
    { ...valid, theme: { 'color.brand': '#F26B1D' } },
    { ...valid, theme: { 'color.accent': 'orange' } },
    { ...valid, theme: { 'type.body': 0 } },
    { ...valid, theme: { 'font.body': '' } },
    { ...valid, rules: [' '], ruleSources: [null] },
    { ...valid, notUsed: [{ text: 'Animate each chart.', from: null }] },
    { ...valid, conflicts: [{ subject: 'color.accent', values: ['#F26B1D'] }] },
    { theme: {}, rules: [], notUsed: [], fileSources: {}, ruleSources: [] },
    { ...valid, extra: true },
    null,
  ])
    assert.throws(() => applyBrandReading(neutral, reading, files), invalid('DESIGN_READING_INVALID'))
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

test('A reading names the file and the location of each value, rule and not used rule that a file gives', () => {
  const result = applyBrandReading(
    neutral,
    {
      theme: { 'color.accent': '#f26b1d', 'color.text': '#111111', 'font.heading': 'Bahnschrift SemiBold' },
      rules: ['Use one idea per slide.', 'Titles have at most 8 words.'],
      notUsed: [
        {
          text: 'Animate each chart.',
          reason: 'Slides have no motion.',
          from: { file: 'brand.pdf', location: ' p. 9 ' },
        },
      ],
      conflicts: [],
      fileSources: {
        'color.accent': { file: 'brand.pdf', location: 'p. 3' },
        'font.heading': { file: 'brand.pdf', location: 'p. 5' },
      },
      ruleSources: [null, { file: 'colors.md', location: 'lines 4-6' }],
    },
    files,
  )
  assert.equal(result.sources['color.accent'], 'file')
  assert.equal(result.sources['color.text'], 'words')
  assert.equal(result.sources['color.background'], 'kept')
  assert.deepEqual(result.fileSources, { 'color.accent': { file: 'brand.pdf', location: 'p. 3' } })
  assert.deepEqual(result.ruleSources, [null, { file: 'colors.md', location: 'lines 4-6' }])
  assert.deepEqual(result.notUsed[0], {
    kind: 'other',
    text: 'Animate each chart.',
    reason: 'Slides have no motion.',
    from: { file: 'brand.pdf', location: 'p. 9' },
  })
  assert.equal(result.notUsed[1].kind, 'font')
})

test('A reading with a file that the setup does not have is invalid', () => {
  const source = { file: 'other.pdf', location: 'p. 1' }
  for (const reading of [
    { ...base, theme: { 'color.accent': '#F26B1D' }, fileSources: { 'color.accent': source } },
    { ...base, rules: ['A rule.'], ruleSources: [source] },
    { ...base, notUsed: [{ text: 'A rule.', reason: 'A reason.', from: source }] },
  ])
    assert.throws(() => applyBrandReading(neutral, reading, files), invalid('DESIGN_READING_INVALID'))
})

test('A reading with a wrong source shape is invalid', () => {
  const ok = { file: 'brand.pdf', location: 'p. 1' }
  for (const reading of [
    { theme: {}, rules: [], notUsed: [], conflicts: [] },
    { ...base, rules: ['A rule.'], ruleSources: [] },
    { ...base, rules: ['A rule.'], ruleSources: [{ file: 'brand.pdf' }] },
    { ...base, rules: ['A rule.'], ruleSources: [{ ...ok, location: '  ' }] },
    { ...base, rules: ['A rule.'], ruleSources: [{ ...ok, location: 'x'.repeat(101) }] },
    { ...base, fileSources: { 'color.accent': ok } },
    { ...base, fileSources: { 'color.accent': null }, theme: { 'color.accent': '#F26B1D' } },
    { ...base, notUsed: [{ text: 'A rule.', reason: 'A reason.' }] },
  ])
    assert.throws(() => applyBrandReading(neutral, reading, files), invalid('DESIGN_READING_INVALID'))
})
