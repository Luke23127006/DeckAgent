# Task 74 Report: Find the slide layout

Read this file to learn the result of Task 74, which finds the slide layout in the facts of the slides of a sample PPTX.

## Files changed

- `packages/presentation/design/src/slide-layout.ts` (new): `slideLayoutFromSlides`.
- `packages/presentation/design/src/contracts.ts`: the types `PptxSlideText`, `PptxSlideFacts`, `SlideLayoutReading`.
- `packages/presentation/design/src/index.ts`: the exports.
- `packages/presentation/design/src/slide-frame.ts`: `contrast` and `MIN_CONTRAST` are exported, so the slide layout uses the same contrast check as the frame.
- `packages/presentation/design/tests/slide-layout.test.mjs` (new), `package.json` (`test:design-systems`).

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test packages/presentation/design/tests/slide-layout.test.mjs` (Step 2, the build of Task 72) | 1 | `SyntaxError: ... does not provide an export named 'slideLayoutFromSlides'` |
| `corepack pnpm@11.28.5 build` | 0 | |
| `node --test packages/presentation/design/tests/slide-layout.test.mjs` | 0 | `pass 3`, `fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied.` |

## Items for the report

- The rules table does not say which slides are section slides for the role `section-title` when the section style is not kept (low contrast). The code uses the slides of the largest group of non-plain slides in both cases.
- `slide-frame.ts` is not in the `Files` block. The change only exports two names.

## STOP and retries

- none

## What the commands do not prove

- The rules come from three real decks. Task 84 measures them on those decks. A deck with a different design (for example a section slide with the content background) gives no section style.
