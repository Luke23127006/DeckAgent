# Task 85 Report: Record the Revision 11 decisions

Read this file to learn the result of Task 85, which records the decisions of Revision 11 in the use cases and measures the baseline.

## Files changed

- `docs/UCs/design-systems.md`: BR-017.V1, BR-017.V9 and BR-017.V10 changed. BR-017.V11, BR-017.V12, FR-096.i, FR-096.j, FR-099.m, FR-099.n and FR-144.e added.
- `docs/UCs/deck.md`: BR-018.V3, FR-008.d and FR-021.m added.

## Baseline

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 | fail count 0 |
| `corepack pnpm@11.28.5 lint` | 0 | fail count 0 |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `tests 123`, `fail 0` |
| `corepack pnpm@11.28.5 test:layouts` | 0 | `tests 10`, `fail 0` |
| `corepack pnpm@11.28.5 test:direct-edit` | 0 | `tests 31`, `fail 0` |
| `corepack pnpm@11.28.5 test:generation-publication` | 0 | `tests 72`, `fail 0` |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  174 passed (174)` |
| `corepack pnpm@11.28.5 test:ui-visual` | 0 | `tests 16`, `fail 0` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## One built-in

The command of Step 4 gave lines in these files. Each other line names `deckagent-neutral` as the default, as a fallback or as `designSystems[0]`, so its action is `Keep`.

| File | Line | Expects | Action |
| --- | --- | --- | --- |
| `apps/host/tests/design-systems.test.mjs` | 153, 166, 173, 191, 214 | The list and the catalog have only DeckAgent Neutral before the custom ones | Compare with the list of the built-in design systems of Revision 11 |
| `apps/host/tests/outline-slide-kinds.test.mjs` | 45, 46 | `catalog.designSystems` has only DeckAgent Neutral before the custom ones | Compare with the list of the built-in design systems of Revision 11 |
| `e2e/design-systems-http.test.mjs` | 56, 75 | The HTTP list has only DeckAgent Neutral before the custom one | Compare with the list of the built-in design systems of Revision 11 |
| `packages/presentation/design/tests/design-catalog.test.mjs` | 92 | `designSystems[0]` is DeckAgent Neutral | Keep |
| `packages/presentation/design/tests/design-catalog.test.mjs` | 192, 196, 204 | The built-in catalog has only DeckAgent Neutral | Compare with the list of the built-in design systems of Revision 11 |
| The other files of the command | each | DeckAgent Neutral as the default or a fallback | Keep |

## Open items

- `e2e/design-systems-brief.test.mjs` compares the interview suggestions with `['DeckAgent Neutral', 'Garden']`. The command of Step 4 does not find it. Task 96 changed it.
- The first version of this report gave `Keep` for lines 192, 196 and 204 of `design-catalog.test.mjs`. `test:brief-foundation` found the error after the batch. The follow-up commit changed these tests.
- The baseline ran before the code of Revision 11. The fail count of each command is 0, so each later task expects a fail count of 0.

## STOP and retries

none

## What the commands do not prove

- The baseline does not prove that a test covers each new rule of the use cases. Tasks 86 to 102 add those tests.
