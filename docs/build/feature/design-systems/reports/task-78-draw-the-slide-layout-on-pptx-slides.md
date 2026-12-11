# Task 78 Report: Draw the slide layout on PPTX slides

Read this file to learn the result of Task 78, which draws the slide layout on PPTX slides and their preview.

## Files changed

- `packages/presentation/pptx/src/index.ts`: `build` and `readPreview` use `designForLayout`.
- `packages/presentation/pptx/src/layout-solver.ts`: `titleAlign` from `design.slideLayout.titleAlign`, else the alignment of now.
- `packages/presentation/pptx/tests/pptx-slide-layout.test.mjs` (new), `package.json` (`test:design-systems`).

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test packages/presentation/pptx/tests/pptx-slide-layout.test.mjs` (Step 2, the build of Task 72) | 1 | `DesignError: DESIGN_CATALOG_INVALID` |
| `corepack pnpm@11.28.5 build` | 0 | |
| `node --test "packages/presentation/pptx/tests/*.test.mjs"` | 0 | `tests 11`, `fail 0` |
| `corepack pnpm@11.28.5 test:layouts` | 0 | `tests 10`, `fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `tests 123`, `fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied.` |

## STOP and retries

- none

## What the commands do not prove

- The PPTX margin stays 64 px (Not in scope of Revision 10).
