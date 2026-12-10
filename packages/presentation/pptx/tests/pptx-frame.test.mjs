/**
 * Tests: the PPTX slide and its preview draw the frame of the design snapshot behind the content.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-frame.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V9, FR-099.j) and the rules table of
 * docs/build/feature/design-systems/plan/task-70-draw-the-frame-on-pptx-slides.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, frameSvg, resolveDesign } from '@deckagent/design'
import { inspectPptx, PptxFormatAdapter } from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]

const frame = [
  { kind: 'ellipse', x: 0.75, y: -0.25, width: 0.5, height: 0.5, fill: '#E8F6F8' },
  { kind: 'roundRect', x: 0, y: 0.95, width: 1, height: 0.05, fill: '#7AB800' },
]

const system = (id, extra) => ({ id, version: 1, name: id, theme: neutral.theme, rules: [], brandAssets: [], ...extra })
const catalog = createDesignCatalog([system('ds-frame', { frame }), system('ds-plain', {})])

const document = {
  schemaVersion: 1,
  slideId: 'slide-frame',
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

const adapter = new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })
const build = async sid => adapter.build(adapter.context(context(sid)).starter, context(sid))
const svgOf = payload => Buffer.from(payload.dataUrl.split(',')[1], 'base64').toString('utf8')

test('A PPTX slide has the frame shapes before its text, and a slide without a frame has none', async () => {
  const [xml] = (await inspectPptx((await build('ds-frame')).bytes)).slideXml
  const ellipse = xml.indexOf('prst="ellipse"')
  const band = xml.indexOf('prst="roundRect"')
  assert.ok(ellipse > 0 && band > ellipse)
  assert.ok(xml.includes('<a:srgbClr val="E8F6F8"/>') && xml.includes('<a:srgbClr val="7AB800"/>'))
  assert.ok(band < xml.indexOf('Environment'))
  const [plain] = (await inspectPptx((await build('ds-plain')).bytes)).slideXml
  assert.equal(plain.includes('prst="ellipse"'), false)
})

test('The preview draws the frame before the content', async () => {
  const image = `href="data:image/svg+xml;base64,${Buffer.from(frameSvg(frame)).toString('base64')}"`
  const built = svgOf((await build('ds-frame')).previewPayload)
  assert.ok(built.includes(image))
  assert.ok(built.indexOf(image) < built.indexOf('Environment'))
  assert.ok(
    svgOf(
      adapter.readPreview({ bytes: new Uint8Array(), document, design: context('ds-frame').design, assets: [] }),
    ).includes(image),
  )
  assert.equal(svgOf((await build('ds-plain')).previewPayload).includes('image/svg+xml'), false)
})
