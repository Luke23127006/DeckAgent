# Task 23 Report: Record the Revision 4 decisions and the baseline

Read this file to learn the result of Task 23, which recorded the name rules of Revision 4 and stopped at the fail counts.

## Files changed

- `docs/UCs/design-systems.md`: the new rows FR-097.f, FR-097.g, FR-135.d and FR-144.c. The paragraph before the exception flows names only OQ-032 as not decided. The row `GAP-02` has the decision `FR-097.g` and the status `Closed`.
- `docs/open-questions.md`: the rows OQ-031 and OQ-033 moved from `## Use cases` to the end of `## Resolved & Dropped`, with the status `Resolved`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `grep -c -E "FR-097\.f\|FR-097\.g\|FR-135\.d\|FR-144\.c" docs/UCs/design-systems.md` | 0 | `5` |
| `grep -c "oq-031\|oq-033" docs/open-questions.md` | 0 | `2` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `493 file(s) checked, 0 error(s)` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 test:web` (run 1, full suite) | 1 | `Tests 1 failed \| 137 passed (138)` |
| `vitest run tests/app-shell-routes.test.tsx` (alone) | 0 | `Tests 3 passed (3)` |
| `corepack pnpm@11.28.5 test:web` (run 2, full suite) | 1 | `Tests 1 failed \| 137 passed (138)` |
| `corepack pnpm@11.28.5 test:web` (run 3, after the user approved to close Edge and Zalo) | 0 | `Tests 138 passed (138)`, duration 18.84 s |

The failure in the two full runs: `AppRoutes renders shell routes and shows missing chat notice` gave `TestTimeoutError: Test timed out in 5000ms` (5100 ms and 5143 ms).

## Fail counts before Revision 4

The machine had 4.2 GB of 15.7 GB memory free during the first run. Each command ran with `TEMP` and `TMP` set to the long path.

| Command | Fail count | Count after Revision 3 |
| --- | --- | --- |
| `test:deck-review` | 8 | 9 |
| `test:generation-publication` | 7 | 8 |
| `test:layouts` | 2 | 2 |
| `test:local-foundation` | 0 | 0 |
| `test:local-web` | 0 | 0 |
| `test:direct-edit` | 0 | 1 |
| `test:design-systems` | 0 | 0 |
| `test:web` | exit 0 (run 3) | exit 0 |

Failed tests of the counts that are different:

- `test:deck-review` (8): `a repaired Brief proceeds to a seven-slide Outline without changing user-selected visuals or sources`, `an essential image requirement remains blocked until the user chooses the same resolution the model stages`, `Brief repair exhaustion closes the request and preserves earlier Brief and Outline history`, `Brief tool repairs schema errors in the same request and keeps an unknown duration as an Interview question`, `failed or stopped models discard staged Brief, source escalation is refused, and unsupported requests stay unresolved`, `full interview creates only an Outline, revisions keep history, and pure questions/clarification cannot mutate it`, `unrepaired or exhausted layout staging ends with its actual error and commits no invalid proposal`, `web images require an explicit image choice and do not enable text research`.
- `test:generation-publication` (7): `a later image request resumes saved progress without restaging Brief or Outline`, `a stale image ID reports the current positions and cannot silently complete a failed search`, `changing image provider resumes only missing positions and keeps the prepared image across reopening`, `one bounded MCP recovery pass resolves missing source-page images and publishes a deck with honest Pexels credits`, `questions do not search, recover or create revisions and Stop preserves the prior image progress`, `Stop during image recovery keeps the staged Brief and Outline uncommitted`, `unresolved sources remain visible after a single repair pass without an endless request`.
- `test:direct-edit` (0): the p95 test of Revision 3 passed in this run.
- `test:web`: runs 1 and 2 had the timeout above. Task 23 changed only documents, so the code under test is the same as at commit `0630e04`. Run 3 passed.

## STOP and retries

- Step 4: STOP. `test:web` gave exit code 1 two times with the same timeout. The test passed when it ran alone. The agent did not change the test or its timeout.
- The user told the agent to close the applications that used much memory. The agent closed Microsoft Edge and Zalo, and kept VS Code open because it runs the agent. Free memory went from 4.2 GB to 6.7 GB. Run 3 of `test:web` passed.

## What the commands do not prove

- The commands do not prove the cause of the timeout. The data agrees with low free memory: the suite took 32 s with 4.2 GB free and 18.84 s with 6.7 GB free. The timeout can occur again when the machine has little free memory.
