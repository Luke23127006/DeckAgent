# Task 5 Report: Implement shared revision pipeline in DeckStore

Read this file to inspect the implementation, test results, and verification boundaries of Task 5.

## Files changed

- Created: `packages/presentation/deck/src/deck-editing.ts` (`DeckEditing` implementing `editSlide`, `editDeck`, immutable revision inserts, metadata-only fast paths, idempotency receipts, and optimistic locking)
- Changed: `packages/presentation/deck/src/deck-contracts.ts` (added `EditSlideInput`, `EditDeckInput`, `EditedSlideResult`, `EditedDeckResult`)
- Changed: `packages/presentation/deck/src/generation-contracts.ts` (added `RenderCheckMode`, `RenderCheckResult`, and updated `DeckOptions.renderCheck`)
- Changed: `packages/presentation/deck/src/artifact-readback.ts` (added `editMetadata()` to decode `regions`, `layoutWarnings`, and `capabilities`)
- Changed: `packages/presentation/deck/src/deck-reads.ts` (included `preview`, `regions`, `layoutWarnings`, and `capabilities` in `content()`)
- Changed: `packages/presentation/deck/src/deck-store.ts` (wired `DeckEditing` and exposed `editSlide` and `editDeck`)
- Changed: `packages/presentation/deck/src/errors.ts` (added `DECK_STALE` and `EDIT_INVALID` failure messages)
- Changed: `packages/presentation/deck/src/index.ts` (exported `EditSlideInput`, `EditDeckInput`, `EditedSlideResult`, `EditedDeckResult`, `RenderCheckMode`, `RenderCheckResult`)
- Created: `packages/presentation/deck/tests/deck-editing.test.mjs`
- Changed: `docs/build/direct-edit/plan/task-05-implement-shared-revision-pipeline-in-deck-store.md`
- Changed: `docs/build/direct-edit/plan/README.md`
- Changed: `docs/build/direct-edit/reports/README.md`
- Created: `docs/build/direct-edit/reports/task-05-implement-shared-revision-pipeline-in-deck-store.md`

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `node --test packages/presentation/deck/tests/deck-editing.test.mjs` (Step 2 Red run) | `1` | `AssertionError: typeof store.editSlide === 'undefined'`, expected `'function'` |
| `corepack pnpm@11.28.5 build` (Step 4) | `0` | `tsc -b` and `scripts/build-workspace.mjs` succeeded across all workspaces |
| `node --test packages/presentation/deck/tests/deck-editing.test.mjs packages/presentation/deck/tests/artifact-publication.test.mjs` | `0` | `tests 14, pass 14, fail 0` |
| `corepack pnpm@11.28.5 lint` | `0` | `Found 0 warnings and 0 errors`, `check-source-language: 248 file(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 check:boundaries` | `0` | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 format:check` | `0` | `format-layout: 0 finding(s)`, `Checked 329 files. No fixes applied.` |
| `corepack pnpm@11.28.5 check:docs` | `0` | `check-docs: 396 file(s) checked, 0 error(s) in 0 file(s)` |

## STOP and retries

- Step 4 (first build): `FormatAdapter.patch` can return `string | Promise<string>`, which failed type assignment in `deck-editing.ts` (`TS2345`). Added `await` before `loaded.adapter.patch(...)` and rebuilt with exit code `0`.
- Step 4 (first test run): `editDeck` called `this.host.snapshot(sessionId)` inside an open SQLite transaction, which triggered nested `BEGIN` (`DECK_STORAGE`). Moved `snapshot(sessionId)` after the transaction returned. Also set `template.version = 3` in the test fixture and ran the symlink test outside the Windows sandbox. All 14 tests passed.

## What the commands do not prove

- These tests mock `renderCheck` and do not invoke headless Chromium CDP. Task 4 and Task 6 cover real CDP rendering and Host HTTP integration.
- These tests do not enforce `409 SESSION_BUSY` during active Agent runs or map HTTP status codes. Task 6 covers Host routes and session locking.
