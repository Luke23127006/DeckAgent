# Task 3 Report: Run the Revision 1 checks

Read this file to learn the result of Task 3, which runs the tests and the static checks of Revision 1.

## Files changed

- No file of the product changed.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `No fixes applied.` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## Revision 1 checks

| Command | Exit code | Summary line |
| --- | --- | --- |
| `test:deck-review` | 0 | `ℹ pass 35`, `ℹ fail 0` |
| `test:design-systems` | 0 | `ℹ pass 90`, `ℹ fail 0` |
| `test:local-foundation` | 0 | `ℹ pass 64`, `ℹ fail 0` |
| `test:generation-publication` | 0 | `ℹ pass 72`, `ℹ fail 0` |
| `test:direct-edit` | 0 | `ℹ pass 31`, `ℹ fail 0` |

## STOP and retry

Step 1 (retry 1): the first `format:check` found the 2 layout findings of the test of Task 1. They were fixed in Task 1, and the second run gave exit code 0.

## What the commands do not prove

`test:web` and `test:ui-visual` did not run, because Revision 1 does not change `apps/web/`.
