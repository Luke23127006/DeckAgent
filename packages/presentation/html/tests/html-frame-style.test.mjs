/**
 * Tests: HTML slides draw shapes with opacity, a stroke or no fill, and the gradient of the cover style.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-frame-style.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V9, BR-017.V10) and the rules table of
 * docs/build/feature/design-systems/plan/task-88-draw-the-new-frame-on-html-slides.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, frameSvg, resolveDesign } from '@deckagent/design'
import { HtmlFormatAdapter } from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]

const ring = {
  kind: 'ellipse',
  x: 0.5,
  y: 0,
  width: 0.5,
  height: 1,
  fill: null,
  stroke: { color: '#C6F432', width: 2 },
}

const blob = { kind: 'rect', x: 0, y: 0, width: 0.5, height: 0.5, fill: '#FFFFFF', opacity: 0.15 }

const svgOf = shapes =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">' + shapes + '</svg>'

const ringSvg = '<ellipse cx="960" cy="360" rx="320" ry="360" fill="none" stroke="#C6F432" stroke-width="2"/>'
const blobSvg = '<rect x="0" y="0" width="640" height="360" fill="#FFFFFF" opacity="0.15"/>'

const cover = { background: '#7C3AED', text: '#FFFFFF', align: 'center', frame: [blob], gradient: '#C026D3' }
const section = { background: '#C2410C', text: '#FFFFFF', align: 'left', frame: false, gradient: '#9A3412' }

const system = {
  id: 'ds-style',
  version: 1,
  name: 'Style',
  theme: neutral.theme,
  rules: [],
  brandAssets: [],
  frame: [ring],
  slideLayout: { cover, section },
}

const catalog = createDesignCatalog([system])

const documents = {
  cover: { title: 'Brand deck', nodes: [{ id: 'sub', kind: 'subtitle', text: 'Results' }] },
  section: { title: 'Market', nodes: [{ id: 'lead', kind: 'lead', text: 'Where we grow' }] },
  'title-body': { title: 'Agenda', nodes: [{ id: 'body', kind: 'bullets', items: ['Scope', 'Plan'] }] },
}

const context = layoutId => ({
  design: resolveDesign(
    { designSystem: { id: 'ds-style', version: 1 }, template: { id: 'html-basic', version: 4 } },
    catalog,
  ),
  layoutId,
  document: {
    schemaVersion: 1,
    slideId: `slide-${layoutId}`,
    layoutIntent: layoutId,
    provenance: [],
    ...documents[layoutId],
  },
  assets: [],
})

const html = new HtmlFormatAdapter()

const build = async layoutId =>
  new TextDecoder().decode((await html.build(html.context(context(layoutId)).starter, context(layoutId))).bytes)

const data = svg => Buffer.from(svg).toString('base64')

test('The frame SVG draws opacity, a stroke and no fill', () => {
  assert.equal(frameSvg([ring, blob]), svgOf(ringSvg + blobSvg))
})

test('A cover slide draws its frame on the gradient', async () => {
  const page = await build('cover')
  assert.ok(
    page.includes(
      `body{background:url(data:image/svg+xml;base64,${data(svgOf(blobSvg))}) 0 0/1280px 720px no-repeat,linear-gradient(135deg,var(--color-background),#C026D3)}`,
    ),
  )
})

test('A section slide without a frame has only the gradient', async () => {
  assert.ok(
    (await build('section')).includes('body{background:linear-gradient(135deg,var(--color-background),#9A3412)}'),
  )
})

test('A content slide has the design frame and no gradient', async () => {
  const page = await build('title-body')
  assert.ok(page.includes(data(svgOf(ringSvg))))
  assert.equal(page.includes('linear-gradient'), false)
})
