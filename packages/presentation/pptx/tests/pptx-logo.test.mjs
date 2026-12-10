/**
 * Tests: the PPTX slide and its preview show the logo of the design snapshot in the margin, at its corner and size.
 * Environment: the built packages in `lib/`. A fake reader of asset bytes.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-logo.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V8, FR-099.g) and the Decisions of
 * docs/build/feature/design-systems/plan/README.md (Logo box).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, resolveDesign } from '@deckagent/design'
import { encodePng } from '../../../../scripts/lib/png.mjs'
import { inspectPptx, placeLogo, PptxFormatAdapter } from '../lib/index.js'

const png = (width, height) => encodePng({ width, height, data: Buffer.alloc(width * height * 4, 255) })

const jpeg = Uint8Array.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x64, 0x00, 0xc8, 0x03,
])

test('The logo box is in the margin, keeps the image ratio and is at most four times as wide as high', () => {
  assert.deepEqual(placeLogo({ corner: 'top-right', size: 'medium' }, 'image/png', png(200, 100)).bounds, {
    x: 1152,
    y: 8,
    width: 64,
    height: 32,
  })
  assert.deepEqual(placeLogo({ corner: 'bottom-left', size: 'large' }, 'image/png', png(50, 50)).bounds, {
    x: 64,
    y: 668,
    width: 40,
    height: 40,
  })
  assert.deepEqual(placeLogo({ corner: 'top-left', size: 'small' }, 'image/jpeg', jpeg).bounds, {
    x: 64,
    y: 12,
    width: 48,
    height: 24,
  })
  assert.equal(placeLogo({ corner: 'bottom-right', size: 'small' }, 'image/png', png(1000, 10)).bounds.width, 96)
  assert.equal(placeLogo({ corner: 'top-left', size: 'small' }, 'image/svg+xml', Uint8Array.from([60])), undefined)
  assert.throws(
    () => placeLogo({ corner: 'top-left', size: 'small' }, 'image/jpeg', Uint8Array.from([0xff, 0xd8])),
    error => error.code === 'ARTIFACT_ASSET_INVALID',
  )
})

const neutral = builtInDesignCatalog.designSystems[0]
const id = `ba-${'e'.repeat(64)}`
const logo = { id, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null }
const system = (sid, brandAssets) => ({ id: sid, version: 1, name: sid, theme: neutral.theme, rules: [], brandAssets })

const catalog = createDesignCatalog([
  system('ds-none', []),
  system('ds-unplaced', [logo]),
  system('ds-top', [{ ...logo, placement: { corner: 'top-right', size: 'medium' } }]),
])

const document = {
  schemaVersion: 1,
  slideId: 'slide-logo',
  title: 'Environment',
  layoutIntent: 'title-body',
  nodes: [{ id: 'body', kind: 'bullets', items: ['Forest'] }],
  provenance: [],
}

const context = sid => ({
  design: resolveDesign({ designSystem: { id: sid, version: 1 } }, catalog),
  layoutId: 'title-body',
  document,
  assets: [],
})

const bytes = png(200, 100)

const adapter = new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' }, key =>
  key === id ? { mediaType: 'image/png', bytes } : undefined,
)

const build = async sid => adapter.build(adapter.context(context(sid)).starter, context(sid))

test('A PPTX slide and its preview show a placed logo, and a slide without a placement has no logo', async () => {
  const none = await inspectPptx((await build('ds-none')).bytes)
  const unplaced = await inspectPptx((await build('ds-unplaced')).bytes)
  assert.equal(none.imageCount, 0)
  assert.deepEqual(unplaced.slideXml, none.slideXml)
  const top = await build('ds-top')
  assert.equal((await inspectPptx(top.bytes)).imageCount, 1)
  const svg = Buffer.from(top.previewPayload.dataUrl.split(',')[1], 'base64').toString('utf8')
  assert.ok(svg.includes(`href="data:image/png;base64,${Buffer.from(bytes).toString('base64')}"`))
  assert.ok(svg.includes('x="1152" y="8" width="64" height="32"'))
  await assert.rejects(
    async () => new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' }).build('', context('ds-top')),
    error => error.code === 'ARTIFACT_ASSET_INVALID',
  )
})
