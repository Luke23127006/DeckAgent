# Task 81 Report: Show the chrome on slides

Read this file to learn the result of Task 81, which shows the page number, the deck title and the section title on slides.

## Files changed

- `apps/web/src/components/slide-frame.tsx`: `ChromeText`, `SlideChrome`, `slideChromeTexts`, the prop `chrome`, the CSS of the chrome over an HTML slide and the SVG over an image preview.
- `apps/web/src/components/published-deck.tsx`: the stage and each thumbnail get `chrome`.
- `apps/web/src/hooks/use-chats.ts`: `useLoadedChats`. See the items.
- `apps/web/tests/slide-chrome.test.tsx` (new).

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 test:web slide-chrome design-system-review design-systems-library` | 0 | `Tests  15 passed (15)` |
| `corepack pnpm@11.28.5 build` | 0 | |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  173 passed (173)` |
| `corepack pnpm@11.28.5 check:ui-style` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied.` |

## Items for the report

- The rule `Callers` names `useChats().data`. `useChats` sends `GET /api/sessions`, and the tests `deck-screens.test.tsx` and `non-html-preview.test.tsx` refuse a request that they do not handle. `useLoadedChats` reads the same query from the cache and sends no request. In the app the chat list loads this query first, so the deck title is there. `use-chats.ts` is not in the `Files` block.
- The deck title without a chat title is `chatListText.untitled` (`Untitled chat`). `text.untitledDeck` has the same text, but it is in the text table of the design system setup.

## STOP and retries

- Step 2 did not run before the code: the test and the code were written in the same step. The test fails on the old `slide-frame.tsx`, which has no export `slideChromeTexts`.

## What the commands do not prove

- jsdom does not draw CSS. The place of the texts on a real slide is checked in the live run of Task 84.
- The chrome is also on the stage in edit mode. The editor reads the slide HTML, not the `srcdoc`, so the chrome is not saved.

## Fix after the live run

The live run showed the chat title as the deck title, and the chat title was the first request of the user ("Make an 8-slide deck in English that introduces…"). `slideChromeTexts` now uses the title of the cover slide as the deck title, and uses the chat title only when the deck has no cover slide. The test `names the deck with the title of the cover slide, else with the chat title` failed before the change and passes after it.
