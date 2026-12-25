/**
 * Tests: the Host renderer measures a slide with the font that the slide embeds.
 * Environment: real local headless Chromium via CDP on a 1280x720 viewport with the network blocked.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/brand-font-renderer.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-099.f).
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { artifactRenderer } from '../lib/types/modules/deck/rendering/index.js'

const font = readFileSync(
  createRequire(new URL('../package.json', import.meta.url)).resolve(
    'pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf',
  ),
)

const page = face => `<!doctype html><html><head><meta charset="utf-8"><style>${face}
html,body{margin:0;width:1280px;height:720px}
h1{margin:24px;font-family:"da-0123456789abcdef",monospace;font-size:40px;display:inline-block}
</style></head><body><h1 data-node-id="__title">Quarterly review of the brand</h1></body></html>`

test('A slide with an embedded font measures with that font', { timeout: 60000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'da-render-font-'))
  const renderer = artifactRenderer(dir, { idleMs: 5000 })
  try {
    const signal = AbortSignal.timeout(30000)
    const face = `@font-face{font-family:"da-0123456789abcdef";src:url(data:font/ttf;base64,${font.toString('base64')});font-display:block}`
    const embedded = await renderer.render(page(face), ['Quarterly'], signal, 'user-edit')
    const fallback = await renderer.render(page(''), ['Quarterly'], signal, 'user-edit')
    const width = result => result.regions.find(region => region.nodeId === '__title').bounds.width
    assert.notEqual(Math.round(width(embedded)), Math.round(width(fallback)))
  } finally {
    await renderer.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
})
