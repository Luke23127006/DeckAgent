/**
 * Tests: a slide with a logo reads back and renders, and its content starts below the logo.
 * Environment: real local headless Chromium via CDP on a 1280x720 viewport with the network blocked.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/brand-logo-renderer.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V8, BR-017.V17, FR-099.g). The top margin is 32 px, and
 * 72 px with a large logo at the top.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, resolveDesign } from '@deckagent/design'
import { HtmlFormatAdapter } from '@deckagent/html-format'
import { encodePng } from '../../../scripts/lib/png.mjs'
import { artifactRenderer } from '../lib/types/modules/deck/rendering/index.js'

const neutral = builtInDesignCatalog.designSystems[0]
const id = `ba-${'d'.repeat(64)}`
const placement = { corner: 'top-right', size: 'large' }
const asset = { id, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null }

const catalog = createDesignCatalog([
  { id: 'ds-none', version: 1, name: 'None', theme: neutral.theme, rules: [], brandAssets: [] },
  { id: 'ds-logo', version: 1, name: 'Logo', theme: neutral.theme, rules: [], brandAssets: [{ ...asset, placement }] },
])

const png = encodePng({ width: 4, height: 4, data: Buffer.alloc(64, 200) })
const html = new HtmlFormatAdapter(undefined, key => (key === id ? { mediaType: 'image/png', bytes: png } : undefined))

const document = {
  schemaVersion: 1,
  slideId: 'slide-logo',
  title: 'Quarterly review',
  layoutIntent: 'title-body',
  nodes: [{ id: 'body', kind: 'bullets', items: ['Revenue grew in each region.'] }],
  provenance: [],
}

const page = async sid => {
  const context = {
    design: resolveDesign(
      { designSystem: { id: sid, version: 1 }, template: { id: 'html-basic', version: 4 } },
      catalog,
    ),
    layoutId: 'title-body',
    document,
    assets: [],
  }
  const built = await html.build(html.context(context).starter, context)
  return html.read(built.bytes, [])
}

test('A slide with a logo reads back and renders in a real browser', { timeout: 60000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'da-render-logo-'))
  const renderer = artifactRenderer(dir, { idleMs: 5000 })
  try {
    const signal = AbortSignal.timeout(30000)
    const withLogo = await renderer.render(await page('ds-logo'), ['Quarterly review'], signal, 'user-edit')
    const without = await renderer.render(await page('ds-none'), ['Quarterly review'], signal, 'user-edit')
    const title = result => result.regions.find(region => region.nodeId === '__title').bounds
    assert.equal(title(without).y, 32)
    assert.deepEqual(title(withLogo), { ...title(without), y: 72 })
  } finally {
    await renderer.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
})
