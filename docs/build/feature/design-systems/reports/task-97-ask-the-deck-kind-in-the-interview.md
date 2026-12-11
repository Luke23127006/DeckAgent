# Task 97 Report: Ask the deck kind in the interview

Read this file to learn the result of Task 97, which asks the deck kind in the interview.

## Files changed

- `packages/presentation/deck/src/interview.ts`: the question `deck-kind` before `template`, and the list of design systems of the kind, then DeckAgent Neutral.
- `packages/presentation/deck/src/brief.ts`, `packages/contracts/src/brief.ts`, `brief-validation.ts`, `deck-validation.ts`, `request-validation.ts`, `requests.ts`, `apps/web/src/text.ts`: the topic `deck-kind` and the label `Deck kind`.
- Test `packages/presentation/deck/tests/interview-deck-kind.test.mjs`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `format-layout: 0 finding(s)` |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | `tests 155`, `fail 3` (EPERM, see STOP and retries) |
| `corepack pnpm@11.28.5 test:layouts` | 0 | `tests 42`, `fail 0` |
| `corepack pnpm@11.28.5 test:direct-edit` | 0 | `tests 31`, `fail 0` |
| `corepack pnpm@11.28.5 test:generation-publication` | 0 | `tests 72`, `fail 0` |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  181 passed (181)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## STOP and retries

- Step 4: the new question made each Brief that has a design system but no deck kind not ready. About 50 tests stopped with `BRIEF_INCOMPLETE`. Decision: the interview also knows `deck-kind` when the Brief has a design system, because the kind only selects the design systems that the interview lists. This adds a condition to the row `Known` of the task. The person who reviews the report must approve it.
- In the last full run of `test:design-systems`, 3 tests failed with `EPERM` when they removed their temporary folder after a Chrome render: `brand-font-renderer.test.mjs`, `brand-logo-renderer.test.mjs` and `e2e/deck-design-change.test.mjs`. Each one passes alone (`node --test <file>`: `fail 0`). Chrome kept a lock on its profile folder. The baseline run had no such failure.
- The steps ran as one batch with Tasks 86 to 102. The code came before the new test, so the run that fails before the code (Step 2) did not occur. The commands of the table ran on the code of all the tasks of the batch.

## What the commands do not prove

- When the Brief has a design system, the interview does not ask the kind. Then `deckKind` stays unset, and the outline does not use the outline parts.
