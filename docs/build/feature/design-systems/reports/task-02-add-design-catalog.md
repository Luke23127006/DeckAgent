# Task 2 Report: Add the design catalog

Read this file to learn the result of Task 2, which added a catalog of built-in and custom design systems to `@deckagent/design`.

## Files changed

- `packages/presentation/design/src/contracts.ts`: the interface `DesignCatalog`.
- `packages/presentation/design/src/index.ts`: `builtInDesignCatalog`, `createDesignCatalog`, the private `validDesignSystem` and `selectedDesignSystem`; `listDesignSystems(catalog)` and `resolveDesign(value, catalog)`. The private `reference` function had no other caller and was deleted.
- `packages/presentation/design/tests/design-catalog.test.mjs`: seven new tests and a new comment at the top of the file.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build; node --test packages/presentation/design/tests/design-catalog.test.mjs` (before the change) | 1 | the new exports are missing |
| `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/design-catalog.test.mjs` | 0 | `ℹ tests 11`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:brief-foundation` | 0 | pass |
| `corepack pnpm@11.28.5 test:deck-review` | 1 | `ℹ pass 19`, `ℹ fail 9` |
| `corepack pnpm@11.28.5 test:generation-publication` | 1 | `ℹ pass 65`, `ℹ fail 7` |
| `corepack pnpm@11.28.5 test:layouts` | 1 | `ℹ pass 8`, `ℹ fail 2` |
| `corepack pnpm@11.28.5 lint` | 0 | pass |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | pass |

## Baseline of the failed suites

The three suites also fail on the design package of `HEAD`. The check put the `HEAD` versions of `index.ts` and `contracts.ts` back, ran `build` and the three suites, and then restored the files of this task (`cmp` exit code 0). For each suite, the set of failed test names is the same with and without the change of this task:

| Suite | Fail on `HEAD` | Fail after Task 2 | Same set |
| --- | --- | --- | --- |
| `test:deck-review` | 9 | 9 | yes |
| `test:generation-publication` | 7 | 7 | yes |
| `test:layouts` | 2 | 2 | yes |

The failed tests run the fake model through image research. The run reports `RESEARCH_IMAGE_NO_MATCH` and ends with `RUNTIME_FAILED`, for example in `e2e/layout-review-http.test.mjs` at the test `staging reports exact layout capacity`.

## Items from decision tables

none

## STOP and retry

- Step 1: the test file had no comment at the top. The task expected one. Global Constraints require one, so the task added it.
- Step 4: the default reporter of `node --test` writes `ℹ fail 0`, not `# fail 0`. The exit code 0 was the criterion.
- Step 5: three suites exit with code 1. The cause exists before this task (see the baseline table). Execution continued with the criterion "no new failed test".

## What the commands do not prove

- The 18 failures that exist before this task hide each regression in those 18 tests.
- No caller passes a custom catalog yet. Revision 2 connects the Host catalog.
