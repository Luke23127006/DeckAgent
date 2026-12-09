# Task 45: Embed fonts in the slides

Read this file to add the fonts of a design system to the render check and to the CSP of each slide (Task 45).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `packages/presentation/html/src/policy.ts` (the functions `compileArtifact` and `materializeArtifact`)
- `packages/presentation/html/src/index.ts` (the class `HtmlFormatAdapter`: the constructor and the method `build`)
- `packages/presentation/pptx/src/layout-solver.ts` (the function `resolveFontFace`)
- `apps/host/src/http/app.ts` (the function that sets the `content-security-policy` of the app)
- `e2e/http-edge.test.mjs` (the expected CSP of the app)
- `apps/host/src/modules/deck/deck-store.ts`
- `apps/host/src/server.ts` (the creation of `decks` and of `brandAssets`)
- `apps/host/tests/direct-edit-renderer.test.mjs` (the imports and the first test)

**Files:**
- Change: `packages/presentation/html/src/policy.ts`
- Change: `packages/presentation/html/src/index.ts`
- Change: `packages/presentation/pptx/src/layout-solver.ts`
- Change: `apps/host/src/http/app.ts`
- Change: `e2e/http-edge.test.mjs` (the expected CSP of the app only)
- Change: `apps/host/src/modules/deck/deck-store.ts`
- Change: `apps/host/src/server.ts`
- Create: `packages/presentation/html/tests/html-fonts.test.mjs`
- Create: `packages/presentation/pptx/tests/pptx-brand-font.test.mjs`
- Create: `apps/host/tests/brand-font-renderer.test.mjs`
- Change: `package.json` (the script `test:design-systems`: add the three new test files at the end)

**Interfaces:**
- Uses: `DesignSnapshot.brandAssets: readonly BrandAsset[]` and `brandFontFamily(asset: BrandAsset): string` from `@deckagent/design` (Task 42). `SqliteBrandAssetStore.read(id)` (Task 44).
- Produces in `packages/presentation/html/src/index.ts`: `export type BrandAssetReader = (id: string) => { readonly mediaType: string; readonly bytes: Uint8Array } | undefined`, and the constructor `HtmlFormatAdapter(template?: HtmlTemplateBundle, readAsset?: BrandAssetReader)`.
- `materializeArtifact` adds the last parameter `fonts: readonly { readonly family: string; readonly mediaType: string; readonly bytes: Uint8Array }[] = []`. `compileArtifact` does not get fonts.
- `DeckStoreDependencies` adds `readonly brandAsset: BrandAssetReader`. `createDeckStore` creates `new HtmlFormatAdapter(undefined, deps.brandAsset)`.

Rules:

| Part | Rule |
| --- | --- |
| Fonts of a build | `build` takes each asset of `input.design.brandAssets` with `kind: 'font'`, in the list order. It reads the bytes with `readAsset`. No reader, or no bytes, gives `DeckError('ARTIFACT_ASSET_INVALID')`. `build` gives the fonts to `materializeArtifact` for `preview` only. `bytes` has no font bytes. `readPreview` gives no fonts |
| Style | `materializeArtifact` puts `<style>` with one rule for each font before the first `<style>` of the document: `@font-face{font-family:"<family>";src:url(data:<media type>;base64,<base64 of the bytes>);font-display:block}` |
| Slide CSP | The meta CSP of the slide is `default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'` |
| App CSP | The CSP of the app in `app.ts` adds `font-src data:` after `img-src blob: data:;` |
| PPTX | `resolveFontFace(themeFont, fonts)`: when `themeFont` matches `^"da-[0-9a-f]{16}", system-ui, sans-serif$`, it gives the face of `fonts['system-ui, sans-serif']` |
| Host wiring | `server.ts` gives `brandAsset: id => brandAssets?.read(id)` to `createDeckStore`, with a `let brandAssets` that the storage layer sets when it creates the store |

**STOP when:** Task protocol only.

**Forbidden:** Do not change the sandbox CSP of the files in `/samples/`.

- [x] **Step 1: Write the failing tests**

Create `packages/presentation/html/tests/html-fonts.test.mjs`:

```js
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
  design: resolveDesign({ designSystem: { id: 'ds-1', version: 1 }, template: { id: 'html-basic', version: 2 } }, catalog),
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
```

Create `packages/presentation/pptx/tests/pptx-brand-font.test.mjs`:

```js
/**
 * Tests: the PPTX format maps an embedded font of a design system to the face of system-ui.
 * Environment: the built package in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-brand-font.test.mjs
 * Expected values source: the Decisions of docs/build/feature/design-systems/plan/README.md (Scope of Revision 6, Font value).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveFontFace } from '../lib/index.js'

test('An embedded font uses the face of system-ui in PPTX', () => {
  const fonts = { 'system-ui, sans-serif': 'Arial' }
  assert.equal(resolveFontFace('"da-0123456789abcdef", system-ui, sans-serif', fonts), 'Arial')
  assert.throws(() => resolveFontFace('"Bahnschrift", sans-serif', fonts), error => error.code === 'FORMAT_FONT_MAPPING_REQUIRED')
})
```

Create `apps/host/tests/brand-font-renderer.test.mjs`:

```js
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
  createRequire(new URL('../package.json', import.meta.url)).resolve('pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf'),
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
    rmSync(dir, { recursive: true, force: true })
  }
})
```


- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-fonts.test.mjs`
Expected: FAIL. The first test fails at `built.preview.includes(rule)`. When the build fails only in `apps/web`, write it in the report, run `npx tsc -b packages/presentation/html packages/presentation/pptx apps/host && node scripts/build-workspace.mjs`, then the test.

Run: `node --test apps/host/tests/brand-font-renderer.test.mjs`
Expected: `ℹ fail 0`. This test checks the browser of the renderer with a hand-written slide. The renderer does not change in this task. When the test fails, stop: the browser does not load a data font, and the plan needs a new decision.

- [x] **Step 3: Implement the changes**

Change the files by the Interfaces and the rules above. Give each other `new HtmlFormatAdapter()` of the tests no argument. They use no font asset.

- [x] **Step 4: Run the checks**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-fonts.test.mjs packages/presentation/html/tests/html-template.test.mjs packages/presentation/html/tests/html-patch.test.mjs packages/presentation/pptx/tests/pptx-brand-font.test.mjs packages/presentation/pptx/tests/pptx-adapter.test.mjs apps/host/tests/brand-font-renderer.test.mjs e2e/http-edge.test.mjs`
Expected: `ℹ fail 0`. Use the build command of Step 2 when the build fails only in `apps/web`.

Run: `corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:direct-edit && corepack pnpm@11.28.5 test:layouts`
Expected: `test:design-systems` gives `ℹ fail 0`. The other commands give the fail counts of the table of the report of Task 40.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
