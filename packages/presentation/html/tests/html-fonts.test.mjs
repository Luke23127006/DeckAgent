/**
 * Tests: the HTML slide embeds each font asset of its design snapshot.
 * Environment: the built packages in `lib/`. A fake reader of asset bytes.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-fonts.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-099.f) and the Decisions of
 * docs/build/feature/design-systems/plan/README.md (Font value, Slides).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { createDesignCatalog, builtInDesignCatalog, resolveDesign } from '@deckagent/design'
import { HtmlFormatAdapter } from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]
const id = `ba-0123456789abcdef${'0'.repeat(48)}`
const value = '"da-0123456789abcdef", system-ui, sans-serif'

const catalog = createDesignCatalog([
  {
    id: 'ds-1',
    version: 1,
    name: 'Acme',
    theme: { ...neutral.theme, 'font.heading': value },
    rules: [],
    brandAssets: [{ id, kind: 'font', name: 'Head.ttf', mediaType: 'font/ttf', role: 'font.heading' }],
  },
])

const document = {
  schemaVersion: 1,
  slideId: 'slide-font',
  title: 'Environment',
  layoutIntent: 'title-body',
  nodes: [{ id: 'body', kind: 'bullets', items: ['Forest'] }],
  provenance: [],
}

const context = {
  design: resolveDesign(
    { designSystem: { id: 'ds-1', version: 1 }, template: { id: 'html-basic', version: 4 } },
    catalog,
  ),
  layoutId: 'title-body',
  document,
  assets: [],
}

const bytes = Uint8Array.from([0, 1, 0, 0, 9, 9])

test('The preview of a build embeds the font of its design snapshot, and the saved slide allows data fonts', async () => {
  const html = new HtmlFormatAdapter(undefined, asset => (asset === id ? { mediaType: 'font/ttf', bytes } : undefined))
  const built = await html.build(html.context(context).starter, context)
  const rule = `@font-face{font-family:"da-0123456789abcdef";src:url(data:font/ttf;base64,${Buffer.from(bytes).toString('base64')});font-display:block}`
  assert.ok(built.preview.includes(rule))
  const text = new TextDecoder().decode(built.bytes)
  assert.equal(text.includes('@font-face'), false)
  assert.ok(text.includes('font-src data:'))
  assert.ok(text.includes(`--font-heading:${value}`))
})

test('A slide with a font asset that has no bytes is refused', async () => {
  for (const html of [new HtmlFormatAdapter(), new HtmlFormatAdapter(undefined, () => undefined)])
    await assert.rejects(
      async () => html.build(html.context(context).starter, context),
      error => error.code === 'ARTIFACT_ASSET_INVALID',
    )
})
