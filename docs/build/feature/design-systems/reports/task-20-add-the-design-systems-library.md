# Task 20 Report: Add the design systems library

Read this file to learn the result of Task 20, which added the design systems dialog, its sidebar entry and the delete.

## Files changed

- `apps/web/src/pages/design-systems/design-systems-page.tsx` (new): `DesignSystemsDialog`, and the private parts `DesignSystemCard`, `CardMenu` and `DeleteConfirmation`. A local `shortDate` formats the save date. Local functions read `background` and `idx` from the history state without a type assertion.
- `apps/web/src/routes.tsx`: `/design-systems` works as `/settings` does. The comment of `AppRoutes` names both dialogs.
- `apps/web/src/components/chat-screen.tsx`: the `Palette` button between `WorkspaceControls` and `AccountMenu`.
- `apps/web/src/text.ts`: the keys of Step 3 in `designSystemsText`, and `conversationText.designSystems`.
- `apps/web/src/hooks/use-design-systems.ts`: new function `designSystemsError`. This file is outside the `Files` block (see STOP and retry).
- `apps/web/tests/design-systems-library.test.tsx` (new): the 2 tests of Step 1.
- `apps/web/tests/app-shell-routes.test.tsx`: the new route test and the source FR-144.b.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 test:web` (Step 2, first run) | 1 | `Tests 18 failed \| 60 passed (78)`, `Test Files 8 failed \| 5 passed (13)` |
| `corepack pnpm@11.28.5 test:web` (Step 2, second run) | 1 | `Failed to resolve import "../src/pages/design-systems/design-systems-page.tsx"`, and the new route test `expected null not to be null` |
| `corepack pnpm@11.28.5 build` (first run) | 2 | `error TS2304: Cannot find name 'Palette'` |
| `corepack pnpm@11.28.5 build` | 0 | no error |
| `corepack pnpm@11.28.5 test:web` (3 runs after the build) | 1 | one or more timeouts each run, in different tests, for example `AppRoutes renders shell routes and shows missing chat notice`, `TestTimeoutError: Test timed out in 5000ms` |
| `corepack pnpm@11.28.5 check:ui-style` (first run) | 1 | `ui-backdrop-filter` in the menu of the new file, and `ui-ratchet raw-button is 77, and the baseline is 75` |
| `corepack pnpm@11.28.5 lint` (first run) | 1 | `no-restricted-imports`: the page imported `../../api/client.ts` |
| `check:ui-style`, `lint`, `check:boundaries`, `format:check` (after the fixes) | 0 | `38 component(s) checked, 0 finding(s)`, no other finding |
| `corepack pnpm@11.28.5 test:web` (2 runs after the fixes) | 0 | `Tests 135 passed (135)` both times |

## STOP and retry

- Step 2: the first run gave 18 failures in 8 files and stopped after 13 files. The second run gave only the 2 expected failures. The agent did not find the cause of the first run.
- Step 5: `test:web` timed out in different tests in 3 runs. The failed tests change from run to run. With the changes of this task put aside by `git stash`, one run took 49.51 s. The run of Task 16 took 22.83 s. The machine was slower, and the tests with a 5000 ms limit timed out. The agent did not change a time limit. Two later runs passed.
- Step 5, `check:ui-style` and `lint`: the plan asked for two raw `button` elements and a menu with a backdrop blur. The project checks refuse them. The agent made these changes:
  - The menu item and the sidebar entry use the `Button` primitive (`menu` and `ghost`).
  - The menu has no backdrop blur.
  - The page reads the error code with `designSystemsError` of `use-design-systems.ts`, not with `ApiClientError` of `src/api/`.

## What the commands do not prove

- jsdom does not draw the dialog. The commands do not prove the grid, the card sizes or the look of the menu without blur.
- The test of the sidebar entry is not present. The route test opens `/design-systems` directly.
- No test covers the error of a delete, or the refetch after `DESIGN_SYSTEMS_STALE`.
