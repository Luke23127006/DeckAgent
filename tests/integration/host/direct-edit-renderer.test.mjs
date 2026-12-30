/**
 * Tests: `ArtifactRenderer.render` single-pass `EditableRegion` extraction and `'user-edit'`
 * overflow warning mode versus `'strict'` overflow rejection.
 *
 * Environment: real local headless Chromium via CDP on `1280x720` viewport with network blocked.
 * Run: `pnpm build && node --test tests/integration/host/direct-edit-renderer.test.mjs` or `pnpm test:integration`.
 * Expected values source: `docs/build/direct-edit/plan/task-04-extract-editable-regions-and-user-overflow-warnings.md`.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { artifactRenderer } from '../../../apps/host/lib/types/modules/deck/rendering/index.js'

const overflowHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:1280px;height:720px;font-family:sans-serif;font-size:32px}
p{margin:0;height:900px}
</style></head><body><h1 data-node-id="__title">Title</h1><p data-node-id="n1">${'Overflow '.repeat(260)}</p></body></html>`

const structuredHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:1280px;height:720px;font-family:sans-serif;font-size:24px;color:rgb(17,24,39);background:rgb(255,255,255)}
h1{margin:24px;font-size:40px;font-weight:700}
ul{margin:24px;padding-left:24px}
</style></head><body><h1 data-node-id="__title">Structured Slide</h1><ul data-node-id="b1"><li>First point</li><li>Second point</li></ul></body></html>`

test('user-edit returns overflow warnings while strict mode rejects overflow', { timeout: 60000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'da-render-edit-'))
  const renderer = artifactRenderer(dir, { idleMs: 5000 })
  try {
    const signal = AbortSignal.timeout(30000)
    await assert.rejects(
      () => renderer.render(overflowHtml, ['Title'], signal, 'strict'),
      error => error?.code === 'ARTIFACT_OVERFLOW',
    )

    const result = await renderer.render(overflowHtml, ['Title'], signal, 'user-edit')
    assert.ok(result.regions.some(r => r.nodeId === '__title' && r.bounds.width > 0 && r.bounds.height > 0))
    assert.ok(result.regions.some(r => r.nodeId === 'n1' && r.bounds.width > 0 && r.bounds.height > 0))
    assert.ok(result.warnings.some(w => w.code === 'ARTIFACT_OVERFLOW' && w.path === 'document.n1'))

    const structured = await renderer.render(structuredHtml, ['Structured Slide'], signal, 'strict')
    assert.deepEqual(structured.warnings, [])
    const titleRegion = structured.regions.find(r => r.nodeId === '__title' && r.subPath === undefined)
    assert.ok(titleRegion && titleRegion.bounds.width > 0 && titleRegion.bounds.height > 0)
    assert.equal(titleRegion.style?.fontSizePx, 40)
    assert.ok(structured.regions.some(r => r.nodeId === 'b1' && r.subPath === 'items.0'))
    assert.ok(structured.regions.some(r => r.nodeId === 'b1' && r.subPath === 'items.1'))
  } finally {
    await renderer.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
