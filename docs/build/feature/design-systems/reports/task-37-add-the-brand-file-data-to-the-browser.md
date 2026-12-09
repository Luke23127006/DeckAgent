# Task 37 Report: Add the brand file data to the Browser

Read this file to learn the result of Task 37, which added the API calls, the error codes and the hook `useBrandFiles` for the brand files of a setup.

## Files changed

- `apps/web/src/api/design-systems.ts`: `uploadBrandFile`, `removeBrandFile`, `clearBrandFiles`.
- `apps/web/src/api/client.ts`: the codes `BRAND_FILE_COUNT_EXCEEDED`, `BRAND_FILE_NOT_FOUND`, `DESIGN_RULES_EMPTY`.
- `apps/web/src/text.ts`: the three texts in `errorText`.
- `apps/web/src/hooks/use-design-systems.ts`: `BrandFileRow`, `BrandFiles`, `useBrandFiles`.
- `apps/web/tests/brand-files.test.tsx` (new): five tests.
- `apps/web/tests/design-system-setup.test.tsx`, `apps/web/tests/design-system-review.test.tsx`: the proposal fixtures have `fileSources`, `ruleSources` and `from`.
- `plan/task-37-*.md`, `plan/README.md`, `reports/README.md`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `vitest run tests/brand-files.test.tsx` (before the code) | 1 | `useBrandFiles is not a function`, 5 failed |
| `vitest run tests/brand-files.test.tsx` (after the code, first run) | 1 | 4 failed: my fixture `fileId` had a `.` that the decoder refuses (`INVALID_RESPONSE`) |
| `vitest run tests/brand-files.test.tsx` (after the fixture fix) | 0 | `Tests 5 passed (5)` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 test:web` | 0 | `Test Files 27 passed`, `Tests 152 passed (152)` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `0 violation(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `No fixes applied` |

## STOP and retry

- One retry: the first run after the code had 4 failed tests. The cause was the test, not the hook (a `fileId` with a dot). I changed the fixture and the delete URL, not the code.
- The flaky tests of Task 23 and Task 32 did not fail in this run.

## What the commands do not prove

- The MSW handlers do not read the multipart body. No test proves that the Browser sends `expectedRevision` first and `file` second. The e2e test of Task 35 proves the Host side with a real multipart body.
- No test covers two `add` calls that run at the same time, or a hook that unmounts while an upload runs.
- The hook is not used by any screen yet. Task 38 uses it.
