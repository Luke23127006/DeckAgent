/**
 * Tests: a design system keeps a valid slide frame, refuses an invalid one, and its snapshot copies the frame.
 * Environment: the built package in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/slide-frame-data.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V9) and the Decisions of
 * docs/build/feature/design-systems/plan/README.md (Frame shape, Frame in the data).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, decodeDesignSnapshot, resolveDesign } from '@deckagent/design'

const neutral = builtInDesignCatalog.designSystems[0]
const ellipse = { kind: 'ellipse', x: 0.83, y: -0.35, width: 0.33, height: 0.59, fill: '#E8F6F8' }
const bar = { kind: 'rect', x: 0, y: 0.95, width: 1, height: 0.05, fill: '#7AB800' }
const system = (id, extra) => ({ id, version: 1, name: id, theme: neutral.theme, rules: [], brandAssets: [], ...extra })
const pick = id => ({ designSystem: { id, version: 1 }, template: { id: 'html-basic', version: 4 } })

test('A design system keeps its frame, and a design system without a frame has no frame key', () => {
  const catalog = createDesignCatalog([system('ds-frame', { frame: [ellipse, bar] }), system('ds-plain', {})])
  const byId = id => catalog.designSystems.find(item => item.id === id)
  assert.deepEqual(byId('ds-frame').frame, [ellipse, bar])
  assert.equal(Object.hasOwn(byId('ds-plain'), 'frame'), false)
})

test('The catalog refuses an empty frame, 13 shapes, an unknown kind and a fill that is not uppercase hex', () => {
  for (const frame of [
    [],
    Array.from({ length: 13 }, () => bar),
    [{ ...bar, kind: 'triangle' }],
    [{ ...bar, fill: '#7ab800' }],
    [{ ...bar, fill: 'green' }],
    [{ ...bar, extra: 1 }],
    [{ ...bar, width: 0 }],
  ])
    assert.throws(() => createDesignCatalog([system('ds-bad', { frame })]), { code: 'DESIGN_CATALOG_INVALID' })
})

test('The snapshot copies the frame, the frame changes the fingerprint, and a decoded snapshot keeps it', () => {
  const catalog = createDesignCatalog([system('ds-frame', { frame: [ellipse] }), system('ds-plain', {})])
  const framed = resolveDesign(pick('ds-frame'), catalog)
  const plain = resolveDesign(pick('ds-plain'), catalog)
  assert.deepEqual(framed.frame, [ellipse])
  assert.equal(Object.hasOwn(plain, 'frame'), false)
  const other = resolveDesign(
    pick('ds-frame'),
    createDesignCatalog([system('ds-frame', { frame: [{ ...ellipse, fill: '#E6EFD6' }] })]),
  )
  assert.notEqual(framed.fingerprint, other.fingerprint)
  assert.deepEqual(decodeDesignSnapshot(JSON.parse(JSON.stringify(framed))).frame, [ellipse])
  assert.equal(Object.hasOwn(decodeDesignSnapshot(JSON.parse(JSON.stringify(plain))), 'frame'), false)
})
