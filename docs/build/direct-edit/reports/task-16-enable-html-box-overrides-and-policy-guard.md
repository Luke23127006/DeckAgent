# Task 16 Report: Enable HTML box overrides and policy guard

Read this file to review the execution results of Task 16 in Revision 3 (Phase 2A) of Direct Editing.

## Files changed

- `packages/presentation/html/src/box-overrides.ts`
- `packages/presentation/html/src/policy.ts`
- `packages/presentation/html/src/controlled-template.ts`
- `packages/presentation/html/src/patch.ts`
- `packages/presentation/html/src/index.ts`
- `packages/presentation/deck/src/deck-editing.ts`
- `packages/presentation/html/tests/html-patch.test.mjs`
- `docs/build/direct-edit/plan/README.md`
- `docs/build/direct-edit/plan/task-16-enable-html-box-overrides-and-policy-guard.md`
- `docs/build/direct-edit/reports/README.md`
- `docs/build/direct-edit/reports/task-16-enable-html-box-overrides-and-policy-guard.md`

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `$env:NODE_OPTIONS='--experimental-strip-types'; corepack pnpm@11.28.5 build; node --test packages/presentation/html/tests/html-patch.test.mjs` (Step 2 red) | 1 | `tests 5, pass 3, fail 2` (capabilities and box override assertions failed as expected before implementation) |
| `$env:NODE_OPTIONS='--experimental-strip-types'; corepack pnpm@11.28.5 build` | 0 | All packages and `apps/web` built cleanly |
| `node --test packages/presentation/html/tests/html-patch.test.mjs packages/presentation/html/tests/html-template-v3.test.mjs` (Step 4 green) | 0 | `tests 9, pass 9, fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `Found 0 warnings and 0 errors.`, `check-source-language: 302 file(s) checked, 0 finding(s)`, `check-ui-style: 36 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `format-layout: 0 finding(s)`, `Checked 370 files in 282ms. No fixes applied.` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `check-docs: 0 error(s)` |

## Stops and retries

- Retry 1 (Step 4 `format:check`): Biome reported 3 formatting differences in `packages/presentation/html/src/controlled-template.ts`, `packages/presentation/html/src/index.ts`, and `packages/presentation/html/src/patch.ts`; fixed all 3 and re-ran build, tests, lint, format:check, and check:boundaries.

## What the commands do not prove

- Pure Browser geometry clamping/move/resize helpers and `update-node-box` undo/redo/coalescing are not wired yet (owned by Task 17).
- Capability-gated pointer drag, resize grips, and Reset position controls in `SlideOverlay` are not wired yet (owned by Task 18).
- Host persistence of `update-node-box` and full Phase 2A exit gate are not run yet (owned by Task 19).
