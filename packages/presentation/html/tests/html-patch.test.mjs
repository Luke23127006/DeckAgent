/**
 * Tests: `HtmlFormatAdapter.capabilities`, `HtmlFormatAdapter.patch` (controlled rebuild of HTML Basic v4),
 * and `PptxFormatAdapter.capabilities`.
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

test('patches controlled HTML without losing styles', () => {
  const adapter = new HtmlFormatAdapter()
  const pptx = new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })
  const v4Design = resolveDesign({ template: { id: 'html-basic', version: 4 } })

  const expectedCapabilities = {
    text: true,
    notes: true,
    layoutSwitch: true,
    nodeStyleOverrides: false,
    freeformGeometry: false,
  }
  assert.deepEqual(adapter.capabilities(v4Design), {
    ...expectedCapabilities,
    nodeStyleOverrides: true,
    freeformGeometry: true,
  })
  assert.deepEqual(pptx.capabilities(v4Design), expectedCapabilities)

  const v4Doc = {
    schemaVersion: 1,
    slideId: 's1',
    title: 'Updated Title',
    layoutIntent: 'title-body',
    nodes: [{ id: 'n1', kind: 'bullets', items: ['First <safe>', 'Second'] }],
    provenance: [],
  }

  const v4Source = adapter.patch('<section></section>', {
    design: v4Design,
    layoutId: 'title-body',
    assets: [],
    document: v4Doc,
  })
  const v4Built = adapter.build(v4Source, {
    design: v4Design,
    layoutId: 'title-body',
    assets: [],
    document: v4Doc,
  })
  assert.equal(v4Built.descriptor.policyVersion, 'html-layout-v3')
  assert.match(v4Built.preview ?? '', /Updated Title/)
  assert.match(v4Built.preview ?? '', /First &lt;safe&gt;/)
})

test('FR-092.b: HtmlFormatAdapter permits recorded user style overrides while blocking Agent raw colors', () => {
  const adapter = new HtmlFormatAdapter()
  const v4Design = resolveDesign({ template: { id: 'html-basic', version: 4 } })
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

  assert.equal(adapter.capabilities(v4Design).nodeStyleOverrides, true)

  const userV4 = {
    design: v4Design,
    layoutId: 'title-body',
    assets: [],
    document: baseDoc,
    allowUserStyleOverrides: true,
  }
  const patchedV4 = adapter.patch('', userV4)
  const builtV4 = adapter.build(patchedV4, userV4)
  assert.ok(builtV4.preview?.includes('color:#dc2626'))
  assert.ok(builtV4.preview?.includes('font-family:Georgia, serif'))

  const agentV4 = { design: v4Design, layoutId: 'title-body', assets: [], document: baseDoc }
  assert.throws(
    () => adapter.build(patchedV4, agentV4),
    error => error?.code === 'ARTIFACT_THEME_MISMATCH',
  )
})

test('FR-093.c: user style overrides persist when the deck design theme changes', () => {
  const adapter = new HtmlFormatAdapter()
  const v4Design = resolveDesign({ template: { id: 'html-basic', version: 4 } })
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
    ...v4Design,
    theme: { ...v4Design.theme, 'color.text': '#f8fafc', 'color.background': '#0f172a' },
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

test('applies user box overrides, blocks Agent position fixed, and preserves overrides across theme switch', () => {
  const adapter = new HtmlFormatAdapter()
  const v4Design = resolveDesign({ template: { id: 'html-basic', version: 4 } })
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

  assert.equal(adapter.capabilities(v4Design).freeformGeometry, true)

  const userV4 = {
    design: v4Design,
    layoutId: 'title-body',
    assets: [],
    document: doc,
    allowUserStyleOverrides: true,
    allowUserBoxOverrides: true,
  }
  const patchedV4 = adapter.patch('', userV4)
  const builtV4 = adapter.build(patchedV4, userV4)
  assert.ok(builtV4.preview?.includes('position:fixed;left:80px;top:40px;width:640px;height:88px'))
  assert.ok(builtV4.preview?.includes('position:fixed;left:100px;top:200px;width:520px;height:220px'))

  const agentV4 = { design: v4Design, layoutId: 'title-body', assets: [], document: doc }
  assert.throws(
    () => adapter.build(patchedV4, agentV4),
    error => error?.code === 'ARTIFACT_UNSAFE_CSS',
  )

  const darkDesign = {
    ...v4Design,
    theme: { ...v4Design.theme, 'color.text': '#f8fafc', 'color.background': '#0f172a' },
  }
  const themeCtx = { ...userV4, design: darkDesign }
  const themeBuilt = adapter.build(adapter.patch('', themeCtx), themeCtx)
  assert.ok(themeBuilt.preview?.includes('--color-background:#0f172a'))
  assert.ok(themeBuilt.preview?.includes('position:fixed;left:80px;top:40px;width:640px;height:88px'))
})
