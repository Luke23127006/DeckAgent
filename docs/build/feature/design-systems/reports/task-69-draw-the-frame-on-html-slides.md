# Task 69 Report: Draw the frame on HTML slides

Read this file to learn the result of Task 69, which draws the slide frame behind the content of each HTML slide.

## Files changed

- `packages/presentation/design/src/slide-frame.ts`: `frameSvg`, which obeys the rules table of the task.
- `packages/presentation/design/src/index.ts`: the export of `frameSvg`.
- `packages/presentation/html/src/policy.ts`: `frameRule`. `compileArtifact` adds it after the theme rules and before the logo rule, only when the snapshot has a frame.
- `packages/presentation/html/tests/html-frame.test.mjs`: new, the code of Step 1 without change.
- `e2e/deck-design-change.test.mjs`: the custom design system of the test has a frame, and the test checks the frame of the changed deck.
- `package.json`: the test added to `test:design-systems`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| Step 3: `node --test packages/presentation/html/tests/html-frame.test.mjs e2e/deck-design-change.test.mjs` | 1 | `does not provide an export named 'frameSvg'` (as expected). The deck test passed already, because Task 64 copies the frame into the snapshot |
| `node --test packages/presentation/html/tests/html-frame.test.mjs e2e/deck-design-change.test.mjs` | 0 | `ℹ fail 0` |
| `node --test "packages/presentation/html/tests/*.test.mjs"` | 0 | `ℹ fail 0` |
| `test:layouts`, `test:direct-edit`, `test:generation-publication`, `test:design-systems` | 0 each | `ℹ fail 0` each (the baseline is 0) |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format`, then `format:check` | 0 | `No fixes applied` |

## Visual check

A slide with the 3 frame shapes of Task 67 (SEMH) was built with `HtmlFormatAdapter` and shown in Chrome at 1280 x 720. The circles show at the top right and the bottom left, behind the title and the bullets. No element of the template covers them. The script and the picture stay in the scratchpad, not in the repository.

## STOP and retries

None.

## What the commands do not prove

- `test:ui-visual` has no frame baseline.
- A slide whose content is under a frame shape keeps the contrast that Task 65 checks with the text colour only. Bullets in the accent colour are not checked.
