# Task 18 Report: Add capability-gated drag, resize, and reset to Overlay

Read this file to review the execution results of Task 18 in Revision 3 (Phase 2A) of Direct Editing.

## Files changed

- `apps/web/src/text.ts`
- `apps/web/src/components/slide-overlay.tsx`
- `apps/web/src/components/published-deck.tsx`
- `apps/web/tests/slide-overlay-geometry.test.tsx`
- `docs/build/direct-edit/plan/README.md`
- `docs/build/direct-edit/plan/task-18-add-capability-gated-drag-resize-and-reset-to-overlay.md`
- `docs/build/direct-edit/reports/README.md`
- `docs/build/direct-edit/reports/task-18-add-capability-gated-drag-resize-and-reset-to-overlay.md`

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `$env:NODE_OPTIONS='--experimental-strip-types'; corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/slide-overlay-geometry.test.tsx` (Step 2 red) | 1 | `Tests 1 failed | 1 passed (2)` (`expected +0 to be 8` for resize grips before implementation) |
| `$env:NODE_OPTIONS='--experimental-strip-types'; corepack pnpm@11.28.5 build` | 0 | All packages and `apps/web` built cleanly |
| `corepack pnpm@11.28.5 test:web` (Step 4 green) | 0 | `Test Files 20 passed (20)`, `Tests 124 passed (124)` |
| `corepack pnpm@11.28.5 lint` | 0 | `Found 0 warnings and 0 errors.`, `check-source-language: 303 file(s) checked, 0 finding(s)`, `check-ui-style: 36 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `format-layout: 0 finding(s)`, `Checked 372 files in 270ms. No fixes applied.` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 check:ui-style` | 0 | `check-ui-style: 36 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `check-docs: 0 error(s)` |

## Stops and retries

- Retry 1 (Step 4 `lint`): `oxlint` reported 3 React hooks/compiler errors in `apps/web/src/components/slide-overlay.tsx` (`react(refs)` and `react-hooks(exhaustive-deps)`); separated immutable `dragState` from `liveBox` state and destructured `onApplyEdit` so `useEffect` depends only on `[dragState, onApplyEdit]`.

## What the commands do not prove

- Host persistence of `update-node-box` and the full Phase 2A exit gate across all packages and E2E checks are not run yet (owned by Task 19).
