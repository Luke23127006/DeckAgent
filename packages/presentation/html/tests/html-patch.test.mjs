/**
 * Tests: `HtmlFormatAdapter.capabilities`, `HtmlFormatAdapter.patch` (controlled v3 rebuild and
 * custom v2 `parse5` AST patching preserving Agent CSS), and `PptxFormatAdapter.capabilities`.
 *
 * Environment: pure Node.js (`node:test`) with zero filesystem or network I/O.
 * Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-patch.test.mjs`
 * Expected values source: `docs/build/direct-edit/plan/task-03-implement-html-adapter-patch-and-capabilities.md`.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveDesign } from '@deckagent/design'
import { PptxFormatAdapter } from '@deckagent/pptx-format'
import { HtmlFormatAdapter } from '../lib/index.js'

test('patches v3 controlled and v2 custom HTML without losing styles', () => {
  const adapter = new HtmlFormatAdapter()
  const pptx = new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })
  const v3Design = resolveDesign({ template: { id: 'html-basic', version: 3 } })
  const v2Design = resolveDesign({ template: { id: 'html-basic', version: 2 } })

  const expectedCapabilities = {
    text: true,
    notes: true,
    layoutSwitch: true,
    nodeStyleOverrides: false,
    freeformGeometry: false,
  }
  assert.deepEqual(adapter.capabilities(v3Design), {
    ...expectedCapabilities,
    nodeStyleOverrides: true,
    freeformGeometry: true,
  })
  assert.deepEqual(pptx.capabilities(v3Design), expectedCapabilities)

  const v3Doc = {
    schemaVersion: 1,
    slideId: 's1',
    title: 'Updated Title',
    layoutIntent: 'title-body',
    nodes: [{ id: 'n1', kind: 'bullets', items: ['First <safe>', 'Second'] }],
    provenance: [],
  }

  const v3Source = adapter.patch('<section></section>', {
    design: v3Design,
    layoutId: 'title-body',
    assets: [],
    document: v3Doc,
  })
  const v3Built = adapter.build(v3Source, {
    design: v3Design,
    layoutId: 'title-body',
    assets: [],
    document: v3Doc,
  })
  assert.equal(v3Built.descriptor.policyVersion, 'html-layout-v3')
  assert.match(v3Built.preview ?? '', /Updated Title/)
  assert.match(v3Built.preview ?? '', /First &lt;safe&gt;/)

  const v2Doc = {
    schemaVersion: 1,
    slideId: 's1',
    title: 'Custom Title',
    layoutIntent: 'title-body',
    nodes: [{ id: 'n1', kind: 'text', text: 'Updated Body <safe>' }],
    provenance: [],
  }
  const customV2 =
    '<style>.custom-box{padding:24px}</style><section class="custom-box"><h1 data-node-id="__title">Old</h1><p data-node-id="n1">Old body</p><p data-node-id="removed">Drop me</p></section>'
  const v2Patched = adapter.patch(customV2, {
    design: v2Design,
    layoutId: 'title-body',
    assets: [],
    document: v2Doc,
  })
  assert.match(v2Patched, /\.custom-box\{padding:24px\}/)
  assert.doesNotMatch(v2Patched, /Drop me/)
  const v2Built = adapter.build(v2Patched, {
    design: v2Design,
    layoutId: 'title-body',
    assets: [],
    document: v2Doc,
  })
  assert.equal(v2Built.descriptor.policyVersion, 'html-document-v2')
  assert.match(v2Built.preview ?? '', /Updated Body &lt;safe&gt;/)

  const v2WithNewNode = {
    ...v2Doc,
    nodes: [...v2Doc.nodes, { id: 'n2', kind: 'text', text: 'Brand new node' }],
  }
  const v2Fallback = adapter.patch(customV2, {
    design: v2Design,
    layoutId: 'title-body',
    assets: [],
    document: v2WithNewNode,
  })
  const v2FallbackBuilt = adapter.build(v2Fallback, {
    design: v2Design,
    layoutId: 'title-body',
    assets: [],
    document: v2WithNewNode,
  })
  assert.match(v2FallbackBuilt.preview ?? '', /Brand new node/)
})

test('patches structured nodes, escapes script-like text, and falls back on layout change', () => {
  const adapter = new HtmlFormatAdapter()
  const v2Design = resolveDesign({ template: { id: 'html-basic', version: 2 } })
  const asset = {
    assetId: 'asset-1',
    byteSize: 8,
    bytes: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
  }

  const structuredSource =
    '<style>.brand-card{border-radius:12px;padding:16px}</style>' +
    '<section class="da-slide da-image-text brand-card">' +
    '<h1 data-node-id="__title">Old</h1>' +
    '<ul data-node-id="b1"><li>Old item</li></ul>' +
    '<div data-node-id="c1"><ul><li>Old col</li></ul></div>' +
    '<div data-node-id="m1"><div><strong>0</strong><p>Old metric</p></div></div>' +
    '<figure data-node-id="img1"><img src="asset:old" alt="Old"><figcaption>Old cap</figcaption></figure>' +
    '</section>'

  const updatedDoc = {
    schemaVersion: 1,
    slideId: 's2',
    title: 'Quarterly <script>alert(1)</script> Review',
    layoutIntent: 'image-text',
    nodes: [
      { id: 'b1', kind: 'bullets', items: ['Item A', 'Item B'] },
      { id: 'c1', kind: 'columns', columns: [{ bullets: ['Left 1'] }, { bullets: ['Right 1'] }] },
      { id: 'm1', kind: 'metrics', items: [{ value: '99%', label: 'Uptime' }] },
      { id: 'img1', kind: 'image', assetId: 'asset-1', caption: 'Chart caption' },
    ],
    provenance: [],
  }

  const patched = adapter.patch(structuredSource, {
    design: v2Design,
    layoutId: 'image-text',
    assets: [asset],
    document: updatedDoc,
  })
  assert.match(patched, /\.brand-card\{border-radius:12px;padding:16px\}/)
  assert.doesNotMatch(patched, /<script>/)
  assert.match(patched, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  const built = adapter.build(patched, {
    design: v2Design,
    layoutId: 'image-text',
    assets: [asset],
    document: updatedDoc,
  })
  assert.equal(built.descriptor.policyVersion, 'html-document-v2')
  assert.match(built.preview ?? '', /99%/)
  assert.match(built.preview ?? '', /Chart caption/)

  const layoutSwitched = adapter.patch(structuredSource, {
    design: v2Design,
    layoutId: 'two-column',
    assets: [asset],
    document: { ...updatedDoc, layoutIntent: 'two-column' },
  })
  assert.match(layoutSwitched, /da-two-column/)
  const switchedBuilt = adapter.build(layoutSwitched, {
    design: v2Design,
    layoutId: 'two-column',
    assets: [asset],
    document: { ...updatedDoc, layoutIntent: 'two-column' },
  })
  assert.equal(switchedBuilt.descriptor.policyVersion, 'html-document-v2')
})

test('FR-092.b: HtmlFormatAdapter permits recorded user style overrides on v3 and v2 while blocking Agent raw colors', () => {
  const adapter = new HtmlFormatAdapter()
  const v3Design = resolveDesign({ template: { id: 'html-basic', version: 3 } })
  const v2Design = resolveDesign({ template: { id: 'html-basic', version: 2 } })
  const baseDoc = {
    schemaVersion: 1,
    slideId: 's1',
    title: 'Quarterly Results',
    titleStyleOverrides: { color: '#dc2626', fontWeight: 'bold', textAlign: 'center' },
    layoutIntent: 'title-body',
    nodes: [
      {
        id: 'n1',
        kind: 'bullets',
        items: ['Revenue grew 18%'],
        styleOverrides: { fontFamily: 'Georgia, serif', fontSizePx: 22, fontStyle: 'italic' },
      },
    ],
    provenance: [],
  }

  assert.equal(adapter.capabilities(v3Design).nodeStyleOverrides, true)

  const userV3 = {
    design: v3Design,
    layoutId: 'title-body',
    assets: [],
    document: baseDoc,
    allowUserStyleOverrides: true,
  }
  const patchedV3 = adapter.patch('', userV3)
  const builtV3 = adapter.build(patchedV3, userV3)
  assert.ok(builtV3.preview?.includes('color:#dc2626'))
  assert.ok(builtV3.preview?.includes('font-family:Georgia, serif'))

  const agentV3 = { design: v3Design, layoutId: 'title-body', assets: [], document: baseDoc }
  assert.throws(
    () => adapter.build(patchedV3, agentV3),
    error => error?.code === 'ARTIFACT_THEME_MISMATCH',
  )

  const customV2 =
    '<style>.custom-card{padding:20px}</style><section class="custom-card"><h1 data-node-id="__title" style="padding:4px">Old</h1><ul data-node-id="n1"><li>Old</li></ul></section>'
  const userV2 = {
    design: v2Design,
    layoutId: 'title-body',
    assets: [],
    document: baseDoc,
    allowUserStyleOverrides: true,
  }
  const patchedV2 = adapter.patch(customV2, userV2)
  const builtV2 = adapter.build(patchedV2, userV2)
  assert.ok(builtV2.preview?.includes('color:#dc2626'))
  assert.ok(builtV2.preview?.includes('padding:4px'))
})

test('FR-093.c: user style overrides persist when the deck design theme changes', () => {
  const adapter = new HtmlFormatAdapter()
  const v3Design = resolveDesign({ template: { id: 'html-basic', version: 3 } })
  const doc = {
    schemaVersion: 1,
    slideId: 's1',
    title: 'Theme Switch',
    titleStyleOverrides: { color: '#2563eb' },
    layoutIntent: 'title-body',
    nodes: [{ id: 'n1', kind: 'bullets', items: ['Keep local color'] }],
    provenance: [],
  }
  const alternateDesign = {
    ...v3Design,
    theme: { ...v3Design.theme, 'color.text': '#f8fafc', 'color.background': '#0f172a' },
  }
  const ctx = {
    design: alternateDesign,
    layoutId: 'title-body',
    assets: [],
    document: doc,
    allowUserStyleOverrides: true,
  }
  const built = adapter.build(adapter.patch('', ctx), ctx)
  assert.ok(built.preview?.includes('--color-background:#0f172a'))
  assert.ok(built.preview?.includes('color:#2563eb'))
})

test('applies user box overrides on v3 and v2, blocks Agent position fixed, and preserves overrides across theme switch', () => {
  const adapter = new HtmlFormatAdapter()
  const v3Design = resolveDesign({ template: { id: 'html-basic', version: 3 } })
  const v2Design = resolveDesign({ template: { id: 'html-basic', version: 2 } })
  const doc = {
    schemaVersion: 1,
    slideId: 's1',
    title: 'Positioned Title',
    titleBoxOverride: { x: 80, y: 40, width: 640, height: 88 },
    layoutIntent: 'title-body',
    nodes: [
      {
        id: 'n1',
        kind: 'bullets',
        items: ['Placed bullet'],
        boxOverride: { x: 100, y: 200, width: 520, height: 220 },
      },
    ],
    provenance: [],
  }

  assert.equal(adapter.capabilities(v3Design).freeformGeometry, true)

  const userV3 = {
    design: v3Design,
    layoutId: 'title-body',
    assets: [],
    document: doc,
    allowUserStyleOverrides: true,
    allowUserBoxOverrides: true,
  }
  const patchedV3 = adapter.patch('', userV3)
  const builtV3 = adapter.build(patchedV3, userV3)
  assert.ok(builtV3.preview?.includes('position:fixed;left:80px;top:40px;width:640px;height:88px'))
  assert.ok(builtV3.preview?.includes('position:fixed;left:100px;top:200px;width:520px;height:220px'))

  const agentV3 = { design: v3Design, layoutId: 'title-body', assets: [], document: doc }
  assert.throws(
    () => adapter.build(patchedV3, agentV3),
    error => error?.code === 'ARTIFACT_UNSAFE_CSS',
  )

  const customV2 =
    '<style>.card{padding:16px}</style><section class="card"><h1 data-node-id="__title" style="padding:4px">Old</h1><ul data-node-id="n1" style="padding:6px"><li>Old</li></ul></section>'
  const userV2 = { ...userV3, design: v2Design }
  const patchedV2 = adapter.patch(customV2, userV2)
  const builtV2 = adapter.build(patchedV2, userV2)
  assert.ok(builtV2.preview?.includes('position:fixed;left:80px;top:40px;width:640px;height:88px'))
  assert.ok(builtV2.preview?.includes('padding:4px'))

  const clearedDoc = {
    ...doc,
    titleBoxOverride: undefined,
    nodes: [{ id: 'n1', kind: 'bullets', items: ['Placed bullet'] }],
  }
  const clearedV2 = adapter.patch(patchedV2, { ...userV2, document: clearedDoc })
  assert.equal(clearedV2.includes('position:fixed'), false)
  assert.ok(clearedV2.includes('padding:4px'))

  const darkDesign = {
    ...v3Design,
    theme: { ...v3Design.theme, 'color.text': '#f8fafc', 'color.background': '#0f172a' },
  }
  const themeCtx = { ...userV3, design: darkDesign }
  const themeBuilt = adapter.build(adapter.patch('', themeCtx), themeCtx)
  assert.ok(themeBuilt.preview?.includes('--color-background:#0f172a'))
  assert.ok(themeBuilt.preview?.includes('position:fixed;left:80px;top:40px;width:640px;height:88px'))
})
