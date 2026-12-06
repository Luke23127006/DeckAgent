# Task 5 Report: Add the design systems store

Read this file to learn the result of Task 5, which added `SqliteDesignSystemStore` and the errors of the module `design-systems`.

## Files changed

- `apps/host/src/modules/design-systems/design-systems.errors.ts` (new): `DesignSystemErrorCode`, `DesignSystemError`, `mapDesignSystemError` and the status table.
- `apps/host/src/modules/design-systems/design-systems.store.ts` (new): `DesignSystemRow`, `SqliteDesignSystemStore` with `version`, `rows` and `deleteDesignSystem`.
- `apps/host/src/modules/design-systems/index.ts` (new): exports `SqliteDesignSystemStore`.
- `apps/host/tests/fixtures/design-system-rows.mjs` (new): `acmePayload` and `insertDesignSystemRow`.
- `apps/host/tests/design-systems.test.mjs`: three new tests, two imports and a new source in the comment at the top.
- `scripts/check-boundaries.mjs`: `'design-systems'` at the end of `ROLE_FILE_MODULES`.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `node --test apps/host/tests/design-systems.test.mjs` (before the change) | 1 | the module is missing |
| `corepack pnpm@11.28.5 build && node --test apps/host/tests/design-systems.test.mjs` | 0 | `ℹ pass 6`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | pass |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | pass |

## Items from decision tables

none

## STOP and retry

none

## What the commands do not prove

- `check:boundaries` checks the role files that exist. The service and the routes do not exist yet. Tasks 6 and 7 add them.
- The store does not decode `payload`. Task 6 decodes it in the service.
