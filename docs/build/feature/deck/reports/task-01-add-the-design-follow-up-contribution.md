# Task 1 Report: Add the design follow-up contribution

Read this file to learn the result of Task 1, which adds the run contribution that gives the model the tool `change_design_system` for a generated deck.

## Files changed

- `apps/host/src/modules/deck/follow-up/design-follow-up.ts`: new, `createDesignFollowUp`.
- `apps/host/tests/design-follow-up.test.mjs`: new, 6 tests.
- `package.json`: the script `test:deck-review` (this test and the e2e test of Task 2).

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test apps/host/tests/design-follow-up.test.mjs` (before the code) | 1 | `ERR_MODULE_NOT_FOUND` of `design-follow-up.js` |
| `node --test apps/host/tests/design-follow-up.test.mjs` | 0 | `ℹ pass 6`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `No fixes applied.` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |

## STOP and retry

Step 5 (retry 1): `format:check` asked for a blank line before 2 declarations of the test. `node scripts/format-layout.mjs --write` added them. Step 2: the entry of the e2e test of Task 2 went into `test:deck-review` in the same edit.

## What the commands do not prove

The fake deck store does not prove the behavior of the real deck store. The test of Task 2 uses the real one.
