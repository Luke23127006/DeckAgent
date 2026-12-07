# Task 11 Report: Add the saved time

Read this file to learn the result of Task 11, which keeps the saved time of each custom design system and sends it in the list (FR-097.e).

## Files changed

- `apps/host/src/db/settings.migrations.ts`: column `saved_at TEXT NOT NULL` added to `design_systems`. The shape check selects `saved_at`.
- `apps/host/src/modules/design-systems/design-systems.store.ts`: `DesignSystemRow.savedAt` added. `rows()` reads `saved_at`.
- `apps/host/src/modules/design-systems/design-systems.service.ts`: `list()` joins `savedAt` by `id`. A built-in design system gets `null`.
- `packages/host/contracts/src/design-systems.ts`: `DesignSystemView.savedAt: string | null` added.
- `packages/host/contracts/src/design-system-validation.ts`: `savedAt: z.iso.datetime().nullable()` and a `refine` that accepts a view only when `origin` is `built-in` exactly when `savedAt` is `null`.
- `apps/host/tests/fixtures/design-system-rows.mjs`: `insertDesignSystemRow` writes `saved_at`, default `'2026-11-28T09:00:00.000Z'`.
- `apps/host/tests/design-systems.test.mjs`: the hand-built `INSERT` of the test `A schema version 4 file opens again with its rows` writes `saved_at`. New test `The store and the list give the saved time of each custom design system`. Source comment adds `FR-097.e`.
- `packages/host/contracts/tests/validation.test.mjs`: `neutralView` has `savedAt: null`. New test `A design system view has a saved time only when it is custom`.
- `e2e/design-systems-http.test.mjs`: the list test asserts `savedAt` `[null, '2026-11-28T09:00:00.000Z']`.

Also outside the `Files` block, by approval of the product owner: `docs/UCs/deck.md` row `FR-021.k` changed from `Proposed` to `Confirmed`, with the source `Product owner`.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build; node --test apps/host/tests/design-systems.test.mjs packages/host/contracts/tests/validation.test.mjs` (Step 2) | 1 | `ℹ pass 30`, `ℹ fail 12` (expected failure) |
| `corepack pnpm@11.28.5 build && node --test apps/host/tests/design-systems.test.mjs packages/host/contracts/tests/validation.test.mjs` | 0 | `ℹ pass 41`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `ℹ pass 16`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:local-foundation` | 1 | `ℹ pass 60`, `ℹ fail 4`. The same four names as the report of Task 4 (`web.sqlite schema 1 upgrades...`, `schema 2 upgrades...`, `preferences and research writes...`, `research and preferences writes reject a stale expectedVersion...`) |
| `corepack pnpm@11.28.5 test:web` | 0 | `Tests 101 passed (101)` |
| `corepack pnpm@11.28.5 lint` | 0 | no finding |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | no finding |
| `corepack pnpm@11.28.5 format:check` (first run) | 1 | `packages\host\contracts\tests\validation.test.mjs format`: the line of `acmeView` is too long |
| `corepack pnpm@11.28.5 exec biome format --write packages/host/contracts/tests/validation.test.mjs` | 0 | `Fixed 1 file` |
| `corepack pnpm@11.28.5 format:check` (second run) | 0 | `format-layout: 0 finding(s)`, `No fixes applied` |

## Items from decision tables

none

## STOP and retry

- Step 4, `format:check`: the first run failed, because the plan gave the `acmeView` line on one line. Biome wrapped the object on several lines. The values of the test did not change. The second run passed.
- Step 2 gave 42 results (30 pass, 12 fail), and Step 4 gave 41 results. The cause of the extra result in Step 2 was not examined. It is probably a hook or a file-level failure, because the fixture wrote a column that did not exist yet.

## What the commands do not prove

- No test opens a real file from Revision 1 at `user_version` 4 without `saved_at`. The plan accepts that such a file fails the shape check with `STORAGE_CORRUPT`. A developer who ran Revision 1 must delete the local `web.sqlite`.
- No route writes `saved_at` yet. The tests insert the value directly. The save route comes in a later revision.
