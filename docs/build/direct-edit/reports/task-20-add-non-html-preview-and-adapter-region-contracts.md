# Task 20 Report: Add non-HTML preview and adapter region contracts

Read this file to review the execution results of Task 20 in Revision 4 (Phase 2B) of Direct Editing.

## Files changed

- `packages/presentation/document/src/contracts.ts`
- `packages/presentation/document/src/index.ts`
- `packages/presentation/document/tests/slide-edit.test.mjs`
- `docs/build/direct-edit/plan/README.md`
- `docs/build/direct-edit/plan/task-20-add-non-html-preview-and-adapter-region-contracts.md`
- `docs/build/direct-edit/reports/README.md`
- `docs/build/direct-edit/reports/task-20-add-non-html-preview-and-adapter-region-contracts.md`

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` (Step 2, default PATH Node v22.17.1) | 1 | `Error: Vite build for @deckagent/local-web exited with code 1` (`TypeError [ERR_UNKNOWN_FILE_EXTENSION]: Unknown file extension ".ts" for D:\Software Engineer\DeckAgent\apps\web\vite.config.ts`) |
| `corepack pnpm@11.28.5 build && node --test packages/presentation/document/tests/slide-edit.test.mjs` (Step 2 red, Node v24.22.3) | 1 | `SyntaxError: The requested module '../lib/index.js' does not provide an export named 'decodeSlidePreviewPayload'` (`tests 1, pass 0, fail 1`) |
| `corepack pnpm@11.28.5 build && node --test packages/presentation/document/tests/slide-edit.test.mjs` (Step 4 green, Node v24.22.3) | 0 | All packages and `apps/web` built cleanly; `tests 6, pass 6, fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `Found 0 warnings and 0 errors.`, `check-source-language: 303 file(s) checked, 0 finding(s)`, `check-ui-style: 36 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `format-layout: 0 finding(s)`, `Checked 372 files in 320ms. No fixes applied.` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `check-docs: 0 error(s)` |

## Stops and retries

- Retry 1 (Step 2 build): Default PATH resolved `node` to `v22.17.1`, which failed Vite's `--configLoader native` for `apps/web/vite.config.ts`. Prepended `D:\nvm\.shim` (`Node.js v24.22.3`) to `PATH` and re-ran Step 2 and Step 4 builds cleanly.

## What the commands do not prove

- PPTX shared `1280x720` layout solving, `EditableRegion[]` geometry extraction, and SVG preview rendering are not implemented yet (owned by Task 21).
- `PptxFormatAdapter.build`, `patch`, and `readPreview` behavior for `'strict'` vs `'user-edit'` modes are not implemented yet (owned by Task 22).
- `DeckStore` multi-format persistence without CDP, Browser image preview rendering, and Host `PptxFormatAdapter` registration are not wired yet (owned by Tasks 23, 24, and 25).
