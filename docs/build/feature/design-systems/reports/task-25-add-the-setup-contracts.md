# Task 25 Report: Add the setup contracts

Read this file to learn the result of Task 25, which added the contracts of the reading, the proposal and the save.

## Files changed

- `packages/contracts/src/design-systems.ts`: the types `DesignSystemRef`, `DesignSystemProposalStart`, `DesignSystemThemeRole`, `DesignSystemNotUsed`, `DesignSystemConflict`, `DesignSystemProposal`, `DesignSystemProposalStatus`, `DesignSystemProposalView`, `DesignSystemSaveBody` and `DesignSystemSaveResult`. The file imports `ModelSelection` from `requests.ts`.
- `packages/contracts/src/design-system-validation.ts`: the four decoders, with Zod strict objects.
  - `sources` uses `z.record(themeSchema.keyof(), ...)`. In Zod 4 a record with enum keys needs each key, so each of the 15 roles must be there.
  - A `notUsed` item uses `z.discriminatedUnion('kind', ...)`.
  - The view uses one `.refine` with two rules. The status is `proposed` if and only if a proposal is there. The status is `failed` if and only if an error code is there.
- `packages/contracts/src/index.ts`: the exports of the new types and decoders.
- `packages/contracts/tests/design-system-setup.test.mjs` (new): the 4 tests of the task file, with no change.
- `package.json`: the script `test:design-systems` ends with `packages/contracts/tests/design-system-setup.test.mjs`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build && node --test packages/contracts/tests/design-system-setup.test.mjs` (Step 2) | 1 | `does not provide an export named 'decodeDesignSystemProposalStart'` |
| `corepack pnpm@11.28.5 build && node --test packages/contracts/tests/design-system-setup.test.mjs packages/contracts/tests/validation.test.mjs` | 0 | `ℹ pass 36`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 format` | 0 | — |
| `corepack pnpm@11.28.5 lint` | 0 | — |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `0 violation(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | — |

## STOP and retries

none

## What the commands do not prove

- The tests do not prove that the Host and the Browser use these decoders. Tasks 26 to 30 do that.
- The decoder counts the words in Unicode code points (`[...words].length`). A Browser `maxLength` counts UTF-16 code units. No task adds a `maxLength`.
