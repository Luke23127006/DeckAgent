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

- DeckAgent Neutral and a custom design system without a kind give no deck kind. Then `deckKind` stays unset, and the outline does not use the outline parts.

## Follow-up

The batch ran only the commands of the plan. A later run of the other test scripts found these failures. A follow-up commit corrected them:

| Command | Failure | Correction |
| --- | --- | --- |
| `corepack pnpm@11.28.5 check:boundaries` | `apps/host/tests/template-v4-default.test.mjs` imported `lib/types/deck-editing.js` of `@deckagent/deck` | `packages/presentation/deck/src/index.ts` exports `starterNodesForLayout`, and the test imports `@deckagent/deck` |
| `corepack pnpm@11.28.5 test:brief-foundation` | `deck-brief.test.mjs` and `design-catalog.test.mjs` expected one built-in design system, 7 layouts and the template v3 as the default | The tests expect the built-in list of Revision 11, 14 layouts and v4 |
| `corepack pnpm@11.28.5 test:deck-review` | `interview-policy.test.mjs` expected 10 questions for an empty Brief | 11 questions, with `deck-kind` |
| `corepack pnpm@11.28.5 test:tools-browser` | The view fixture of `packages/contracts/tests/validation.test.mjs` had a theme of 15 roles | The fixture has `color.accent2` and `color.accent3` |

After the commit: `check:boundaries`, `test:brief-foundation` (`tests 28`, `fail 0`), `test:deck-review` (`tests 35`, `fail 0`), `test:tools-browser` (`tests 47`, `fail 0`), `lint`, `format:check` and `test:layouts` exit with code 0. `test:outline-workflow`, `test:local-foundation`, `test:local-web`, `test:model-requests`, `test:source-permissions`, `test:attachments`, `test:research`, `test:images`, `test:slide-pipeline`, `test:session-persistence`, `test:http-edge`, `test:env-startup` and `test:browser-smoke` have `fail 0`. The scripts `test:research-live` and `test:opencode-live` did not run, because they use a real model. The 3 `EPERM` failures of `test:design-systems` stay: each of the 3 tests passes alone and with the other two, but not in the full parallel run.

## Decision of the user

The user selected option (b) for the condition of the row `Known`. The interview does not ask the deck kind when the Brief has a design system. `validateBriefDraft` gives the Brief the `deckKind` of that design system when the Brief has no `deckKind` and no answer of the topic `deck-kind`. A design system without a deck kind gives none. FR-021.m of `docs/UCs/deck.md` records the rule. The test `The Host takes the deck kind from the selected design system` of `packages/presentation/deck/tests/interview-deck-kind.test.mjs` covers it.

After the change: `test:brief-foundation` (`tests 28`, `fail 0`), `test:deck-review` (`tests 35`, `fail 0`), `test:outline-workflow`, `test:layouts`, `test:generation-publication`, `test:direct-edit`, `lint`, `format:check` and `check:docs` exit with code 0. `test:design-systems` has `tests 156` and `fail 1`: the `EPERM` failure of `e2e/deck-design-change.test.mjs`, which passes alone.
