# Task 11 Report: Enable HTML user style overrides and policy exemption

Read this file to review the execution results of Task 11 in Revision 2 (Phase 1B) of Direct Editing.

## Files changed

- `packages/presentation/html/src/style-overrides.ts`
- `packages/presentation/html/src/policy.ts`
- `packages/presentation/html/src/controlled-template.ts`
- `packages/presentation/html/src/patch.ts`
- `packages/presentation/html/src/index.ts`
- `packages/presentation/html/tests/html-patch.test.mjs`
- `packages/presentation/deck/src/deck-editing.ts`
- `docs/build/direct-edit/plan/README.md`
- `docs/build/direct-edit/plan/task-11-enable-html-user-style-overrides-and-policy-exemption.md`
- `docs/build/direct-edit/reports/README.md`
- `docs/build/direct-edit/reports/task-11-enable-html-user-style-overrides-and-policy-exemption.md`

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `node --test packages/presentation/html/tests/html-patch.test.mjs` (red) | 1 | `pass 1, fail 3` (new capability and `FR-092.b` / `FR-093.c` tests failed before implementation) |
| `corepack pnpm@11.28.5 build` | 0 | All packages and `apps/web` built cleanly |
| `node --test packages/presentation/html/tests/html-patch.test.mjs packages/presentation/html/tests/html-template-v3.test.mjs` (green) | 0 | `tests 8, pass 8, fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `Found 0 warnings and 0 errors`, `check-source-language: 256 file(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `format-layout: 0 finding(s)`, `Checked 342 files, 0 errors` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `check-docs: 0 error(s)` |

## Stops and retries

- Retry 1 (Step 4 test): `controlledStarter` forwarded `styleOverrides` on `SlideNode` into `findCompatibleLayouts`, triggering `DESIGN_CONTENT_INVALID`. Fixed by stripping `styleOverrides` and `boxOverride` alongside `id` when building the layout content plan.
- Retry 2 (Step 4 format): formatted 3 lines in `index.ts`, `policy.ts`, and `html-patch.test.mjs`.

## What the commands do not prove

- Browser editor core `update-node-style` apply/undo/coalescing is not wired yet (owned by Task 12).
- `SlideFormatBar` UI and live overlay style preview are not wired yet (owned by Task 13).
- End-to-end Host route persistence test is not added yet (owned by Task 14).
