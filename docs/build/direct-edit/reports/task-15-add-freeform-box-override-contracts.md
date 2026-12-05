# Task 15 Report: Add freeform box override contracts

Read this file to review the execution results of Task 15 in Revision 3 (Phase 2A) of Direct Editing.

## Files changed

- `packages/presentation/document/src/contracts.ts`
- `packages/presentation/document/src/index.ts`
- `packages/presentation/document/src/edit.ts`
- `packages/presentation/document/tests/slide-edit.test.mjs`
- `packages/contracts/src/direct-edit-validation.ts`
- `packages/contracts/src/index.ts`
- `packages/contracts/tests/direct-edit-validation.test.mjs`
- `docs/build/direct-edit/plan/README.md`
- `docs/build/direct-edit/plan/task-15-add-freeform-box-override-contracts.md`
- `docs/build/direct-edit/reports/README.md`
- `docs/build/direct-edit/reports/task-15-add-freeform-box-override-contracts.md`

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` (Step 2) | 1 | `Error: Vite build for @deckagent/local-web exited with code 1` (`ERR_UNKNOWN_FILE_EXTENSION` for `apps/web/vite.config.ts` on Node.js v22.17.1 without `--experimental-strip-types`) |
| `node --test packages/presentation/document/tests/slide-edit.test.mjs packages/contracts/tests/direct-edit-validation.test.mjs` (Step 2 red) | 1 | `tests 10, pass 8, fail 2` (new tests failed as expected before implementation) |
| `$env:NODE_OPTIONS='--experimental-strip-types'; corepack pnpm@11.28.5 build` | 0 | All packages and `apps/web` built cleanly |
| `node --test packages/presentation/document/tests/slide-edit.test.mjs packages/contracts/tests/direct-edit-validation.test.mjs` (Step 4 green) | 0 | `tests 10, pass 10, fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `Found 0 warnings and 0 errors.`, `check-source-language: 301 file(s) checked, 0 finding(s)`, `check-ui-style: 36 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `format-layout: 0 finding(s)`, `Checked 369 files in 425ms. No fixes applied.` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `check-docs: 0 error(s)` |

## Stops and retries

- Retry 1 (Step 2 build): `apps/web` Vite build failed on Node.js v22.17.1 (`ERR_UNKNOWN_FILE_EXTENSION` for `vite.config.ts`); ran build with `NODE_OPTIONS='--experimental-strip-types'` in Step 4.
- Retry 2 (Step 4 `format:check`): Biome reported 2 formatting differences in `packages/contracts/tests/direct-edit-validation.test.mjs` and `packages/presentation/document/src/index.ts`; fixed both and re-ran all Step 4 checks.

## What the commands do not prove

- HTML rendering of `titleBoxOverride`/`boxOverride`, `position:fixed` policy guard in `compileArtifact`, and preservation across theme switches are not wired yet (owned by Task 16).
- Browser editor geometry helpers, command history coalescing, and capability-gated drag/resize/reset overlay UI are not wired yet (owned by Tasks 17 and 18).
- Host persistence of `update-node-box` and `titleBoxOverride` is not verified end-to-end yet (owned by Task 19).
