# Task 102 Report: Show the part number

Read this file to learn the result of Task 102, which shows the part number of a numbered section slide.

## Files changed

- `apps/web/src/components/slide-frame.tsx`: `slidePartNumber`, `SlideChrome.part`, the rule `h1::before` of `chromeCss`, and the text of `chromeImage`.
- `apps/web/src/components/published-deck.tsx`: `chromeOf` adds `part`.
- Test `apps/web/tests/slide-part-number.test.tsx`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `format-layout: 0 finding(s)` |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  181 passed (181)` |
| `corepack pnpm@11.28.5 test:ui-visual` | 0 | `tests 16`, `fail 0` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## STOP and retries

- The steps ran as one batch with Tasks 86 to 102. The code came before the new test, so the run that fails before the code (Step 2) did not occur. The commands of the table ran on the code of all the tasks of the batch.

## What the commands do not prove

- The PPTX file has no part number. Only the Browser shows it.
