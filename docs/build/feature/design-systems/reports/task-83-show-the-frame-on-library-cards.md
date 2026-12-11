# Task 83 Report: Show the frame on library cards

Read this file to learn the result of Task 83, which draws the frame on the library cards.

## Files changed

- `apps/host/src/modules/design-systems/design-systems.service.ts`: `list` gives `frame: item.frame ?? []`.
- `packages/contracts/src/design-systems.ts`, `design-system-validation.ts`: `DesignSystemView.frame` and `frame: frameListSchema`.
- `apps/web/src/pages/design-systems/design-systems-page.tsx`, `apps/web/src/components/deck-design-picker.tsx`, `apps/web/src/pages/design-systems/design-system-setup.tsx`: `frame={item.frame}`.
- The view fixtures (`frame: []`): `packages/contracts/tests/design-system-deck-start.test.mjs`, `design-system-setup.test.mjs`, `validation.test.mjs`, and in `apps/web/tests/`: `app-shell-routes`, `deck-design-picker`, `deck-screens`, `design-system-deck-start`, `design-system-review`, `design-systems`, `design-system-setup`, `design-systems-library`.
- `apps/web/tests/design-systems-library.test.tsx`: the test `draws the frame of a design system on its card`. `e2e/design-system-frame.test.mjs`: the list assertions and `FR-144.d`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 | |
| `node --test e2e/design-system-frame.test.mjs` (in `test:design-systems`) | 0 | 3 tests pass |
| `node --test "packages/contracts/tests/*.test.mjs"` | 0 | `pass 53`, `fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `tests 123`, `fail 0` |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  173 passed (173)` |
| `corepack pnpm@11.28.5 check:ui-style` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied.` |

## STOP and retries

- Step 2 did not run on the build of Task 72. On that build the list view has no `frame`, so `find(...).frame` is `undefined` and the new e2e assertion fails.

## What the commands do not prove

- The view still has no slide layout, so a card does not show the cover or section style.
