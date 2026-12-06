# Task 22 Report: Wire PptxFormatAdapter build, patch, and readPreview

Read this file to review the execution results of Task 22 in Revision 4 (Phase 2B) of Direct Editing.

## Files changed

- `packages/presentation/pptx/src/index.ts`
- `packages/presentation/pptx/tests/pptx-adapter.test.mjs`
- `docs/build/direct-edit/plan/README.md`
- `docs/build/direct-edit/plan/task-22-wire-pptx-adapter-build-patch-and-read-preview.md`
- `docs/build/direct-edit/reports/README.md`
- `docs/build/direct-edit/reports/task-22-wire-pptx-adapter-build-patch-and-read-preview.md`

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-adapter.test.mjs` (Step 2 red) | 1 | `AssertionError` (`previewPayload?.kind` was `undefined`) and `FormatError: FORMAT_CAPACITY_EXCEEDED` in `user-edit` mode (`tests 2, pass 0, fail 2`) |
| `corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-adapter.test.mjs packages/presentation/pptx/tests/pptx-layout-solver.test.mjs packages/presentation/html/tests/html-patch.test.mjs e2e/portable-generation.test.mjs` (Step 4 green) | 0 | All packages and `apps/web` built cleanly; `tests 15, pass 15, fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `Found 0 warnings and 0 errors.`, `check-source-language: 305 file(s) checked, 0 finding(s)`, `check-ui-style: 36 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check` (before blank line fix) | 1 | `layout-between-declarations` in `packages/presentation/pptx/src/index.ts` |
| `corepack pnpm@11.28.5 format:check` (after blank line fix) | 0 | `format-layout: 0 finding(s)`, `Checked 376 files in 428ms. No fixes applied.` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `check-docs: 0 error(s)` |

## Stops and retries

- Retry 1 (Step 4 `format:check`): Added the required blank line after the re-export block in `packages/presentation/pptx/src/index.ts` and re-ran `build`, all 4 test suites, `lint`, `format:check`, and `check:boundaries`.

## What the commands do not prove

- `DeckStore` multi-format persistence without Chromium CDP, `readPreview` on readback, and `notesSlide1.xml` rebuild on `update-notes` are not wired yet (owned by Task 23).
- Browser image preview rendering in stage/filmstrip and Host `PptxFormatAdapter` registration are not wired yet (owned by Tasks 24 and 25).
