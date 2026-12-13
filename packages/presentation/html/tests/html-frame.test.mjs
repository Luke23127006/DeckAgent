/**
 * Tests: the HTML slide draws the frame of its design snapshot behind the content, as one background layer.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-frame.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V9, FR-099.j) and the rules table of
 * docs/build/feature/design-systems/plan/task-69-draw-the-frame-on-html-slides.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, frameSvg, resolveDesign } from '@deckagent/design'
import { HtmlFormatAdapter } from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]

const frame = [
  { kind: 'ellipse', x: 0.75, y: -0.25, width: 0.5, height: 0.5, fill: '#E8F6F8' },
  { kind: 'rect', x: 0, y: 0.95, width: 1, height: 0.05, fill: '#7AB800' },
  { kind: 'roundRect', x: 0.1, y: 0.1, width: 0.2, height: 0.1, fill: '#FFFFFF' },
]

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">' +
  '<ellipse cx="1280" cy="0" rx="320" ry="180" fill="#E8F6F8"/>' +
  '<rect x="0" y="684" width="1280" height="36" fill="#7AB800"/>' +
  '<rect x="128" y="72" width="256" height="72" rx="12" fill="#FFFFFF"/></svg>'

const rule = `body{background:url(data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}) 0 0/1280px 720px no-repeat,var(--color-background)}`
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
  design: resolveDesign({ designSystem: { id: sid, version: 1 }, template: { id: 'html-basic', version: 4 } }, catalog),
  layoutId: 'title-body',
  document,
  assets: [],
})

const html = new HtmlFormatAdapter()

const build = async sid =>
  new TextDecoder().decode((await html.build(html.context(context(sid)).starter, context(sid))).bytes)

test('The frame SVG has each shape in px of the 1280 x 720 slide', () => {
  assert.equal(frameSvg(frame), svg)
})

test('A slide with a frame passes the layout check and has the same elements', async () => {
  const framed = await build('ds-frame')
  const plain = await build('ds-plain')
  assert.ok(framed.includes(rule))
  assert.equal(framed.replace(rule, ''), plain)
  assert.equal(plain.includes('image/svg+xml'), false)
  assert.ok(html.read(new TextEncoder().encode(framed), []).includes(rule))
})
