# Task 7 Report: Add the design systems routes

Read this file to learn the result of Task 7, which added the HTTP routes of the design systems and connected the module in `server.ts`.

## Files changed

- `apps/host/src/modules/design-systems/design-systems.routes.ts` (new): `createDesignSystemRoutes` with `GET /api/design-systems` and `DELETE /api/design-systems/:designSystemId`.
- `apps/host/src/modules/design-systems/index.ts`: exports `createDesignSystemRoutes` and `mapDesignSystemError`.
- `apps/host/src/server.ts`: `designSystemStore` in `StorageLayer` and `openStorageLayer`, `designSystems` in `RuntimeLayer` and `createRuntimeLayer`, `mapDesignSystemError` in the failure chain, the routes, and the topic `design-systems` in `hostTopics`.
- `e2e/design-systems-http.test.mjs` (new).
- `package.json`: the script `test:design-systems`.
- `e2e/local-foundation.test.mjs`: the test `provider writes increase the providers version...` now reads the first notice of the topic `design-systems` (see STOP and retry). This file is not in the `Files` block of Task 7.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build && node --test e2e/design-systems-http.test.mjs` (before the change) | 1 | the routes are missing |
| `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:design-systems` | 0 | `ℹ pass 15`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:local-web` | 1 | `ℹ pass 16`, `ℹ fail 1` |
| `corepack pnpm@11.28.5 test:tools-browser` | 0 | `ℹ pass 43`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | pass |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | pass |

The failed test of `test:local-web` is `SettingsService persists preferences, maps stale writes to 409, and filters lastSelection by selectability` in `apps/host/tests/settings-and-error-handler.test.mjs`. It fails at `background: 'none'`. The report of Task 4 shows that this failure exists before the plan.

## Items from decision tables

none

## STOP and retry

- Step 5: `test:local-web` exits with code 1 for the failure that exists before the plan. Execution continued.
- After Task 9, a final run of `test:local-foundation` found a new failed test: `provider writes increase the providers version and send the providers notice before the chats notice`. Step 5 of Task 7 did not run `test:local-foundation`. `/api/changes` now sends a first notice for the topic `design-systems`, and the test read that notice where it expected `{ topic: 'providers', version: 1 }`. The test now reads `{ topic: 'design-systems', key: 'host', version: 0 }` after the first `preferences` notice. Then `test:local-foundation` gave `ℹ pass 60`, `ℹ fail 4`, with the same failed test names as the report of Task 4.

## What the commands do not prove

- The Browser does not call the routes yet. Revision 2 adds the Browser UI.
- No route creates or changes a custom design system. Revision 3 adds the extraction run and the save.
