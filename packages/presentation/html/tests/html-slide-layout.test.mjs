/**
 * Tests: an HTML slide takes the margin, the title alignment and the look of its kind from the slide layout.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-slide-layout.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V10, BR-017.V17) and the rules table of
 * docs/build/feature/design-systems/plan/task-77-draw-the-slide-layout-on-html-slides.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, resolveDesign } from '@deckagent/design'
import { HtmlFormatAdapter } from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]
const frame = [{ kind: 'ellipse', x: 0.75, y: -0.25, width: 0.5, height: 0.5, fill: '#E8F6F8' }]

const slideLayout = {
  margin: 58,
  titleAlign: 'left',
  cover: { background: '#1D262B', text: '#FFFFFF', align: 'center', frame: false },
}

const system = (id, extra) => ({ id, version: 1, name: id, theme: neutral.theme, rules: [], brandAssets: [], ...extra })

const catalog = createDesignCatalog([
  system('ds-layout', { frame, slideLayout }),
  system('ds-margin', { slideLayout: { margin: 58 } }),
  system('ds-plain', {}),
])

const documents = {
  cover: { title: 'Brand deck', nodes: [{ id: 'sub', kind: 'subtitle', text: 'Results and next steps' }] },
  'title-body': { title: 'Agenda', nodes: [{ id: 'body', kind: 'bullets', items: ['Scope', 'Plan'] }] },
}

const context = (sid, layoutId) => ({
  design: resolveDesign({ designSystem: { id: sid, version: 1 }, template: { id: 'html-basic', version: 4 } }, catalog),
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

const build = async (sid, layoutId) =>
  new TextDecoder().decode(
    (await html.build(html.context(context(sid, layoutId)).starter, context(sid, layoutId))).bytes,
  )

test('A cover slide takes the colours, the alignment and no frame from its style', async () => {
  const cover = await build('ds-layout', 'cover')
  assert.ok(cover.includes('--color-background:#1D262B'))
  assert.ok(cover.includes('--color-text:#FFFFFF'))
  // Each slide of a design system with a frame has the same margins, so the logo has one place in the deck.
  assert.ok(cover.includes('--slide-margin:58px;--slide-margin-top:58px;--slide-margin-bottom:58px'))
  assert.ok(cover.includes('section.da3-slide h1,section.da3-slide .da3-words{text-align:center;align-self:center}'))
  assert.ok(cover.includes('body{padding:var(--slide-margin-top) var(--slide-margin) var(--slide-margin-bottom)}'))
  assert.equal(cover.includes('image/svg+xml'), false)
})

test('A content slide keeps the theme and the frame, and a plain design keeps a margin of 32 px', async () => {
  const content = await build('ds-layout', 'title-body')
  assert.ok(content.includes(`--color-background:${neutral.theme['color.background']}`))
  assert.ok(content.includes('--slide-margin:58px;--slide-margin-top:58px;--slide-margin-bottom:58px'))
  assert.ok(content.includes('image/svg+xml'))
  assert.equal(content.includes('.da3-words{text-align:center'), false)
  const wide = await build('ds-margin', 'title-body')
  assert.ok(wide.includes('--slide-margin:58px;--slide-margin-top:32px;--slide-margin-bottom:32px'))
  const plain = await build('ds-plain', 'cover')
  assert.ok(plain.includes('--slide-margin:32px'))
  assert.equal(plain.includes('.da3-words{text-align:center'), false)
})
