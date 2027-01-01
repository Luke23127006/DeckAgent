/**
 * Tests: the placement of the logo of a design system, of a snapshot and of a reading.
 * Environment: the built package in `lib/`. No fake. The package has no I/O.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/logo-placement.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V8, FR-099.h) and the Decisions of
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
  readLogoPlacement,
  resolveDesign,
  withBrandAssets,
} from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]
const placement = { corner: 'bottom-left', size: 'large' }
const logo = { id: `ba-${'f'.repeat(64)}`, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null }
const placed = { ...logo, placement }
const custom = { id: 'ds-1', version: 1, name: 'Acme', theme: neutral.theme, rules: [], brandAssets: [placed] }
const base = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {}, ruleSources: [] }
const invalid = code => error => error instanceof DesignError && error.code === code
const newLogo = { ...logo, id: `ba-${'2'.repeat(64)}`, name: 'new.png' }

test('A design system and a snapshot keep the placement of the logo', () => {
  const catalog = createDesignCatalog([custom])
  assert.deepEqual(catalog.designSystems.find(item => item.id === 'ds-1').brandAssets, [placed])
  const snapshot = resolveDesign({ designSystem: { id: 'ds-1', version: 1 } }, catalog)
  assert.deepEqual(snapshot.brandAssets, [placed])
  assert.deepEqual(decodeDesignSnapshot(JSON.parse(JSON.stringify(snapshot))), snapshot)
  const old = createDesignCatalog([{ ...custom, brandAssets: [logo] }])
  assert.deepEqual(old.designSystems.find(item => item.id === 'ds-1').brandAssets, [logo])
  for (const brandAssets of [
    [{ ...logo, placement: { corner: 'middle', size: 'large' } }],
    [{ ...logo, placement: { ...placement, x: 1 } }],
    [
      {
        id: `ba-${'a'.repeat(64)}`,
        kind: 'font',
        name: 'B.ttf',
        mediaType: 'font/ttf',
        role: 'font.body',
        placement,
      },
    ],
  ])
    assert.throws(() => createDesignCatalog([{ ...custom, brandAssets }]), invalid('DESIGN_CATALOG_INVALID'))
})

test('A reading can give the placement of the logo, with the file that it comes from', () => {
  assert.equal(readLogoPlacement(base, []), null)
  assert.equal(readLogoPlacement({ ...base, logo: null }, []), null)
  const quote = 'Small logo, top left.'
  const words = { corner: 'top-left', size: 'small', quote, from: null }
  assert.deepEqual(readLogoPlacement({ ...base, logo: words }, []), {
    placement: { corner: 'top-left', size: 'small' },
    quote,
    from: null,
  })
  const from = { file: 'brand.pdf', location: 'p. 2' }
  assert.deepEqual(readLogoPlacement({ ...base, logo: { ...placement, quote, from } }, ['brand.pdf']), {
    placement,
    quote,
    from,
  })
  for (const value of [
    { ...placement },
    { ...placement, from },
    { ...placement, quote: ' ', from },
    { ...placement, quote, from: { file: 'other.pdf', location: 'p. 1' } },
    { ...words, size: 'tiny' },
  ])
    assert.throws(() => readLogoPlacement({ ...base, logo: value }, ['brand.pdf']), invalid('DESIGN_READING_INVALID'))
  const reading = applyBrandReading(neutral, { ...base, logo: { ...placement, quote, from: null } }, [])
  assert.equal(reading.logoPlacementFrom, null)
  assert.equal(reading.logoPlacementFile, null)
})

test('The placement of the reading, then the placement of the start, goes to the final logo', () => {
  const from = createDesignCatalog([custom]).designSystems.find(item => item.id === 'ds-1')
  const reading = applyBrandReading(from, base, ['brand.pdf'])
  const file = { file: 'brand.pdf', location: 'p. 2' }
  const read = withBrandAssets(from, reading, [newLogo], {
    placement: { corner: 'top-right', size: 'small' },
    from: file,
  })
  assert.deepEqual(read.brandAssets, [{ ...newLogo, placement: { corner: 'top-right', size: 'small' } }])
  assert.equal(read.reading.logoPlacementFrom, 'file')
  assert.deepEqual(read.reading.logoPlacementFile, file)
  const words = withBrandAssets(from, reading, [], { placement, from: null })
  assert.equal(words.reading.logoPlacementFrom, 'words')
  const kept = withBrandAssets(from, reading, [newLogo])
  assert.deepEqual(kept.brandAssets, [{ ...newLogo, placement }])
  assert.equal(kept.reading.logoPlacementFrom, 'kept')
  assert.equal(kept.reading.logoPlacementFile, null)
  const none = withBrandAssets(neutral, applyBrandReading(neutral, base, []), [newLogo])
  assert.deepEqual(none.brandAssets, [newLogo])
  assert.equal(none.reading.logoPlacementFrom, null)
  const noLogo = withBrandAssets(neutral, applyBrandReading(neutral, base, []), [], { placement, from: null })
  assert.deepEqual(noLogo.brandAssets, [])
  assert.equal(noLogo.reading.logoPlacementFrom, null)
})
