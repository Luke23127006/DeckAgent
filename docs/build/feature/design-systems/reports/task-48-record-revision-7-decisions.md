# Task 48 Report: Record the Revision 7 decisions and the baseline

Read this file to learn the result of Task 48, which records the Revision 7 rules in the use case and the fail counts before Revision 7.

## Files changed

- `docs/UCs/design-systems.md`: BR-017.V6 (logo 256 KiB, font 2 MiB) and FR-099.d (empty words with a deck start) changed. BR-017.V8, FR-097.h, FR-099.g and FR-099.h added.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `grep -c -E "^\| (BR-017\.V8\|FR-097\.h\|FR-099\.g\|FR-099\.h) " docs/UCs/design-systems.md` | 0 | `4` |
| `grep -c "262.144 byte" docs/UCs/design-systems.md` | 0 | `1` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `542 file(s) checked, 0 error(s)` |
| `corepack pnpm@11.28.5 build` | 0 | — |

## Fail counts before Revision 7

All commands ran with `TEMP` and `TMP` set to the long path of the temporary folder.

| Command | Fail count |
| --- | --- |
| `test:deck-review` | 0 (`ℹ pass 28`) |
| `test:generation-publication` | 0 (`ℹ pass 72`) |
| `test:layouts` | 0 (`ℹ pass 10`) |
| `test:local-foundation` | 0 (`ℹ pass 64`) |
| `test:local-web` | 0 (`ℹ pass 17`) |
| `test:direct-edit` | 0 (`ℹ pass 31`) |
| `test:design-systems` | 0 (`ℹ pass 61`) |
| `test:web` | 0 (`Tests  162 passed (162)`) |
| `test:ui-visual` | 0 (`ℹ pass 16`) |
| `node --test` of the contracts, HTML, PPTX and `e2e/http-edge.test.mjs` | 0 (`ℹ pass 79`) |

With the long `TEMP`, the 2 failures of `test:direct-edit` of the Task 40 table do not occur. They came from the short 8.3 path of `os.tmpdir()`.

## STOP and retry

none

## What the commands do not prove

The counts are for one run. A flaky test can fail in a later run.
