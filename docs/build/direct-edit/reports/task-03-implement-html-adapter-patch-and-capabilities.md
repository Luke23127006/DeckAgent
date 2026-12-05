# Task 3 Report: Implement HTML adapter patch and capabilities

Read this file to inspect the implementation, test results, and verification boundaries of Task 3.

## Files changed

- Created: `packages/presentation/html/src/patch.ts` (`patchHtmlSource` for `parse5` AST patching of `[data-node-id]` subtrees with escaped markup, removed-node cleanup, and fallback starter on missing anchors or layout changes)
- Changed: `packages/presentation/html/src/index.ts` (`HtmlFormatAdapter.capabilities`, `HtmlFormatAdapter.patch`)
- Changed: `packages/presentation/pptx/src/index.ts` (`PptxFormatAdapter.capabilities`)
- Created: `packages/presentation/html/tests/html-patch.test.mjs`
- Changed: `docs/build/direct-edit/plan/task-03-implement-html-adapter-patch-and-capabilities.md`
- Changed: `docs/build/direct-edit/plan/README.md`
- Changed: `docs/build/direct-edit/reports/README.md`
- Created: `docs/build/direct-edit/reports/task-03-implement-html-adapter-patch-and-capabilities.md`

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `node --test packages/presentation/html/tests/html-patch.test.mjs` (Step 2 Red run) | `1` | `TypeError: adapter.capabilities is not a function` |
| `corepack pnpm@11.28.5 build` (Step 4) | `0` | `tsc -b` and `scripts/build-workspace.mjs` succeeded across all workspaces |
| `node --test packages/presentation/html/tests/html-patch.test.mjs packages/presentation/html/tests/html-template-v3.test.mjs packages/presentation/html/tests/html-template.test.mjs` | `0` | `tests 8, pass 8, fail 0` |
| `corepack pnpm@11.28.5 lint` | `0` | `Found 0 warnings and 0 errors`, `check-source-language: 247 file(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 check:boundaries` | `0` | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 format:check` | `0` | `format-layout: 0 finding(s)`, `Checked 326 files. No fixes applied.` |
| `corepack pnpm@11.28.5 check:docs` | `0` | `check-docs: 394 file(s) checked, 0 error(s) in 0 file(s)` |

## STOP and retries

- Step 4 (first build attempt): `renderNodeInnerHtml` in `packages/presentation/html/src/patch.ts` lacked explicit cases for `subtitle`, `lead`, and `source-note` (`TS2366`), and the Windows sandbox blocked writing `lib/tsconfig.tsbuildinfo` (`EPERM`). Added the three text node kinds and ran `corepack pnpm@11.28.5 build` outside the sandbox. The build passed with exit code `0`.
- Step 4 (second test fixture): the added structured-node test fixture used `border:1px solid #ccc`, which `policy.ts` rejected with `ARTIFACT_UNSAFE_CSS`. Updated the fixture to allowed geometry CSS (`border-radius:12px`, `padding:16px`). All 8 tests passed.

## What the commands do not prove

- These tests do not execute headless Chrome CDP layout inspection or overflow warning extraction. Task 4 tests CDP `EditableRegion` extraction and `'user-edit'` overflow warnings.
- These tests do not exercise `DeckStore` revision persistence or HTTP routes. Tasks 5 and 6 cover Host integration.
- `PptxFormatAdapter` does not yet implement `patch()` or visual preview extraction. Phase 1A relies on `PptxFormatAdapter.build()` from `SlideDocument`, and Phase 2 covers non-HTML preview extraction.
