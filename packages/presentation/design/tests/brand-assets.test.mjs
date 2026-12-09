/**
 * Tests: the brand assets of a design system and of a design snapshot, and the fonts of the files in a reading.
 * Environment: the built package in `lib/`. No fake. The package has no I/O.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/brand-assets.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V2, BR-017.V7, FR-099.e, FR-099.f) and the Decisions of
 * docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyBrandReading,
  builtInDesignCatalog,
  createDesignCatalog,
  decodeDesignSnapshot,
  DesignError,
  resolveDesign,
  validateTheme,
  withBrandAssets,
} from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]

const heading = {
  id: `ba-0123456789abcdef${'0'.repeat(48)}`,
  kind: 'font',
  name: 'Head.woff2',
  mediaType: 'font/woff2',
  role: 'font.heading',
}

const logo = { id: `ba-${'f'.repeat(64)}`, kind: 'logo', name: 'logo.svg', mediaType: 'image/svg+xml', role: null }
const headingValue = '"da-0123456789abcdef", system-ui, sans-serif'

const custom = {
  id: 'ds-1',
  version: 2,
  name: 'Acme',
  theme: { ...neutral.theme, 'font.heading': headingValue },
  rules: [],
  brandAssets: [logo, heading],
}

const invalid = code => error => error instanceof DesignError && error.code === code
const base = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {}, ruleSources: [] }

test('A font value needs a font asset with the same role and hash', () => {
  assert.equal(validateTheme(custom.theme, [heading])['font.heading'], headingValue)
  assert.throws(() => validateTheme(custom.theme), invalid('DESIGN_FONT_UNAVAILABLE'))
  assert.throws(
    () => validateTheme({ ...neutral.theme, 'font.body': headingValue }, [heading]),
    invalid('DESIGN_FONT_UNAVAILABLE'),
  )
  assert.throws(
    () => validateTheme({ ...neutral.theme, 'font.heading': 'Bahnschrift, sans-serif' }, [heading]),
    invalid('DESIGN_FONT_UNAVAILABLE'),
  )
})

test('A custom design system keeps its assets, and a snapshot copies them into its fingerprint', () => {
  const catalog = createDesignCatalog([custom])
  const system = catalog.designSystems.find(item => item.id === 'ds-1')
  assert.deepEqual(system.brandAssets, [logo, heading])
  const snapshot = resolveDesign({ designSystem: { id: 'ds-1', version: 2 } }, catalog)
  assert.deepEqual(snapshot.brandAssets, [logo, heading])
  assert.equal(snapshot.theme['font.heading'], headingValue)
  assert.deepEqual(decodeDesignSnapshot(JSON.parse(JSON.stringify(snapshot))), snapshot)
  assert.throws(
    () => decodeDesignSnapshot({ ...JSON.parse(JSON.stringify(snapshot)), brandAssets: [logo] }),
    invalid('DESIGN_SNAPSHOT_INVALID'),
  )
  const old = resolveDesign({})
  assert.deepEqual(old.brandAssets, [])
  assert.deepEqual(decodeDesignSnapshot(JSON.parse(JSON.stringify(old))), old)
  for (const brandAssets of [[logo, { ...logo, id: `ba-${'e'.repeat(64)}` }], [{ ...heading, role: null }], []])
    assert.throws(() => createDesignCatalog([{ ...custom, brandAssets }]), invalid('DESIGN_CATALOG_INVALID'))
})

test('The fonts of the files set their roles, and a use takes the place of the old asset', () => {
  const from = createDesignCatalog([custom]).designSystems.find(item => item.id === 'ds-1')
  const reading = applyBrandReading(from, { ...base, theme: { 'font.heading': 'Bahnschrift SemiBold' } }, ['brand.md'])
  const body = {
    id: `ba-fedcba9876543210${'1'.repeat(48)}`,
    kind: 'font',
    name: 'Body.ttf',
    mediaType: 'font/ttf',
    role: 'font.body',
  }
  const newLogo = { ...logo, id: `ba-${'2'.repeat(64)}`, name: 'new.png', mediaType: 'image/png' }
  const result = withBrandAssets(from, reading, [body, newLogo])
  assert.deepEqual(result.brandAssets, [newLogo, heading, body])
  assert.equal(result.reading.theme['font.body'], '"da-fedcba9876543210", system-ui, sans-serif')
  assert.equal(result.reading.sources['font.body'], 'file')
  assert.deepEqual(result.reading.fileSources['font.body'], { file: 'Body.ttf', location: 'font file' })
  assert.equal(result.reading.theme['font.heading'], headingValue)
  const replaced = withBrandAssets(
    neutral,
    applyBrandReading(neutral, { ...base, theme: { 'font.heading': 'Bahnschrift' } }, []),
    [heading],
  )
  assert.equal(replaced.reading.theme['font.heading'], headingValue)
  assert.deepEqual(
    replaced.reading.notUsed.filter(item => item.kind === 'font'),
    [],
  )
})
