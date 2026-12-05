# Task 1 Report: Generalize format and document edit contracts

Read this file to review the execution results of Task 1 for Direct Editing Revision 1.

## Files changed

- `packages/presentation/design/src/contracts.ts` — added `DeckFormat = 'html' | 'pptx'` and updated `Template['format']` and `DesignSnapshot['format']`.
- `packages/presentation/design/src/index.ts` — re-exported `DeckFormat`.
- `packages/contracts/src/brief.ts` — added `DeckFormat = 'html' | 'pptx'` on `DesignSnapshot['format']` to keep `apps/host/src/contract-sync.ts` compile-time parity passing.
- `packages/presentation/document/src/contracts.ts` — added `'user'` to `ContentOrigin['origin']`, reserved `styleOverrides` and `boxOverride` on `SlideNode`, added `FormatEditCapabilities`, `EditableRegion`, `LayoutWarning`, `SlidePreviewPayload`, `MarkedSlideRegion`, `SlideEditOperation`, `DeckEditOperation`, and optional `capabilities`/`patch` on `FormatAdapter`.
- `packages/presentation/document/src/edit.ts` — implemented pure `applySlideEditOperations` with unchanged provenance preservation and `'user'` provenance tagging.
- `packages/presentation/document/src/index.ts` — updated `decodeContentOrigins` and `decodeSlideDocument`, added `decodeEditableRegions` and `decodeLayoutWarnings`, and exported all new symbols.
- `packages/presentation/document/tests/slide-edit.test.mjs` — added unit tests for edit operations, provenance preservation, invalid targets, and region/warning decoders.

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `node --test packages/presentation/document/tests/slide-edit.test.mjs` (Red) | 1 | `SyntaxError: The requested module '../lib/index.js' does not provide an export named 'applySlideEditOperations'` |
| `corepack pnpm@11.28.5 build` | 0 | `tsc -b` and `scripts/build-workspace.mjs` succeeded across all packages and Vite (`340 modules transformed`). |
| `node --test packages/presentation/document/tests/slide-edit.test.mjs packages/presentation/document/tests/slide-document.test.mjs packages/presentation/design/tests/design-catalog.test.mjs` | 0 | `tests 8, pass 8, fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `oxlint`: 0 warnings, 0 errors (362 files). `check-source-language`: 245 files, 0 findings. |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `format-layout: 0 finding(s)`. Biome: 322 files checked, 0 errors. |
| `corepack pnpm@11.28.5 check:docs` | 0 | `check-docs: 391 file(s) checked, 0 error(s)` |

## STOP and retries

- Step 4 (`build`): first sandboxed run hit Windows `EPERM` writing `lib/tsconfig.tsbuildinfo`, so `build` ran outside the sandbox. First `tsc -b` failed on `TS18046` in `packages/presentation/document/src/index.ts` because `fail(...)` needed `return fail(...)` for TypeScript narrowing. Fixed and rebuilt cleanly.
- Step 4 (`format:check`): Biome flagged one wrapped line in `packages/presentation/document/src/index.ts`. Fixed and re-verified with exit code 0.

## What the commands do not prove

- Runtime HTTP decoding in `@deckagent/host-contracts` (covered in Task 2).
- HTML AST patching, CDP region extraction, `DeckStore` persistence, and Browser UI behavior (covered in Tasks 3 to 9).
