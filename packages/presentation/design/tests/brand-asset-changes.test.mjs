/**
 * Tests: the logo placement from the pictures of a sample PPTX, and the removal of a logo or a font from a proposal.
 * Environment: the built package in `lib/`. No fake. The package has no I/O.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/brand-asset-changes.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V8, FR-096.f, FR-099.h) and the Decisions of
 * docs/build/feature/design-systems/plan/README.md (Corner of a picture, Placement from a PPTX, Remove an asset).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyBrandReading,
  builtInDesignCatalog,
  logoPlacementFromPictures,
  removeBrandAsset,
  withBrandAssets,
} from '../lib/index.js'

const hex = 'a'.repeat(64)
const logoId = `ba-${hex}`
const pic = (part, index, x, y, width, height, hash = hex) => ({ hash, part, index, x, y, width, height })
const file = (name, pictures) => ({ name, pictures })

test('A logo in the same corner of a sample PPTX gives the placement of the first picture', () => {
  const pictures = [
    pic('slide', 1, 0.9, 0.03, 0.075, 0.055),
    pic('slide', 2, 0.4, 0.4, 0.2, 0.2, 'b'.repeat(64)),
    pic('master', 1, 0.9, 0.03, 0.075, 0.035),
  ]
  assert.deepEqual(logoPlacementFromPictures([file('brand.pptx', pictures)], logoId), {
    kind: 'placed',
    placement: { corner: 'top-right', size: 'small' },
    from: { file: 'brand.pptx', location: 'slide master 1' },
  })
  assert.deepEqual(logoPlacementFromPictures([file('b.pptx', [pic('layout', 2, 0.05, 0.9, 0.1, 0.05)])], logoId), {
    kind: 'placed',
    placement: { corner: 'bottom-left', size: 'medium' },
    from: { file: 'b.pptx', location: 'slide layout 2' },
  })
  assert.equal(
    logoPlacementFromPictures([file('c.pptx', [pic('slide', 3, 0.85, 0.85, 0.1, 0.055)])], logoId).placement.size,
    'large',
  )
})

test('A logo in two corners or in no corner is unclear, and no logo picture gives nothing', () => {
  const twoCorners = [pic('master', 1, 0.9, 0.03, 0.075, 0.05), pic('slide', 1, 0.05, 0.9, 0.075, 0.05)]
  assert.deepEqual(logoPlacementFromPictures([file('brand.pptx', twoCorners)], logoId), {
    kind: 'unclear',
    from: { file: 'brand.pptx', location: 'slide master 1' },
  })
  assert.equal(
    logoPlacementFromPictures([file('d.pptx', [pic('slide', 1, 0.45, 0.45, 0.1, 0.1)])], logoId).kind,
    'unclear',
  )
  const other = [
    file('a.pptx', [pic('slide', 1, 0.9, 0.03, 0.075, 0.05)]),
    file('b.pptx', [pic('slide', 1, 0.05, 0.03, 0.075, 0.05)]),
  ]
  assert.equal(logoPlacementFromPictures(other, logoId).kind, 'unclear')
  assert.equal(
    logoPlacementFromPictures([file('e.pptx', [pic('slide', 1, 0.9, 0.03, 0.1, 0.05, 'c'.repeat(64))])], logoId),
    null,
  )
  assert.equal(logoPlacementFromPictures([], logoId), null)
})

const neutral = builtInDesignCatalog.designSystems[0]
const base = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {}, ruleSources: [] }

const bodyFont = {
  id: `ba-${'1'.repeat(64)}`,
  kind: 'font',
  name: 'Body.ttf',
  mediaType: 'font/ttf',
  role: 'font.body',
}

const headingFont = {
  id: `ba-${'2'.repeat(64)}`,
  kind: 'font',
  name: 'Head.ttf',
  mediaType: 'font/ttf',
  role: 'font.heading',
}

const logo = { id: logoId, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null }

const from = {
  id: 'ds-1',
  version: 1,
  name: 'Acme',
  theme: {
    ...neutral.theme,
    'font.heading': 'Georgia, serif',
    'font.body': '"da-1111111111111111", system-ui, sans-serif',
  },
  rules: [],
  brandAssets: [{ ...logo, placement: { corner: 'top-left', size: 'small' } }, bodyFont],
}

test('A removed font gives its role the starting value or the system font', () => {
  const proposed = withBrandAssets(from, applyBrandReading(from, base, []), [headingFont])
  assert.equal(proposed.reading.theme['font.heading'], '"da-2222222222222222", system-ui, sans-serif')
  const heading = removeBrandAsset(from, proposed.reading, proposed.brandAssets, headingFont.id)
  assert.equal(heading.reading.theme['font.heading'], 'Georgia, serif')
  assert.equal(heading.reading.sources['font.heading'], 'kept')
  assert.equal(heading.reading.fileSources['font.heading'], undefined)
  assert.deepEqual(
    heading.brandAssets.map(asset => asset.id),
    [logoId, bodyFont.id],
  )
  const body = removeBrandAsset(from, heading.reading, heading.brandAssets, bodyFont.id)
  assert.equal(body.reading.theme['font.body'], 'system-ui, sans-serif')
  assert.equal(body.reading.sources['font.body'], 'kept')
  assert.deepEqual(
    body.brandAssets.map(asset => asset.id),
    [logoId],
  )
  assert.equal(removeBrandAsset(from, body.reading, body.brandAssets, `ba-${'9'.repeat(64)}`), null)
})

test('A removed logo takes away the placement source, and none takes away the kept placement', () => {
  const proposed = withBrandAssets(from, applyBrandReading(from, base, []), [])
  assert.equal(proposed.reading.logoPlacementFrom, 'kept')
  const removed = removeBrandAsset(from, proposed.reading, proposed.brandAssets, logoId)
  assert.deepEqual(
    removed.brandAssets.map(asset => asset.id),
    [bodyFont.id],
  )
  assert.equal(removed.reading.logoPlacementFrom, null)
  assert.equal(removed.reading.logoPlacementFile, null)
  const none = withBrandAssets(from, applyBrandReading(from, base, []), [], 'none')
  assert.deepEqual(none.brandAssets[0], logo)
  assert.equal(none.reading.logoPlacementFrom, null)
})
