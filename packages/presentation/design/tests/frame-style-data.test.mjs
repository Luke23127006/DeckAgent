/**
 * Tests: a frame shape can have opacity, a stroke and no fill, and a slide kind style can have its own frame,
 * a gradient and the part number setting.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/frame-style-data.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V9, BR-017.V10) and the rules table of
 * docs/build/feature/design-systems/plan/task-87-extend-the-frame-and-the-slide-kind-style.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  builtInDesignCatalog,
  createDesignCatalog,
  designForLayout,
  resolveDesign,
  slideKindStyle,
} from '@deckagent/design'

const neutral = builtInDesignCatalog.designSystems[0]

const ring = {
  kind: 'ellipse',
  x: 0.7,
  y: -0.2,
  width: 0.4,
  height: 0.6,
  fill: null,
  stroke: { color: '#C6F432', width: 2 },
}

const blob = { kind: 'ellipse', x: -0.1, y: 0.8, width: 0.3, height: 0.3, fill: '#FFFFFF', opacity: 0.15 }
const band = { kind: 'rect', x: 0, y: 0, width: 1, height: 0.01, fill: '#0B4F8A' }
const system = (id, extra) => ({ id, version: 1, name: id, theme: neutral.theme, rules: [], brandAssets: [], ...extra })

const valid = extra => {
  try {
    createDesignCatalog([system('ds-test', extra)])
    return true
  } catch {
    return false
  }
}

const cover = { background: '#7C3AED', text: '#FFFFFF', align: 'center', frame: [blob], gradient: '#C026D3' }
const section = { background: '#C2410C', text: '#FFFFFF', align: 'left', frame: false, numbered: true }

test('A shape takes opacity, a stroke and no fill', () => {
  assert.equal(valid({ frame: [ring, blob, band] }), true)
  assert.equal(valid({ frame: [{ ...band, fill: null }] }), false)
  assert.equal(valid({ frame: [{ ...blob, opacity: 0.01 }] }), false)
  assert.equal(valid({ frame: [{ ...ring, stroke: { color: '#C6F432', width: 9 } }] }), false)
  assert.equal(valid({ frame: [{ ...band, shadow: true }] }), false)
})

test('A slide kind style takes a frame list, a gradient and the part number', () => {
  assert.equal(valid({ frame: [band], slideLayout: { cover, section } }), true)
  assert.equal(valid({ slideLayout: { cover: { ...cover, numbered: true } } }), false)
  assert.equal(valid({ slideLayout: { cover: { ...cover, gradient: '#FDE68A' } } }), false)
  assert.equal(valid({ slideLayout: { section: { ...section, text: '#FDBA74' } } }), false)
})

test('Cover and closing slides take the cover frame, a section has no frame, and content keeps the design frame', () => {
  const catalog = createDesignCatalog([system('ds-test', { frame: [band], slideLayout: { cover, section } })])
  const design = resolveDesign({ designSystem: { id: 'ds-test', version: 1 } }, catalog)
  assert.deepEqual(designForLayout(design, 'cover').frame, [blob])
  assert.deepEqual(designForLayout(design, 'closing').frame, [blob])
  assert.equal(designForLayout(design, 'closing').theme['color.background'], '#7C3AED')
  assert.equal(designForLayout(design, 'section').frame, undefined)
  assert.deepEqual(designForLayout(design, 'title-body').frame, [band])
  assert.equal(design.slideLayout.section.numbered, true)
  assert.equal(design.slideLayout.cover.gradient, '#C026D3')
  assert.equal(slideKindStyle(design, 'closing').gradient, '#C026D3')
  assert.equal(slideKindStyle(design, 'section').numbered, true)
  assert.equal(slideKindStyle(design, 'title-body'), undefined)
})
