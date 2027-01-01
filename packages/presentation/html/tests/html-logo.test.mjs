/**
 * Tests: the HTML slide shows the logo of its design snapshot at the placement of the logo.
 * Environment: the built packages in `lib/`. A fake reader of asset bytes.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-logo.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V8, FR-099.g) and the Decisions of
 * docs/build/feature/design-systems/plan/README.md (Logo box).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, resolveDesign } from '@deckagent/design'
import { HtmlFormatAdapter } from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]
const id = `ba-${'c'.repeat(64)}`
const logo = { id, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null }
const system = (sid, brandAssets) => ({ id: sid, version: 1, name: sid, theme: neutral.theme, rules: [], brandAssets })

const catalog = createDesignCatalog([
  system('ds-none', []),
  system('ds-unplaced', [logo]),
  system('ds-top', [{ ...logo, placement: { corner: 'top-right', size: 'medium' } }]),
  system('ds-bottom', [{ ...logo, placement: { corner: 'bottom-left', size: 'large' } }]),
])

const document = {
  schemaVersion: 1,
  slideId: 'slide-logo',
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

const bytes = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2])
const html = new HtmlFormatAdapter(undefined, asset => (asset === id ? { mediaType: 'image/png', bytes } : undefined))

const build = async sid =>
  new TextDecoder().decode((await html.build(html.context(context(sid)).starter, context(sid))).bytes)

test('A slide without a logo placement has the same text as a slide without a logo', async () => {
  const none = await build('ds-none')
  assert.equal(await build('ds-unplaced'), none)
  assert.equal(none.includes('body::after'), false)
})

test('A slide shows the logo in the margin at its corner and size', async () => {
  const data = `url(data:image/png;base64,${Buffer.from(bytes).toString('base64')})`
  const top = await build('ds-top')
  assert.ok(top.includes('--slide-margin:32px;--slide-margin-top:64px;--slide-margin-bottom:32px'))
  assert.ok(top.includes('top:calc((var(--slide-margin-top) - 32px)/2);right:var(--slide-margin);'))
  // The box is wide, so that a logo with a long name has its full height too.
  assert.ok(top.includes('width:256px;height:32px;'))
  assert.ok(top.includes(`background:${data} right center/contain no-repeat`))
  const bottom = await build('ds-bottom')
  assert.ok(bottom.includes('--slide-margin:32px;--slide-margin-top:32px;--slide-margin-bottom:72px'))
  assert.ok(bottom.includes('bottom:calc((var(--slide-margin-bottom) - 40px)/2);left:var(--slide-margin);'))
  assert.ok(bottom.includes('width:320px;height:40px;'))
  assert.equal(html.read(new TextEncoder().encode(top), []).includes('body::after'), true)
})

test('A slide with a placed logo that has no bytes is refused', async () => {
  for (const adapter of [new HtmlFormatAdapter(), new HtmlFormatAdapter(undefined, () => undefined)])
    await assert.rejects(
      async () => adapter.build(adapter.context(context('ds-top')).starter, context('ds-top')),
      error => error.code === 'ARTIFACT_ASSET_INVALID',
    )
})
