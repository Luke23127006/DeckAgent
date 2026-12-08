# Task 30 Report: Add the review and the save

Read this file to learn the result of Task 30, which added the steps Review and Save of the design system setup.

## Files changed

- `apps/web/src/api/client.ts`: `DESIGN_PROPOSAL_CONFLICT`, `DESIGN_SYSTEM_NAME_INVALID` and `DESIGN_SYSTEM_NAME_TAKEN` in `CLIENT_ERROR_CODES`, in alphabetical order.
- `apps/web/src/api/design-systems.ts`: `saveDesignSystem`.
- `apps/web/src/hooks/use-design-systems.ts`: `useSaveDesignSystem` and `nameTakenBy`.
- `apps/web/src/text.ts`: the three texts of `errorText`, and the keys of Step 4 in `designSystemSetupText`.
- `apps/web/src/pages/design-systems/design-system-setup.tsx`: the functions `ReviewStep` and `SaveStep`, and the state `stage`.
- `apps/web/tests/design-system-review.test.tsx` (new): the header, the copied fixtures and the 3 tests of the task file, with no change.

## Decisions that the task did not contain

1. **`ReviewStep` and `SaveStep` are functions in `design-system-setup.tsx`.** The task allows only this file for the page.
2. **The state `stage` is `'review'` or `'save'`.** A click on `Brand rules` or `Answer in brand rules` clears the request ID and keeps the words. The button `Review` of the save step only changes `stage`, so the held proposal stays.
3. **The table reads the source of a value from a `Map` of `Object.entries(proposal.sources)`.** A key of a `Record` with a computed string key does not type-check without a type assertion.
4. **The button Cancel stops only a reading with the status `reading`.** Before, it also sent a stop in the status `proposed`, and a stop of a finished reading has no use.
5. **The name goes to the Host as typed.** The Host trims and normalizes it (Task 27).

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/design-system-review.test.tsx` (Step 2) | 1 | `Failed Tests 3`, and `Unable to find an accessible element with the role "row"` |
| The same command, with `tests/design-system-setup.test.tsx`, after Step 4 | 0 | `Tests 8 passed (8)` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 test:web`, 2 runs | 0 | `Tests 146 passed (146)` each time |
| `corepack pnpm@11.28.5 check:ui-style`, `lint`, `check:boundaries`, `format:check` | 0 | — |

## STOP and retries

none

## What the commands do not prove

- No screen shows `DesignSystemSetup` yet, so `test:ui-visual` does not check the steps. The look is not compared with `F-review.png` and `G-name-and-save.png`.
- The tests do not prove the 200-character limit of the name in the Browser. The Host checks it, and Task 27 tests it.
- `test:web` had a failure of the test `AppRoutes renders shell routes and shows missing chat notice` in 1 of 5 runs of Task 29. The 2 runs of this task passed. The risk stays.
