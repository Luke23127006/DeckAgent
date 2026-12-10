# Task 51 Report: Put the logo on HTML slides

Read this file to learn the result of Task 51, which puts the placed logo in the margin of each HTML slide.

## Files changed

- `packages/presentation/html/src/policy.ts`: `EmbeddedLogo`, `logoRule`, the `logo` parameter of `compileArtifact` (a `body::after` rule in the theme style).
- `packages/presentation/html/src/index.ts`: the private method `logo` and its use in `build`.
- `packages/presentation/html/tests/html-logo.test.mjs`, `apps/host/tests/brand-logo-renderer.test.mjs`: new.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test "packages/presentation/html/tests/*.test.mjs" apps/host/tests/brand-logo-renderer.test.mjs` with the long `TEMP` | 0 | `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:layouts`, `test:direct-edit` | 0 | `ℹ pass 10`, `ℹ pass 31`, `ℹ fail 0` each |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check`, `check:boundaries`, `check:docs` | 0 | `No fixes applied.`, `0 violation(s)`, `543 file(s) checked, 0 error(s)` |

## STOP and retry

none

## What the commands do not prove

The tests check the CSS rule and one rendered slide. They do not check each layout with each corner.
