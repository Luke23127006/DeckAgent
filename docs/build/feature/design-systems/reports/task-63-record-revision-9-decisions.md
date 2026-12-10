# Task 63 Report: Record the Revision 9 decisions and the baseline

Read this file to learn the result of Task 63, which records the Revision 9 rules in UC-010 and the fail counts before Revision 9.

## Files changed

- `docs/UCs/design-systems.md`: BR-017 changed. BR-017.V9, FR-096.g, FR-099.i and FR-099.j added.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `grep -c -E "^\| (BR-017\.V9\|FR-096\.g\|FR-099\.i\|FR-099\.j) " docs/UCs/design-systems.md` | 0 | `4` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |
| `corepack pnpm@11.28.5 build` | 0 | |

## Fail counts before Revision 9

| Command | Fail count | Failed tests |
| --- | --- | --- |
| `test:deck-review` | 0 | |
| `test:generation-publication` | 0 | |
| `test:layouts` | 0 | |
| `test:local-foundation` | 0 | |
| `test:local-web` | 0 | |
| `test:direct-edit` | 0 | |
| `test:design-systems` | 0 | |
| `test:web` | 0 (`Tests  167 passed (167)`) | See the retries |
| `test:ui-visual` | 0 | |
| `node --test` of the contracts, html, pptx and design tests and `e2e/http-edge.test.mjs` | 0 | |

## STOP and retries

- Step 6, `test:web`, first run: `Tests  27 failed | 140 passed (167)`. 19 failures were `TestTimeoutError: Test timed out in 5000ms`. The others were waits that ended early, for example `aria-pressed` was `false` in `theme-control.test.tsx`. No file of `apps/web/` or `packages/contracts/` changed after the Revision 8 commit `4d60660`, where the command had 0 failures.
- Runs 2, 3 and 4: Vitest gave `Failed to start forks worker` and `Timeout waiting for worker to respond` for each file (`Errors  30 errors`, no test ran). The cause is the load of the computer.
- `theme-control.test.tsx` alone passed two times (`Tests  5 passed (5)`).
- Run 5 of the full command: exit code 0, `Tests  167 passed (167)`. The table uses this run.
- No EPERM failure occurred.

## What the commands do not prove

- `test:web` is not stable when the computer is busy. A later task that sees timeouts or worker start errors in `test:web` must run the command again before it records a failure.
- The rows of UC-010 are text. No command checks that the code obeys them.
