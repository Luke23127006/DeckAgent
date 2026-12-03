# Task 9 Report: Phase 1A exit check and performance verification

Read this file to inspect the performance budget verification, static checks, and full 20-suite non-live test results for Phase 1A.

## Files changed

- Created: `apps/web/tests/editor-performance.test.ts` (`applyLocalEdit` + `undoEdit` + `redoEdit` p95 `<= 16 ms`, 1,000 `hitTestRegion` queries over 50 regions p95 `<= 2 ms`)
- Created: `apps/host/tests/direct-edit-performance.test.mjs` (metadata-only `update-notes` commit p95 `<= 50 ms`, warm CDP `update-title` visual commit p95 `<= 600 ms`)
- Changed: `e2e/local-foundation.test.mjs` (updated 5 pre-existing preference assertions to include `background: 'none'`, approved by user)
- Changed: `apps/host/tests/settings-and-error-handler.test.mjs` (updated `savePreferences` object argument and `background: 'none'` assertions, approved by user)
- Changed: `docs/build/direct-edit/README.md` (marked Phase 1A status `Done`)
- Changed: `docs/build/direct-edit/plan/README.md` (marked Task 9 `Done`)
- Changed: `docs/build/direct-edit/plan/task-09-phase-1a-exit-check-and-performance-verification.md`
- Changed: `docs/build/direct-edit/reports/README.md`
- Created: `docs/build/direct-edit/reports/task-09-phase-1a-exit-check-and-performance-verification.md`

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/editor-performance.test.ts` | `0` | `Test Files 1 passed (1), Tests 2 passed (2)` |
| `node --test apps/host/tests/direct-edit-performance.test.mjs` | `0` | `tests 1, pass 1, fail 0` (`notes-only p95 <= 50 ms`, `warm CDP p95 <= 600 ms`) |
| `corepack pnpm@11.28.5 build` | `0` | `tsc -b` and `scripts/build-workspace.mjs` succeeded across all workspaces |
| `corepack pnpm@11.28.5 lint` | `0` | `Found 0 warnings and 0 errors`, `check-source-language: 255 file(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check` | `0` | `format-layout: 0 finding(s)`, `Checked 341 files. No fixes applied.` |
| `corepack pnpm@11.28.5 check:boundaries` | `0` | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 check:docs` | `0` | `check-docs: 400 file(s) checked, 0 error(s) in 0 file(s)` |
| `corepack pnpm@11.28.5 test:web` | `0` | `Test Files 12 passed (12), Tests 42 passed (42)` |
| `corepack pnpm@11.28.5 test:local-foundation` | `0` | `tests 63, pass 63, fail 0` |
| `corepack pnpm@11.28.5 test:local-web` | `0` | `tests 17, pass 17, fail 0` |
| Remaining 17 non-live suites (`test:model-requests`, `test:source-permissions`, `test:attachments`, `test:research`, `test:images`, `test:outline-workflow`, `test:brief-foundation`, `test:deck-review`, `test:generation-publication`, `test:slide-pipeline`, `test:session-persistence`, `test:tools-browser`, `test:opencode-resources`, `test:browser-smoke`, `test:env-startup`, `test:http-edge`, `test:layouts`) | `0` | Every suite exited `0` with `# fail 0` |

## STOP and retries

- Step 3 (lint and format): `oxlint` flagged `Array#sort()` in both new performance test files, and Biome flagged 2 line wraps. Replaced `.sort()` with `.toSorted()` and updated the 2 wraps. Both checks passed with exit code `0`.
- Step 4 (STOP resolved with user approval): `test:local-foundation` and `test:local-web` initially failed on pre-existing preference assertions missing `background: 'none'` and the updated `savePreferences({ theme })` signature. After user approval, updated those assertions in `e2e/local-foundation.test.mjs` and `apps/host/tests/settings-and-error-handler.test.mjs`. Both suites then passed (`63/63` and `17/17`).

## What the commands do not prove

- Live suites (`test:research-live`, `test:opencode-live`) did not run, as required by Global Constraints.
- Phase 1B local styling overrides (`NodeStyleOverrides`) and Phase 2 freeform drag/resize (`NodeBoxOverride`) are not implemented yet.
