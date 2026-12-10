# Task 51: Put the logo on HTML slides

Read this file to add the logo of a design snapshot to each HTML slide that a build makes (Task 51).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `packages/presentation/html/src/policy.ts` (the functions `compileArtifact` and `materializeArtifact`)
- `packages/presentation/html/src/index.ts` (the class `HtmlFormatAdapter`: the constructor, the method `fonts` and the method `build`)
- `packages/presentation/html/tests/html-fonts.test.mjs`
- `apps/host/tests/brand-font-renderer.test.mjs`

**Files:**
- Change: `packages/presentation/html/src/policy.ts`
- Change: `packages/presentation/html/src/index.ts`
- Create: `packages/presentation/html/tests/html-logo.test.mjs`
- Create: `apps/host/tests/brand-logo-renderer.test.mjs`
- Change: `package.json` (the script `test:design-systems`: add the two new test files at the end)

**Interfaces:**
- Uses: `LogoPlacement` and `BrandAsset.placement?: LogoPlacement` from `@deckagent/design`. `BrandAssetReader` of `packages/presentation/html/src/index.ts`.
- Produces in `policy.ts`: `export interface EmbeddedLogo { readonly mediaType: string; readonly bytes: Uint8Array; readonly placement: LogoPlacement }`, and the last parameter `logo?: EmbeddedLogo` of `compileArtifact`.

Rules:

| Part | Rule |
| --- | --- |
| Which logo | The logo asset of `design.brandAssets` that has `placement`. A logo without `placement` gives no logo |
| Bytes | `HtmlFormatAdapter` reads the bytes with its `BrandAssetReader`. No reader, or no bytes, gives `FormatError('ARTIFACT_ASSET_INVALID')` |
| Where | `compileArtifact` adds the logo rule at the end of the text of the theme `<style>`, after the validation of the source. It adds no element. `materializeArtifact` does not change |
| No logo | `compileArtifact` gives the same text as before this task |

The logo rule. `H` is 24 for `small`, 32 for `medium` and 40 for `large`. `V` is `top` for `top-left` and `top-right`, else `bottom`. `S` is `left` for `top-left` and `bottom-left`, else `right`. `B` is the base64 of the bytes:

```css
body::after{content:"";position:absolute;V:calc((var(--space-unit)*4 - min(Hpx, var(--space-unit)*4 - 8px))/2);S:calc(var(--space-unit)*4);width:calc(min(Hpx, var(--space-unit)*4 - 8px)*4);height:min(Hpx, var(--space-unit)*4 - 8px);background:url(data:<media type>;base64,B) S center/contain no-repeat;pointer-events:none}
```

**STOP when:** Task protocol, and also: `corepack pnpm@11.28.5 test:layouts` gives a fail count that is more than the count of the table `Fail counts before Revision 7` of the report of Task 48.

**Forbidden:** Do not change `materializeArtifact` or the controlled template.

- [x] **Step 1: Write the failing tests**

Create `packages/presentation/html/tests/html-logo.test.mjs`:

```js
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
  design: resolveDesign({ designSystem: { id: sid, version: 1 }, template: { id: 'html-basic', version: 3 } }, catalog),
  layoutId: 'title-body',
  document,
  assets: [],
})
const bytes = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2])
const html = new HtmlFormatAdapter(undefined, asset => (asset === id ? { mediaType: 'image/png', bytes } : undefined))
const build = async sid => new TextDecoder().decode((await html.build(html.context(context(sid)).starter, context(sid))).bytes)

test('A slide without a logo placement has the same text as a slide without a logo', async () => {
  const none = await build('ds-none')
  assert.equal(await build('ds-unplaced'), none)
  assert.equal(none.includes('body::after'), false)
})

test('A slide shows the logo in the margin at its corner and size', async () => {
  const data = `url(data:image/png;base64,${Buffer.from(bytes).toString('base64')})`
  const top = await build('ds-top')
  assert.ok(top.includes('top:calc((var(--space-unit)*4 - min(32px, var(--space-unit)*4 - 8px))/2)'))
  assert.ok(top.includes('right:calc(var(--space-unit)*4)'))
  assert.ok(top.includes(`background:${data} right center/contain no-repeat`))
  const bottom = await build('ds-bottom')
  assert.ok(bottom.includes('bottom:calc((var(--space-unit)*4 - min(40px, var(--space-unit)*4 - 8px))/2)'))
  assert.ok(bottom.includes('left:calc(var(--space-unit)*4)'))
  assert.equal(html.read(new TextEncoder().encode(top), []).includes('body::after'), true)
})

test('A slide with a placed logo that has no bytes is refused', async () => {
  for (const adapter of [new HtmlFormatAdapter(), new HtmlFormatAdapter(undefined, () => undefined)])
    await assert.rejects(
      async () => adapter.build(adapter.context(context('ds-top')).starter, context('ds-top')),
      error => error.code === 'ARTIFACT_ASSET_INVALID',
    )
})
```

Create `apps/host/tests/brand-logo-renderer.test.mjs`:

```js
/**
 * Tests: a slide with a logo reads back and renders, and the logo does not move the content.
 * Environment: real local headless Chromium via CDP on a 1280x720 viewport with the network blocked.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/brand-logo-renderer.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V8, FR-099.g).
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
    design: resolveDesign({ designSystem: { id: sid, version: 1 }, template: { id: 'html-basic', version: 3 } }, catalog),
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
    assert.deepEqual(title(withLogo), title(without))
  } finally {
    await renderer.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-logo.test.mjs`
Expected: FAIL. The output contains `body::after` or `ARTIFACT_ASSET_INVALID`.

- [x] **Step 3: Implement the logo of `compileArtifact` and of `HtmlFormatAdapter.build`**

Use the rules tables.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-logo.test.mjs apps/host/tests/brand-logo-renderer.test.mjs`
Expected: PASS. The output contains `ℹ fail 0`. On this machine, run it with `TEMP` and `TMP` set to the long path of the temporary folder when the renderer gives `ARTIFACT_RENDERER_UNAVAILABLE`.

Run: `node --test "packages/presentation/html/tests/*.test.mjs"` and `corepack pnpm@11.28.5 test:layouts`
Expected: the fail counts of the table `Fail counts before Revision 7` of the report of Task 48, or less.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
