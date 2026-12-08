# Task 24 Report: Add the brand reading and the name rules

Read this file to learn the result of Task 24, which added the brand reading and the name rules to `@deckagent/design`.

## Files changed

- `packages/presentation/design/src/contracts.ts`: the types `ThemeRole`, `ThemeValueSource`, `NotUsedRule`, `RuleConflict` and `BrandReading`.
- `packages/presentation/design/src/brand-reading.ts` (new): `applyBrandReading`, `normalizeDesignSystemName` and `sameDesignSystemName`.
  - The private function `eachRole` names each of the 15 theme roles, so the type checker makes sure that `sources` has each role. This replaces a type assertion on `Object.fromEntries`.
  - The theme starts from a copy of `from.theme`. `Object.assign` writes each value of the reading, as `validateTheme` in `index.ts` does.
- `packages/presentation/design/src/index.ts`: the exports of the three functions and the five types.
- `packages/presentation/design/tests/brand-reading.test.mjs` (new): the 4 tests of the task file, with no change.
- `package.json`: the script `test:design-systems` ends with `packages/presentation/design/tests/brand-reading.test.mjs`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/brand-reading.test.mjs` (Step 2) | 1 | `does not provide an export named 'applyBrandReading'` |
| `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/brand-reading.test.mjs packages/presentation/design/tests/design-catalog.test.mjs` | 0 | `ℹ pass 15`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 format` | 0 | No change to the layout |
| `corepack pnpm@11.28.5 lint` | 0 | `check-source-language: 0 finding(s)`, `check-ui-style: 0 finding(s)` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `0 violation(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `No fixes applied` |

## STOP and retries

none

## What the commands do not prove

- The tests do not use a font role with more than 200 characters. The code refuses it with `DESIGN_READING_INVALID`.
- The tests do not prove that the Host uses these functions. Tasks 26 and 27 do that.
