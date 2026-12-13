/**
 * Tests: a design system keeps a slide layout, the catalog refuses a bad one, the snapshot copies it, and
 * designForLayout gives the look of cover and section slides.
 * Environment: the built design package in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/slide-layout-data.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V10) and the decisions `Slide layout data` and
 * `Look of a slide` of docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  builtInDesignCatalog,
  createDesignCatalog,
  decodeDesignSnapshot,
  designForLayout,
  resolveDesign,
} from '@deckagent/design'

const neutral = builtInDesignCatalog.designSystems[0]
const frame = [{ kind: 'ellipse', x: 0.83, y: -0.35, width: 0.33, height: 0.59, fill: '#E8F6F8' }]

const layout = {
  margin: 58,
  titleAlign: 'left',
  cover: { background: '#1D262B', text: '#FFFFFF', align: 'left', frame: false },
  section: { background: '#E8F6F8', text: '#111A1F', align: 'center', frame: true },
  chrome: [
    { role: 'deck-title', corner: 'top-right' },
    { role: 'page-number', corner: 'bottom-right' },
  ],
}

const system = (id, extra) => ({ id, version: 1, name: id, theme: neutral.theme, rules: [], brandAssets: [], ...extra })
const pick = id => ({ designSystem: { id, version: 1 }, template: { id: 'html-basic', version: 4 } })
const catalog = createDesignCatalog([system('ds-layout', { frame, slideLayout: layout }), system('ds-plain', {})])

test('A design system keeps its slide layout, and the snapshot copies it', () => {
  assert.deepEqual(catalog.designSystems.find(item => item.id === 'ds-layout').slideLayout, layout)
  const snapshot = resolveDesign(pick('ds-layout'), catalog)
  assert.deepEqual(snapshot.slideLayout, layout)
  assert.equal(Object.hasOwn(resolveDesign(pick('ds-plain'), catalog), 'slideLayout'), false)
  assert.deepEqual(decodeDesignSnapshot(JSON.parse(JSON.stringify(snapshot))).slideLayout, layout)
  const other = createDesignCatalog([system('ds-layout', { frame, slideLayout: { ...layout, margin: 60 } })])
  assert.notEqual(snapshot.fingerprint, resolveDesign(pick('ds-layout'), other).fingerprint)
})

test('The catalog refuses a bad slide layout', () => {
  for (const slideLayout of [
    {},
    { margin: 23 },
    { margin: 97 },
    { margin: 40.5 },
    { titleAlign: 'right' },
    { cover: { ...layout.cover, background: '#1d262b' } },
    { section: { ...layout.section, extra: 1 } },
    { chrome: [] },
    { chrome: [layout.chrome[0], { role: 'deck-title', corner: 'top-left' }] },
    { chrome: [layout.chrome[0], { role: 'page-number', corner: 'top-right' }] },
    { chrome: [{ role: 'logo', corner: 'top-left' }] },
    { other: 1 },
  ])
    assert.throws(() => createDesignCatalog([system('ds-bad', { slideLayout })]), { code: 'DESIGN_CATALOG_INVALID' })
})

test('designForLayout gives the colours, the frame and the alignment of cover and section slides', () => {
  const snapshot = resolveDesign(pick('ds-layout'), catalog)
  const cover = designForLayout(snapshot, 'cover')
  assert.equal(cover.theme['color.background'], '#1D262B')
  assert.equal(cover.theme['color.text'], '#FFFFFF')
  assert.equal(cover.theme['color.muted'], '#FFFFFF')
  assert.equal(Object.hasOwn(cover, 'frame'), false)
  assert.equal(cover.slideLayout.titleAlign, 'left')
  const section = designForLayout(snapshot, 'section')
  assert.equal(section.theme['color.background'], '#E8F6F8')
  assert.deepEqual(section.frame, frame)
  assert.equal(section.slideLayout.titleAlign, 'center')
  assert.equal(designForLayout(snapshot, 'title-body'), snapshot)
  const plain = resolveDesign(pick('ds-plain'), catalog)
  assert.equal(designForLayout(plain, 'cover'), plain)
})
