# Task 4: Extract editable regions and user overflow warnings

Read this file to learn the steps of Task 4, which extends CDP `ArtifactRenderer` and `dom-validation.ts` to extract `EditableRegion[]` in `1280x720` coordinates and return non-blocking `LayoutWarning[]` for `'user-edit'` mode.

**Type:** Code

**Read first:**
- [Global Constraints](README.md#global-constraints) and [Task protocol](README.md#task-protocol) in `README.md`
- `apps/host/src/modules/deck/rendering/dom-validation.ts`
- `apps/host/src/modules/deck/rendering/artifact-renderer.ts`
- `apps/host/src/modules/deck/rendering/index.ts`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/host/src/modules/deck/rendering/dom-validation.ts` (`buildValidationExpression`, `parseValidationReport`)
- Change: `apps/host/src/modules/deck/rendering/artifact-renderer.ts` (`ArtifactRenderer.render` options and `RenderCheckResult`)
- Change: `apps/host/src/modules/deck/rendering/index.ts` (export `RenderCheckMode`, `RenderCheckResult`)
- Test: `apps/host/tests/direct-edit-renderer.test.mjs`

**Interfaces:**
- Uses: `EditableRegion`, `LayoutWarning`, `decodeEditableRegions`, `decodeLayoutWarnings` from `@deckagent/presentation-document`.
- Produces:
  - `export type RenderCheckMode = 'strict' | 'user-edit'`
  - `export interface RenderCheckResult { readonly regions: readonly EditableRegion[]; readonly warnings: readonly LayoutWarning[] }`
  - `ArtifactRenderer.render(html: string, requiredText: readonly string[], caller: AbortSignal, mode?: RenderCheckMode): Promise<RenderCheckResult>`

**STOP when:** Existing `e2e/artifact-rendering.test.mjs` fails, or `'strict'` mode stops throwing `ARTIFACT_OVERFLOW`.

**Forbidden:** Do not disable `Network.setBlockedURLs`, incognito CDP contexts, or `1280x720` emulation in `artifact-renderer.ts`.

- [ ] **Step 1: Write the failing test**

Create `apps/host/tests/direct-edit-renderer.test.mjs` with a header comment following `docs/conventions/testware.md`:

```js
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { artifactRenderer } from '../lib/modules/deck/rendering/index.js'

const overflowHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:1280px;height:720px;font-family:sans-serif;font-size:32px}
p{margin:0;height:900px}
</style></head><body><h1 data-node-id="__title">Title</h1><p data-node-id="n1">${'Overflow '.repeat(120)}</p></body></html>`

test('user-edit returns overflow warnings while strict mode rejects overflow', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'da-render-edit-'))
  const renderer = artifactRenderer(dir, { idleMs: 5000 })
  try {
    const signal = AbortSignal.timeout(15000)
    await assert.rejects(
      () => renderer.render(overflowHtml, ['Title'], signal, 'strict'),
      error => error?.code === 'ARTIFACT_OVERFLOW',
    )

    const result = await renderer.render(overflowHtml, ['Title'], signal, 'user-edit')
    assert.ok(result.regions.some(r => r.nodeId === '__title' && r.bounds.width > 0 && r.bounds.height > 0))
    assert.ok(result.regions.some(r => r.nodeId === 'n1'))
    assert.ok(result.warnings.some(w => w.code === 'ARTIFACT_OVERFLOW' && w.path === 'document.n1'))
  } finally {
    await renderer.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
```

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/direct-edit-renderer.test.mjs`
Expected: FAIL. The output reports that `render` throws on `'user-edit'` or returns `undefined` instead of `{ regions, warnings }`.

- [ ] **Step 3: Implement single-pass region extraction and `'user-edit'` warning mode**

1. Update `buildValidationExpression(requiredText, mode)` in `apps/host/src/modules/deck/rendering/dom-validation.ts`:
   - Collect `regions` in the same `Runtime.evaluate` pass by querying every `[data-node-id]` element (and `li` children with `subPath: 'items.<index>'`, `figcaption` with `subPath: 'caption'`), reading `getBoundingClientRect()` (`x`, `y`, `width`, `height`) and computed `fontFamily`, `fontSize`, `fontWeight`, `lineHeight`, `textAlign`, `color`, and `backgroundColor`.
   - In `'strict'` mode (default): keep the exact current fail-fast behavior for `ARTIFACT_OVERFLOW`, `ARTIFACT_LAYOUT_GEOMETRY`, `ARTIFACT_UNREADABLE`, `ARTIFACT_IMAGE_UNREADABLE`, `ARTIFACT_EMPTY`, and `ARTIFACT_REQUIRED_CONTENT_MISSING`.
   - In `'user-edit'` mode: still fail immediately on `ARTIFACT_IMAGE_UNREADABLE` and `ARTIFACT_EMPTY`, but collect `ARTIFACT_OVERFLOW` and `ARTIFACT_LAYOUT_GEOMETRY` findings into `warnings` instead of failing, and return `{ code: 'ok', regions, warnings }`.
2. Replace `assertValidationReport` with `parseValidationReport(report): RenderCheckResult` validating `regions` via `decodeEditableRegions` and `warnings` via `decodeLayoutWarnings`.
3. Update `ArtifactRenderer.render` in `apps/host/src/modules/deck/rendering/artifact-renderer.ts` to accept `mode: RenderCheckMode = 'strict'` and return `Promise<RenderCheckResult>`.

- [ ] **Step 4: Run tests and static checks**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/direct-edit-renderer.test.mjs e2e/artifact-rendering.test.mjs`
Expected: PASS. The output contains `# fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
