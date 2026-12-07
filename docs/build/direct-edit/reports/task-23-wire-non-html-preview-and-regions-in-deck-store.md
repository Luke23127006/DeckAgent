# Task 23 Report: Wire non-HTML preview and regions in DeckStore

Read this file to review the execution results of Task 23 in Revision 4 (Phase 2B) of Direct Editing.

## Files changed

- `packages/presentation/deck/src/artifact-readback.ts`
- `packages/presentation/deck/src/deck-reads.ts`
- `packages/presentation/deck/src/artifact-store.ts`
- `packages/presentation/deck/src/deck-editing.ts`
- `packages/presentation/deck/tests/pptx-direct-editing.test.mjs`
- `docs/build/direct-edit/plan/README.md`
- `docs/build/direct-edit/plan/task-23-wire-non-html-preview-and-regions-in-deck-store.md`
- `docs/build/direct-edit/reports/README.md`
- `docs/build/direct-edit/reports/task-23-wire-non-html-preview-and-regions-in-deck-store.md`

## Commands run

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/pptx-direct-editing.test.mjs` (Step 2 red) | 1 | `DeckError: ARTIFACT_PREVIEW_UNAVAILABLE` from `ArtifactReadback.content` (`tests 1, pass 0, fail 1`) |
| `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/pptx-direct-editing.test.mjs packages/presentation/deck/tests/deck-editing.test.mjs` (Step 4 green) | 0 | All packages and `apps/web` built cleanly; `tests 4, pass 4, fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `Found 0 warnings and 0 errors.`, `check-source-language: 305 file(s) checked, 0 finding(s)`, `check-ui-style: 36 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check` (before formatting) | 1 | 3 Biome formatting diffs in `packages/presentation/deck/src/deck-editing.ts` |
| `corepack pnpm@11.28.5 format:check` (after formatting) | 0 | `format-layout: 0 finding(s)`, `Checked 377 files in 427ms. No fixes applied.` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `check-docs: 0 error(s)` |

## Stops and retries

- Retry 1 (Step 2 test setup): Replaced non-UUID `'artifact-init'` with `'artifact-00000000-0000-4000-8000-000000000001'` in `pptx-direct-editing.test.mjs` to satisfy `isManagedArtifactName`, after which Step 2 failed with `ARTIFACT_PREVIEW_UNAVAILABLE` as expected.
- Retry 2 (Step 4 Windows `t.after` cleanup): Closed `store` before `rmSync(dir)` in `pptx-direct-editing.test.mjs` so SQLite file handles are released before temp directory removal.
- Retry 3 (Step 4 `format:check`): Formatted `packages/presentation/deck/src/deck-editing.ts` with Biome and re-ran `build`, both test suites, `lint`, `format:check`, and `check:boundaries`.

## What the commands do not prove

- Browser stage and filmstrip rendering of `SlidePreviewPayload` with `kind: 'image'` and capability gating of `SlideFormatBar` / freeform grips are not wired yet (owned by Task 24).
- Host `createDeckStore` registration of `PptxFormatAdapter` and full Phase 2B HTTP + exit gate checks are not wired yet (owned by Task 25).
