# Task 19 Report: Phase 2A exit check and Host persistence verification

Read this file to review the execution results of Task 19, the Phase 2A exit gate for Revision 3 of Direct Editing.

## Files changed

- `apps/host/tests/direct-edit-http.test.mjs`
- `docs/build/direct-edit/README.md`
- `docs/build/direct-edit/plan/README.md`
- `docs/build/direct-edit/plan/task-19-phase-2a-exit-check-and-host-persistence-verification.md`
- `docs/build/direct-edit/reports/README.md`
- `docs/build/direct-edit/reports/task-19-phase-2a-exit-check-and-host-persistence-verification.md`

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `$env:NODE_OPTIONS='--experimental-strip-types'; corepack pnpm@11.28.5 build` | 0 | All packages and `apps/web` built cleanly |
| `node --test apps/host/tests/direct-edit-http.test.mjs` (sandboxed) | — | Timed out at 60000ms on subtest 2 (sandbox blocked local port/CDP) and was cancelled |
| `node --test apps/host/tests/direct-edit-http.test.mjs` (outside sandbox) | 0 | `tests 2, pass 2, fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `Found 0 warnings and 0 errors.`, `check-source-language: 303 file(s) checked, 0 finding(s)`, `check-ui-style: 36 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `format-layout: 0 finding(s)`, `Checked 372 files in 433ms. No fixes applied.` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `check-docs: 425 file(s) checked, 0 error(s) in 0 file(s)` |
| `corepack pnpm@11.28.5 check:ui-style` | 0 | `check-ui-style: 36 component(s) checked, 0 finding(s)` |
| `$env:NODE_OPTIONS='--experimental-strip-types'; corepack pnpm@11.28.5 test:web` | 0 | `Test Files 20 passed (20)`, `Tests 124 passed (124)` |
| `$env:NODE_OPTIONS='--experimental-strip-types'; corepack pnpm@11.28.5 test:direct-edit` (outside sandbox) | 0 | `tests 23, pass 23, fail 0` |
| `corepack pnpm@11.28.5 test:local-foundation` (sandboxed) | 1 | `tests 64, pass 56, fail 8` (`EPERM` on `symlink` / temp attachment writes in sandbox) |
| `corepack pnpm@11.28.5 test:local-foundation` (outside sandbox) | 0 | `tests 64, pass 64, fail 0` |

## Stops and retries

- Retry 1 (Step 2 `direct-edit-http.test.mjs`): timed out in sandbox due to local port/CDP restrictions; cancelled and re-ran outside sandbox (`2/2` passed).
- Retry 2 (Step 3 `test:local-foundation`): 8 tests failed with `EPERM` on `symlink` / temp storage inside sandbox; re-ran outside sandbox (`64/64` passed).

## What the commands do not prove

- Live suites (`test:research-live`, `test:opencode-live`) were not run per Task 19 constraints.
- Phase 2B (non-HTML adapters such as `PptxFormatAdapter` preview and `EditableRegion[]` extraction) is out of scope for Revision 3.
