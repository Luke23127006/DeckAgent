# Task 27 Report: Save a design system

Read this file to learn the result of Task 27, which saves a proposal as a new or a changed custom design system.

## Files changed

- `apps/host/src/modules/design-systems/design-systems.errors.ts`: `DesignSystemError` has the second constructor parameter `detail`. `mapDesignSystemError` adds `detail` when it has a value. The new codes are `DESIGN_PROPOSAL_CONFLICT` (409), `DESIGN_SYSTEM_NAME_TAKEN` (409) and `DESIGN_SYSTEM_NAME_INVALID` (400).
- `apps/host/src/modules/design-systems/design-systems.store.ts`: `saveDesignSystem` in one `BEGIN IMMEDIATE` transaction. A change updates the row only `WHERE id = ? AND version = ?`.
- `apps/host/src/modules/design-systems/design-systems.service.ts`: `save` in the order of the task. The private function `savedNameOf` changes a `DesignError` of the name to `DESIGN_SYSTEM_NAME_INVALID`. For a change, the store keeps the name of `target`.
- `apps/host/src/modules/design-systems/design-systems.proposals.ts`: `proposed` and `forget`.
- `apps/host/src/modules/design-systems/design-systems.routes.ts`: the route `POST /api/design-systems`. It uses the private function `readBody` of Task 26.
- `e2e/design-system-save.test.mjs` (new): the 2 tests of the task file, with no change.
- `package.json`: the script `test:design-systems` ends with `e2e/design-system-save.test.mjs`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build && node --test e2e/design-system-save.test.mjs` | 0 | `ℹ pass 2`, `ℹ fail 0` |
| The same command, with the path of the save route changed for the check of Step 2 | 1 | `ℹ fail 2` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `ℹ tests 34`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | — |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `0 violation(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | — |

## STOP and retries

- Step 2 ran after Step 3. The agent wrote the code while the suites of Task 26 ran, and the build had to wait. Then the agent changed the path of the save route for one build, to show that the test fails without the code. The result was `ℹ fail 2`. The agent put the file back from a copy.

## What the commands do not prove

- The tests do not save two design systems at the same time. The transaction and the check of `expectedVersion` refuse the second save, but no test shows it.
- The tests do not prove the 200-character limit with characters outside the Basic Multilingual Plane. Task 24 counts code points.
