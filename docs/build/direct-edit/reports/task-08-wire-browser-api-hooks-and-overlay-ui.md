# Task 8 Report: Wire Browser API, hooks, and Overlay UI

Read this file to inspect the implementation, test results, and verification boundaries of Task 8.

## Files changed

- Changed: `apps/web/src/api/client.ts` (added `DECK_CONFLICT`, `DECK_PUBLICATION_CONFLICT`, `DECK_STALE`, `EDIT_INVALID` to `CLIENT_ERROR_CODES`)
- Changed: `apps/web/src/api/deck.ts` (exported `deckKeys`, `editSlide`, and `editDeck` decoded via `decodeSlideEditResult` and `decodeDeckEditResult`)
- Created: `apps/web/src/hooks/use-deck-editor.ts` (`useSlideContent` and `useDeckEditor` wrapping `apps/web/src/editor/` with TanStack Query mutations, `500 ms` debounce, single-flight queue, draft preservation, retry, Undo/Redo, and SSE notice deduplication)
- Changed: `apps/web/src/components/slide-frame.tsx` (added optional `preview?: SlidePreviewPayload` while keeping `<iframe sandbox="">` mounted)
- Created: `apps/web/src/components/slide-overlay.tsx` (`SlideOverlay` scaled at `1280x720` with hit-testing, selection outlines, overflow warning badges, `FR-131` markers, and inline textarea editing)
- Changed: `apps/web/src/components/published-deck.tsx` (mounted `PublishedDeckEditor` and `SlideOverlay`, Undo/Redo, layout selector, notes editor, add/reorder/delete slide controls, overflow warning banner, and error retry without unmounting `SlideFrame`)
- Changed: `apps/web/src/components/chat-screen.tsx` (displayed and attached `FR-131` `markedRegions` chips to composer submissions)
- Changed: `apps/web/src/text.ts` (added error copy for the 4 new error codes and `deckText.editor` UI labels matching `check-source-language`)
- Created: `apps/web/tests/deck-editor-hook.test.tsx`
- Changed: `docs/build/direct-edit/plan/task-08-wire-browser-api-hooks-and-overlay-ui.md`
- Changed: `docs/build/direct-edit/plan/README.md`
- Changed: `docs/build/direct-edit/reports/README.md`
- Created: `docs/build/direct-edit/reports/task-08-wire-browser-api-hooks-and-overlay-ui.md`

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/deck-editor-hook.test.tsx` (Step 2 Red run) | `1` | `Failed to resolve import "../src/hooks/use-deck-editor.ts"` |
| `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/deck-editor-hook.test.tsx tests/editor-core.test.ts tests/deck-screens.test.tsx` (Step 4) | `0` | `Test Files 3 passed (3), Tests 12 passed (12)` |
| `corepack pnpm@11.28.5 build` | `0` | `tsc -b` and `scripts/build-workspace.mjs` succeeded across all workspaces |
| `corepack pnpm@11.28.5 lint` | `0` | `Found 0 warnings and 0 errors`, `check-source-language: 255 file(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 check:boundaries` | `0` | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 format:check` | `0` | `format-layout: 0 finding(s)`, `Checked 339 files. No fixes applied.` |
| `corepack pnpm@11.28.5 check:docs` | `0` | `check-docs: 399 file(s) checked, 0 error(s) in 0 file(s)` |

## STOP and retries

- Step 4 (first run): `oxlint` flagged `react(refs)` for assigning ref `.current` during render in `use-deck-editor.ts`, `tsc` required `slideId` on `insert-slide` in `published-deck.tsx`, and the MSW fixture needed an `artifact` descriptor for `decodeSlideContent`. Moved ref assignments into `useEffect`, supplied `slideId`, added `artifact` to the fixture, and fixed 3 Biome wraps. All checks passed with exit code `0`.

## What the commands do not prove

- These tests mock Host HTTP responses with MSW and do not run the full Phase 1A end-to-end suite or performance budget checks. Task 9 runs the full Phase 1A exit check and performance checks.
