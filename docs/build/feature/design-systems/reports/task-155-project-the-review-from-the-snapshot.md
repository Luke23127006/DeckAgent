# Task 155 Report · Project the review from the snapshot

Read this file to learn the result of Task 155, which gives the review and the saved detail the cover and the content values of one snapshot.

## Result

Each proposed view and each custom item of the list has the optional field `preview`. It has the effective `cover` and `content` values of one snapshot of the draft: the theme, the assets, the frame and the slide layout. The Host computes it at each response. The payload and the report do not keep it.

## Files

- Change `packages/contracts/src/design-systems.ts`: add `DesignSlidePreview` and `DesignDraftPreview`, and `preview?` on `DesignSystemProposal` and `DesignSystemView`. `DesignImportReport` omits `preview`.
- Change `packages/contracts/src/index.ts`: export the two types.
- Change `packages/contracts/src/design-system-validation.ts`: add the strict `slidePreviewSchema` and `draftPreviewSchema`, and use `draftPreviewSchema.exactOptional()` in `designSystemViewSchema` and `proposalFields`. `reportSchema` omits `preview`.
- Change `apps/host/src/modules/design-systems/design-draft.ts`: add `draftPreview`.
- Change `apps/host/src/modules/design-systems/design-systems.proposals.ts`: `view` adds the preview of the current fields.
- Change `apps/host/src/modules/design-systems/design-systems.service.ts`: `list` adds the preview of each custom item, and `save` takes `preview` out of the report fields.
- Change `apps/host/tests/design-system-creation.test.mjs`: the header, the import of `designForLayout` and the test `review and saved detail use the same cover and content as the resolved design`.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: `corepack pnpm@11.28.5 build` and the named test | 1 | `# pass 0`, `# fail 1`, `# todo 0`. The test gives `code: 'ERR_ASSERTION'` at `assert.ok(p.preview)` |
| Step 5: the five test files | 0 | `# pass 62`, `# fail 0`, `# todo 0` |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | 189 pass, 0 fail, 6 todo |
| `packages/contracts/tests/*.test.mjs`, `e2e/deck-design-follow-up.test.mjs`, `e2e/local-foundation.test.mjs`, `e2e/pricing-slides.test.mjs` | 0 | `# pass 73`, `# fail 0` |
| `vitest run` of the four design system tests of `apps/web` | 0 | 4 files, 34 tests pass |
| `list` on a new database with a quick start, a manual run on the built code | 0 | The built-in item has no `preview`. The quick start has a preview with a null layout and no frame |
| `corepack pnpm@11.28.5 check:docs` | 0 | 0 errors |

## Decisions in the code

- `draftPreview` calls `draftSnapshot` one time, and `designForLayout` with `cover` and `title-body` on that snapshot. It copies only the four fields, with `[]` for no frame and `null` for no layout.
- `view` computes the preview after the review, also for a draft with questions. A `DesignError` gives no preview, and the review keeps its blocker. Each edit and each removal returns `view`, so they use the same path. `view` reads only the held fields, and never a preview.
- `list` computes the preview for each custom item after the read checks of Task 154. A built-in item has no preview.
- The save request has only the request ID, so no write request takes a preview. `save` takes `preview` out before it decodes the report, and `reportSchema` rejects it.

## Deviations from the plan

none

## Review

Gemini (`gemini-4-hydrogen-xhigh`) reviewed the task, because Codex has no credits. Round 1 found no defect against Step 3, Step 4 or the responses and writes, and gave `T155: SIGN-OFF`.

## STOP and retries

none

## Not proven

- The web page does not show `preview` yet. No task of Pass 2a changes the page.
- No test makes a review draft that `draftSnapshot` rejects, so no test shows a view without a preview.
