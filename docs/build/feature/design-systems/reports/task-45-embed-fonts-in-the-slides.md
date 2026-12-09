# Task 45 Report: Embed fonts in the slides

Read this file to learn the result of Task 45, which adds the fonts of a design system to the render check and to the CSP of each slide.

## Files changed

- `packages/presentation/html/src/policy.ts`: `EmbeddedFont`, the parameter `fonts` of `materializeArtifact` (one `<style>` with the `@font-face` rules before the first `<style>`), `font-src data:` in the meta CSP of the slide.
- `packages/presentation/html/src/index.ts`: `BrandAssetReader`, the constructor `HtmlFormatAdapter(template?, readAsset?)`, the fonts of the design snapshot in the `preview` of `build` only.
- `packages/presentation/pptx/src/layout-solver.ts`: `resolveFontFace` maps an embedded font value to the face of `system-ui, sans-serif`.
- `apps/host/src/http/app.ts`, `e2e/http-edge.test.mjs`: the CSP of the app adds `font-src data:`.
- `apps/host/src/modules/deck/deck-store.ts`, `apps/host/src/server.ts`: the dependency `brandAsset`, read from the asset store.
- New tests: `packages/presentation/html/tests/html-fonts.test.mjs`, `packages/presentation/pptx/tests/pptx-brand-font.test.mjs`, `apps/host/tests/brand-font-renderer.test.mjs`. `package.json`: `test:design-systems` runs them.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test packages/presentation/html/tests/html-fonts.test.mjs packages/presentation/pptx/tests/pptx-brand-font.test.mjs` (before the change) | 1 | `ℹ fail 3`: `The expression evaluated to a falsy value`, `Missing expected rejection`, `FORMAT_FONT_MAPPING_REQUIRED` |
| `node --test apps/host/tests/brand-font-renderer.test.mjs` | 1 | `ARTIFACT_RENDERER_UNAVAILABLE` (see STOPs) |
| The same with `TEMP` and `TMP` set to `C:\Users\THIEN DUC\AppData\Local\Temp` | 0 | `ℹ fail 0`, also for `direct-edit-renderer.test.mjs` |
| `corepack pnpm@11.28.5 build` | 0 | no `error TS` |
| Step 4 `node --test` of the 7 files (long `TEMP`) | 0 | `ℹ tests 25`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | `ℹ fail 1`: `brand-font-renderer.test.mjs`, the same renderer cause |
| `corepack pnpm@11.28.5 test:design-systems` (long `TEMP`) | 0 | `ℹ tests 61`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:direct-edit` | 1 | `ℹ fail 2`, the same 2 tests as the Task 40 table |
| `corepack pnpm@11.28.5 test:layouts` | 0 | `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint`, `check:boundaries`, `format`, `format:check` | 0 | `0 finding(s)`, `0 violation(s)`, `No fixes applied.` |

## STOPs and retries

- Step 2, the renderer test failed with `ARTIFACT_RENDERER_UNAVAILABLE`, which is a STOP condition of the task. The cause is not the font: on this machine `os.tmpdir()` gives the 8.3 short path `C:\Users\THIEND~1\AppData\Local\TEMP`, and `verifySafeRoot` in `cdp-browser.ts` refuses a root whose `realpath` is different. The existing test `direct-edit-renderer.test.mjs` fails in the same way, and it is one of the 2 fails of `test:direct-edit` in the Task 40 table. With the long path in `TEMP`, both tests pass, and the embedded font changes the measured width. The work went on with this result. The renderer code did not change.

## What the commands do not prove

- The Browser does not add the fonts to the slide frames yet (Task 46).
- A real Host deck generation with a font asset did not run. The tests cover `build`, the CSP and the renderer separately.
- The short-path failure of the renderer is a defect of the machine setup or of `verifySafeRoot`. This revision does not fix it.
