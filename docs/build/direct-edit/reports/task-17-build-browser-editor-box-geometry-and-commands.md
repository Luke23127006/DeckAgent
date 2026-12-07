# Task 17 Report: Build Browser editor box geometry and commands

Read this file to review the execution results of Task 17 in Revision 3 (Phase 2A) of Direct Editing.

## Files changed

- `apps/web/src/editor/box-geometry.ts`
- `apps/web/src/editor/editor-commands.ts`
- `apps/web/src/editor/commit-queue.ts`
- `apps/web/src/editor/index.ts`
- `apps/web/tests/editor-core.test.ts`
- `docs/build/direct-edit/plan/README.md`
- `docs/build/direct-edit/plan/task-17-build-browser-editor-box-geometry-and-commands.md`
- `docs/build/direct-edit/reports/README.md`
- `docs/build/direct-edit/reports/task-17-build-browser-editor-box-geometry-and-commands.md`

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `$env:NODE_OPTIONS='--experimental-strip-types'; corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/editor-core.test.ts` (Step 2 red) | 1 | `Tests 1 failed | 4 passed (5)` (`TypeError: clampBoxOverride is not a function` before implementation) |
| `$env:NODE_OPTIONS='--experimental-strip-types'; corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/editor-core.test.ts tests/editor-performance.test.ts` (Step 4 green) | 0 | `Test Files 2 passed (2)`, `Tests 7 passed (7)` |
| `corepack pnpm@11.28.5 lint` | 0 | `Found 0 warnings and 0 errors.`, `check-source-language: 303 file(s) checked, 0 finding(s)`, `check-ui-style: 36 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `format-layout: 0 finding(s)`, `Checked 371 files in 261ms. No fixes applied.` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `check-docs: 0 error(s)` |

## Stops and retries

- Retry 1 (Step 4 `format:check`): Biome reported 1 formatting difference in `apps/web/src/editor/editor-commands.ts`; fixed it and re-ran Vitest, lint, format:check, and check:boundaries.

## What the commands do not prove

- Capability-gated pointer drag, resize grips, and Reset position controls in `SlideOverlay` are not wired yet (owned by Task 18).
- Host persistence of `update-node-box` and full Phase 2A exit gate are not run yet (owned by Task 19).
