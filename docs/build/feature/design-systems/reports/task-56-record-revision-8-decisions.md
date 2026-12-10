# Task 56 Report: Record the Revision 8 decisions and the baseline

Read this file to learn the result of Task 56, which records the Revision 8 rules in the use cases and the fail counts before Revision 8.

## Files changed

- `docs/UCs/design-systems.md`: FR-099.h changed. FR-096.f and FR-098.d added.
- `docs/UCs/deck.md`: FR-093.h added.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `grep -c -E "^\| (FR-096\.f\|FR-098\.d\|FR-099\.h) " docs/UCs/design-systems.md` | 0 | `3` |
| `grep -c -E "^\| FR-093\.h " docs/UCs/deck.md` | 0 | `1` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check`, `check:boundaries`, `check:docs` | 0 | `No fixes applied.`, `0 violation(s)`, `557 file(s) checked, 0 error(s)` |

## Fail counts before Revision 8

All commands ran with the long `TEMP` and `TMP`, on the build of Revision 7.

| Command | Fail count |
| --- | --- |
| `test:deck-review` | 0 (`ℹ pass 28`) |
| `test:generation-publication` | 0 (`ℹ pass 72`) |
| `test:layouts` | 0 (`ℹ pass 10`) |
| `test:local-foundation` | 0 (`ℹ pass 64`) |
| `test:local-web` | 0 (`ℹ pass 17`) |
| `test:direct-edit` | 0 (`ℹ pass 31`) |
| `test:design-systems` | 7 (`ℹ pass 79`): only the 7 new Revision 8 tests. See below |
| `test:web` | 1 (`Tests  1 failed | 165 passed (166)`): `AppRoutes renders shell routes and shows missing chat notice`, a 5 s timeout under load. It passes alone |
| `test:ui-visual` | 0 (`ℹ pass 16`) |
| `node --test` of the contracts, HTML, PPTX, design and `e2e/http-edge.test.mjs` | 1 (`ℹ pass 113`): only `brand-asset-changes.test.mjs`, a new Revision 8 test |

## STOP and retry

Step 6: the source of Tasks 57 to 61 and the new script entries were written while the baseline ran, without a build. So the script `test:design-systems` already listed the new Revision 8 tests, and they failed on the Revision 7 build. Each test of Revision 7 and earlier passed. This is also the failing run of the new tests.

## What the commands do not prove

The counts are for one run. A flaky test can fail in a later run.
