# Task 82 Report: Show and remove the slide layout in the review

Read this file to learn the result of Task 82, which shows the slide layout in the review and lets the user remove it.

## Files changed

- `apps/web/src/pages/design-systems/design-system-setup.tsx`: the section `Slide layout`, the prop `onRemoveSlideLayout`, the error of the removal.
- `apps/web/src/api/design-systems.ts`: `removeProposalSlideLayout`.
- `apps/web/src/hooks/use-design-systems.ts`: `useRemoveProposalSlideLayout`.
- `apps/web/src/text.ts`: the keys of the table `Texts`.
- `apps/web/tests/design-system-review.test.tsx`: the test `shows the slide layout and removes it`, and `FR-096.h`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 test:web slide-chrome design-system-review design-systems-library` | 0 | `Tests  15 passed (15)` |
| `corepack pnpm@11.28.5 build` | 0 | |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  173 passed (173)` |
| `corepack pnpm@11.28.5 check:ui-style` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 test:ui-visual` | 0 | `tests 16`, `fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied.` |

## STOP and retries

- Step 2 did not run before the code: the test and the code were written in the same step. On the old code the heading `Slide layout` is not on the page, so the first assertion fails.

## What the commands do not prove

- The swatches set the colour with `style`, like the swatches of the theme table. No test checks the colours.
