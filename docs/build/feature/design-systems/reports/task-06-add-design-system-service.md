# Task 6 Report: Add the design system service

Read this file to learn the result of Task 6, which added `DesignSystemService` with the catalog, the list and the delete rules.

## Files changed

- `apps/host/src/modules/design-systems/design-systems.service.ts` (new): `DesignSystemService` with `version`, `catalog`, `list` and `deleteDesignSystem`.
- `apps/host/src/modules/design-systems/index.ts`: exports `DesignSystemService`.
- `apps/host/tests/design-systems.test.mjs`: five new tests, the import of `DesignSystemService`, and a new source in the comment at the top.
- `packages/presentation/design/src/index.ts`: the parameter of `createDesignCatalog` is now `readonly unknown[]` (see STOP and retry).
- `plan/task-02-add-design-catalog.md` and `plan/task-06-add-design-system-service.md`: the same signature in the Interfaces blocks.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `node --test apps/host/tests/design-systems.test.mjs` (before the change) | 1 | `DesignSystemService` is missing |
| `corepack pnpm@11.28.5 build` (first implementation) | 1 | `TS2345`: the decoded rows are not `DesignSystem[]` |
| `corepack pnpm@11.28.5 build && node --test apps/host/tests/design-systems.test.mjs packages/presentation/design/tests/design-catalog.test.mjs` | 0 | `ℹ pass 22`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | pass |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |

## Items from decision tables

none

## STOP and retry

- Step 3: the rows of the store hold JSON text, so the decoded values are `unknown`. `createDesignCatalog` already checks each item at runtime, and its type `readonly DesignSystem[]` made the service need a type assertion, which Global Constraints forbid. The parameter changed to `readonly unknown[]`, because the function is the boundary that validates stored data. The tests of Task 2 still pass.

## What the commands do not prove

- No HTTP route uses the service yet. Task 7 adds the routes.
- No brief operation reads `catalog()` yet. Revision 2 connects it.
