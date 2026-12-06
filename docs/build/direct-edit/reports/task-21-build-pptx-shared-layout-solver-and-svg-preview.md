# Task 21 Report: Build PPTX shared layout solver and SVG preview

Read this file to review the execution results of Task 21 in Revision 4 (Phase 2B) of Direct Editing.

## Files changed

- `packages/presentation/pptx/src/layout-solver.ts`
- `packages/presentation/pptx/src/svg-preview.ts`
- `packages/presentation/pptx/src/index.ts`
- `packages/presentation/pptx/tests/pptx-layout-solver.test.mjs`
- `docs/build/direct-edit/plan/README.md`
- `docs/build/direct-edit/plan/task-21-build-pptx-shared-layout-solver-and-svg-preview.md`
- `docs/build/direct-edit/reports/README.md`
- `docs/build/direct-edit/reports/task-21-build-pptx-shared-layout-solver-and-svg-preview.md`

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-layout-solver.test.mjs` (Step 2 red) | 1 | `SyntaxError: The requested module '../lib/index.js' does not provide an export named 'PX_PER_INCH'` (`tests 1, pass 0, fail 1`) |
| `corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-layout-solver.test.mjs` (Step 4 green) | 0 | All packages and `apps/web` built cleanly; `tests 2, pass 2, fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `Found 0 warnings and 0 errors.`, `check-source-language: 305 file(s) checked, 0 finding(s)`, `check-ui-style: 36 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check` (before formatting) | 1 | `layout-between-declarations` in `packages/presentation/pptx/src/index.ts` and 2 Biome formatting diffs in `layout-solver.ts` and `pptx-layout-solver.test.mjs` |
| `corepack pnpm@11.28.5 format:check` (after formatting) | 0 | `format-layout: 0 finding(s)`, `Checked 375 files in 469ms. No fixes applied.` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `check-docs: 0 error(s)` |

## Stops and retries

- Retry 1 (Step 4 `format:check`): Fixed blank-line spacing in `packages/presentation/pptx/src/index.ts` and ran Biome format on `packages/presentation/pptx/src/layout-solver.ts` and `packages/presentation/pptx/tests/pptx-layout-solver.test.mjs`, then re-ran `build`, `node --test`, `lint`, `format:check`, and `check:boundaries`.

## What the commands do not prove

- `PptxFormatAdapter.build`, `patch`, and `readPreview` are not wired to `solvePptxSlide` and `renderSolvedSlideToSvgDataUrl` yet (owned by Task 22).
- `'strict'` vs `'user-edit'` capacity enforcement in `PptxFormatAdapter.build` is not implemented yet (owned by Task 22).
- `DeckStore` multi-format persistence, Browser image preview rendering, and Host `PptxFormatAdapter` registration are not wired yet (owned by Tasks 23, 24, and 25).
