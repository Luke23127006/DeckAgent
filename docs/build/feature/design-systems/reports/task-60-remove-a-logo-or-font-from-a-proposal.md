# Task 60 Report: Remove a logo or font from a proposal

Read this file to learn the result of Task 60, which adds the Host route that removes a logo or a font from a proposal (FR-096.f).

## Files changed

- `apps/host/src/modules/design-systems/design-systems.proposals.ts`: `removeAsset`.
- `apps/host/src/modules/design-systems/design-systems.routes.ts`: `DELETE /api/design-systems/proposals/:requestId/assets/:assetId`.
- `e2e/design-system-save.test.mjs`: 1 new test.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test e2e/design-system-save.test.mjs` with the long `TEMP` | 0 | `ℹ pass 7`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check`, `check:boundaries`, `check:docs` | 0 | `No fixes applied.`, `0 violation(s)`, `557 file(s) checked, 0 error(s)` |

## STOP and retry

none

## What the commands do not prove

The counts are for one run. A flaky test can fail in a later run.
