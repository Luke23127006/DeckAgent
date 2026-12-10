# Task 65 Report: Find the slide frame

Read this file to learn the result of Task 65, which finds the slide frame in the shapes of the sample PPTX files.

## Files changed

- `packages/presentation/design/src/slide-frame.ts`: new. `slideFrameFromShapes` obeys the rules table of the task: the key from rounded boxes, master candidates, repetition on 2 or more slides and half of the slides, text shapes, WCAG 2 contrast, and the limit of 12 shapes.
- `packages/presentation/design/src/contracts.ts`: `SlideFrameReading`.
- `packages/presentation/design/src/index.ts`: the export of the function and the type.
- `packages/presentation/design/tests/slide-frame.test.mjs`: new, the code of Step 1 without change.
- `package.json`: the test added to `test:design-systems`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| Step 2: `build && node --test packages/presentation/design/tests/slide-frame.test.mjs` | 1 | `does not provide an export named 'slideFrameFromShapes'` (as expected) |
| `corepack pnpm@11.28.5 build` | 0 | |
| `node --test packages/presentation/design/tests/slide-frame.test.mjs` | 0 | `ℹ pass 4`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format`, then `format:check` | 0 | `No fixes applied` |

## STOP and retries

None.

## What the commands do not prove

- The rule has run only on test shapes. Task 67 measures it on the three real sample decks.
- The contrast check compares the fill with the text colour only. It does not check the accent or the muted colour.
