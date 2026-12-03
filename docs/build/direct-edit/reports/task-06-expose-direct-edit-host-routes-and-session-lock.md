# Task 6 Report: Expose direct edit Host routes and session lock

Read this file to inspect the implementation, test results, and verification boundaries of Task 6.

## Files changed

- Changed: `apps/host/src/modules/deck/deck-store.ts` (forwarded `mode` to `deps.renderer.render` and returned `RenderCheckResult`)
- Changed: `apps/host/src/modules/deck/deck.service.ts` (added `editSlide`, `editDeck`, active run `SESSION_BUSY` lock check, and Zod request decoding)
- Changed: `apps/host/src/modules/deck/deck.routes.ts` (registered `PATCH /api/sessions/:sessionId/deck/slides/:slideId` and `PATCH /api/sessions/:sessionId/deck` with client-disconnect `AbortController`)
- Changed: `apps/host/src/modules/deck/deck.errors.ts` (mapped `EDIT_INVALID` to `400`, `DECK_SLIDE_NOT_FOUND` to `404`, and `DECK_STALE`, `DECK_CONFLICT`, `DECK_PUBLICATION_CONFLICT`, `DECK_NOT_CONFIRMED` to `409`)
- Changed: `apps/host/src/modules/deck/rendering/cdp-browser.ts` (removed startup `abort` listener before returning the shared Chromium process in `launchManagedBrowser`, approved by user)
- Created: `apps/host/tests/direct-edit-http.test.mjs`
- Changed: `docs/build/direct-edit/plan/task-06-expose-direct-edit-host-routes-and-session-lock.md`
- Changed: `docs/build/direct-edit/plan/README.md`
- Changed: `docs/build/direct-edit/reports/README.md`
- Created: `docs/build/direct-edit/reports/task-06-expose-direct-edit-host-routes-and-session-lock.md`

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `node --test apps/host/tests/direct-edit-http.test.mjs` (Step 2 Red run) | `1` | `AssertionError: 404 !== 400` because `PATCH` route did not exist |
| `corepack pnpm@11.28.5 build` | `0` | `tsc -b` and `scripts/build-workspace.mjs` succeeded across all workspaces |
| `node --test apps/host/tests/direct-edit-http.test.mjs apps/host/tests/direct-edit-renderer.test.mjs apps/host/tests/deck-errors.test.mjs e2e/artifact-rendering.test.mjs` | `0` | `tests 8, pass 8, fail 0` |
| `corepack pnpm@11.28.5 lint` | `0` | `Found 0 warnings and 0 errors`, `check-source-language: 248 file(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 check:boundaries` | `0` | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 format:check` | `0` | `format-layout: 0 finding(s)`, `Checked 330 files. No fixes applied.` |
| `corepack pnpm@11.28.5 check:docs` | `0` | `check-docs: 397 file(s) checked, 0 error(s) in 0 file(s)` |

## STOP and retries

- Step 4 (test setup): `startLocalWeb` without `startApp` had no saved model selection, so `POST /deck/confirm` returned `409`. Switched the full integration test to `startApp`.
- Step 4 (pre-existing CDP listener bug fixed): `launchManagedBrowser` in `apps/host/src/modules/deck/rendering/cdp-browser.ts` kept its startup `abort` listener after launch succeeded. When the Agent run ended, that listener killed the shared Chromium process. After user approval, added `signal.removeEventListener('abort', abort)` before returning from `launchManagedBrowser` and removed the test settle wait. All 8 tests passed.

## What the commands do not prove

- These tests do not exercise Browser local draft state, command coalescing, or Overlay UI rendering. Tasks 7 and 8 cover the Browser editor and UI.
