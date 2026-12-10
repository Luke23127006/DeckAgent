# Task 52 Report: Put the logo on PPTX slides

Read this file to learn the result of Task 52, which puts a PNG or JPEG logo on each PPTX slide and its preview.

## Files changed

- `packages/presentation/pptx/src/logo.ts`: new, `placeLogo` and the PNG and JPEG size reading.
- `packages/presentation/pptx/src/index.ts`: the `readAsset` parameter, the logo image on each slide and in the preview, the `inspectPptx` image count.
- `packages/presentation/pptx/src/svg-preview.ts`: the `logo` parameter of `renderSolvedSlideToSvgDataUrl`.
- `apps/host/src/modules/deck/deck-store.ts`: the PPTX adapter gets `deps.brandAsset`.
- `packages/presentation/pptx/tests/pptx-logo.test.mjs`: new.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test "packages/presentation/pptx/tests/*.test.mjs"` | 0 | `ℹ fail 0` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check`, `check:boundaries`, `check:docs` | 0 | `No fixes applied.`, `0 violation(s)`, `543 file(s) checked, 0 error(s)` |

## STOP and retry

Step 2 (retry 1): `tsc` reported a possibly `undefined` byte in `logo.ts`. The fix reads each byte with `?? 0`.
Step 4 (retry 1): the test of the plan called `resolveDesign({ format: 'pptx', ... })`, and `resolveDesign` refuses a format other than `html` with `DESIGN_FORMAT_UNAVAILABLE`. The PPTX adapter uses the same design snapshot, so the test now calls `resolveDesign({ designSystem: ... })`. The expected values did not change.

## What the commands do not prove

The tests do not open the PPTX file in PowerPoint.
