# Task 25 Report: Register PptxFormatAdapter in Host and run Phase 2B exit gate

Read this file to review the execution results of Task 25 and the Phase 2B exit gate in Revision 4 of Direct Editing.

## Files changed

- `apps/host/package.json`
- `apps/host/tsconfig.json`
- `apps/host/src/modules/deck/deck-store.ts`
- `apps/host/tests/direct-edit-http.test.mjs`
- `package.json`
- `pnpm-lock.yaml` (workspace link `@deckagent/pptx-format` only)
- `docs/build/direct-edit/README.md`
- `docs/build/direct-edit/plan/README.md`
- `docs/build/direct-edit/plan/task-25-register-pptx-adapter-in-host-and-phase-2b-exit-gate.md`
- `docs/build/direct-edit/reports/README.md`
- `docs/build/direct-edit/reports/task-25-register-pptx-adapter-in-host-and-phase-2b-exit-gate.md`

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build && node --test apps/host/tests/direct-edit-http.test.mjs` (Step 2 red) | 1 | `AssertionError: 404 !== 200` (`FORMAT_UNAVAILABLE` before `PptxFormatAdapter` registration) |
| `corepack pnpm@11.28.5 install --offline` | 1 | `ERR_PNPM_NO_OFFLINE_META` for `opencode-windows-x64@1.19.5` in local pnpm cache |
| `corepack pnpm@11.28.5 install --prefer-offline` | 0 | Linked `@deckagent/pptx-format` workspace package; `git diff pnpm-lock.yaml` confirmed no external packages added |
| `corepack pnpm@11.28.5 build` | 0 | All packages and `apps/web` built cleanly |
| `corepack pnpm@11.28.5 lint` | 0 | `Found 0 warnings and 0 errors.`, `check-source-language: 305 file(s) checked, 0 finding(s)`, `check-ui-style: 36 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `format-layout: 0 finding(s)`, `Checked 378 files in 222ms. No fixes applied.` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `check-docs: 438 file(s) checked, 0 error(s)` |
| `corepack pnpm@11.28.5 check:ui-style` | 0 | `check-ui-style: 36 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 test:web` | 0 | `Test Files 21 passed (21), Tests 127 passed (127)` |
| `corepack pnpm@11.28.5 test:direct-edit` | 0 | `tests 30, pass 30, fail 0` |
| `corepack pnpm@11.28.5 test:brief-foundation` | 0 | `tests 16, pass 16, fail 0` |
| `corepack pnpm@11.28.5 test:deck-review` | 0 | `tests 28, pass 28, fail 0` |
| `corepack pnpm@11.28.5 test:generation-publication` | 0 | `tests 72, pass 72, fail 0` |
| `corepack pnpm@11.28.5 test:local-foundation` | 0 | `tests 64, pass 64, fail 0` |

## Stops and retries

- Retry 1 (Step 3 `install --offline`): `pnpm install --offline` failed on missing offline metadata for optional `opencode-windows-x64@1.19.5`; ran `corepack pnpm@11.28.5 install --prefer-offline` and verified via `git diff pnpm-lock.yaml` that only the `@deckagent/pptx-format` workspace link was added.
- Retry 2 (Step 4 `direct-edit-http.test.mjs`): Fixed two test setup issues in the new test (`join(dir, 'db', 'decks.sqlite')` matching Host `storage-root.ts`, and writing the seeded `.pptx` file after `seedStore.close()` so `DeckStore`'s startup `recover()` does not delete it before `artifact_revisions` is inserted). Re-ran `direct-edit-http.test.mjs` (`3/3` pass) and full `test:direct-edit` (`30/30` pass).

## What the commands do not prove

- Live provider suites (`test:research-live`, `test:opencode-live`) were not run per Global Constraints.
- `test:ui-visual` and `test:browser-smoke` were not part of Task 25's exit command list.
- Design Catalog and Interview remain HTML-only (`BR-018`) and native PPTX deck export (`UC-004`) remains out of Phase 2B scope.
