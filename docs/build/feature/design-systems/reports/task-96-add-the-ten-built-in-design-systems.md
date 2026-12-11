# Task 96 Report: Add the ten built-in design systems

Read this file to learn the result of Task 96, which adds the ten built-in design systems of the deck kinds.

## Files changed

- Create `packages/presentation/design/src/built-in-design-systems.ts`: `kindDesignSystems` from the data of the task. The font and size roles are the values of DeckAgent Neutral in the constant `sharedRoles`, because an import of `system` from `index.ts` makes an import cycle.
- `packages/presentation/design/src/index.ts`: `builtInDesignCatalog` is DeckAgent Neutral, then `kindDesignSystems`.
- The tests of the table `One built-in`: `apps/host/tests/design-systems.test.mjs`, `outline-slide-kinds.test.mjs`, `e2e/design-systems-http.test.mjs`, and also `e2e/design-systems-brief.test.mjs`. `packages/presentation/design/tests/slide-frame-data.test.mjs` and `slide-layout-data.test.mjs` find a design system by its id, not by its index.
- Test `packages/presentation/design/tests/built-in-design-systems.test.mjs`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `format-layout: 0 finding(s)` |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | `tests 155`, `fail 3` (EPERM, see STOP and retries) |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  181 passed (181)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## STOP and retries

- In the last full run of `test:design-systems`, 3 tests failed with `EPERM` when they removed their temporary folder after a Chrome render: `brand-font-renderer.test.mjs`, `brand-logo-renderer.test.mjs` and `e2e/deck-design-change.test.mjs`. Each one passes alone (`node --test <file>`: `fail 0`). Chrome kept a lock on its profile folder. The baseline run had no such failure.
- The steps ran as one batch with Tasks 86 to 102. The code came before the new test, so the run that fails before the code (Step 2) did not occur. The commands of the table ran on the code of all the tasks of the batch.

## What the commands do not prove

- The commands do not show the ten design systems on a real deck.
- The fonts stay `system-ui, sans-serif` until Task 103 and a later revision.

## Follow-up

The batch ran only the commands of the plan. A later run of the other test scripts found these failures. A follow-up commit corrected them:

| Command | Failure | Correction |
| --- | --- | --- |
| `corepack pnpm@11.28.5 check:boundaries` | `apps/host/tests/template-v4-default.test.mjs` imported `lib/types/deck-editing.js` of `@deckagent/deck` | `packages/presentation/deck/src/index.ts` exports `starterNodesForLayout`, and the test imports `@deckagent/deck` |
| `corepack pnpm@11.28.5 test:brief-foundation` | `deck-brief.test.mjs` and `design-catalog.test.mjs` expected one built-in design system, 7 layouts and the template v3 as the default | The tests expect the built-in list of Revision 11, 14 layouts and v4 |
| `corepack pnpm@11.28.5 test:deck-review` | `interview-policy.test.mjs` expected 10 questions for an empty Brief | 11 questions, with `deck-kind` |
| `corepack pnpm@11.28.5 test:tools-browser` | The view fixture of `packages/contracts/tests/validation.test.mjs` had a theme of 15 roles | The fixture has `color.accent2` and `color.accent3` |

After the commit: `check:boundaries`, `test:brief-foundation` (`tests 28`, `fail 0`), `test:deck-review` (`tests 35`, `fail 0`), `test:tools-browser` (`tests 47`, `fail 0`), `lint`, `format:check` and `test:layouts` exit with code 0. `test:outline-workflow`, `test:local-foundation`, `test:local-web`, `test:model-requests`, `test:source-permissions`, `test:attachments`, `test:research`, `test:images`, `test:slide-pipeline`, `test:session-persistence`, `test:http-edge`, `test:env-startup` and `test:browser-smoke` have `fail 0`. The scripts `test:research-live` and `test:opencode-live` did not run, because they use a real model. The 3 `EPERM` failures of `test:design-systems` stay: each of the 3 tests passes alone and with the other two, but not in the full parallel run.
