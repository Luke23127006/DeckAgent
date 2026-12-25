# Task 145 Report · Combine layouts from all presentations

Read this file to check the results of [Task 145](../plan/task-145-combine-layouts-from-all-presentations.md).

## Result

The proposal reads the slide layout of each sample PPTX and votes for each field: `margin`, `titleAlign`, `cover`, `section` and each chrome role. Each deck gives one vote. For equal counts, the first file in name order wins. `review.layoutSources` has one row for each winning field. The aspect ratio is the characteristic `geometry.aspect-ratio` with the provenance of the winning file. Claude executed this task in the foreground, because the Codex run in the background stopped for low memory.

## Files

- Create `apps/host/src/modules/design-systems/sample-layouts.ts`: `LayoutSource`, `sortedSamples` and `sampleLayouts`.
- Change `apps/host/src/modules/design-systems/design-systems.proposals.ts`: remove `firstSlideLayout`; add `combinedSlideLayout` and `withCharacteristic`; `sources` on `ProposalSlideLayout`; samples in sorted order for the profile; `review.layoutSources` in `view`. `removeSlideLayout` writes a layout without `sources`.
- Change `packages/contracts/src/design-system-validation.ts`: `brandSourceSchema` before `reviewSchema`, and `layoutSources` in `reviewSchema`.
- Change `apps/host/tests/design-system-creation.test.mjs`: the header and one new test.

## Difference from the interface

`sampleLayouts` also returns `sharedCorners: BrandSource[]`. The task records `SHARED_CORNER_REASON` with the source of the losing role, and the interface had no field for it. `sortedSamples` is an extra export, so that the profile and the votes use the same order.

## Checks

Git Bash, Node.js 22.19.0.

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: `node --test --test-reporter=tap --test-name-pattern='^two decks supply separate' apps/host/tests/design-system-creation.test.mjs` | 1 | `code: 'ERR_ASSERTION'`, `# fail 1`, `# todo 0` |
| `corepack pnpm@11.28.5 build` (first run) | 2 | Two `TS2322` errors for the mutable layout object. Claude used a mapped type of `SlideLayout` |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| Step 5: `node --test --test-reporter=tap apps/host/tests/design-system-creation.test.mjs apps/host/tests/design-characteristics.test.mjs e2e/design-system-slide-layout.test.mjs e2e/design-system-frame.test.mjs` | 0 | `# pass 26`, `# fail 0` |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | 167 pass, 17 todo, 2 fail. Each failure is `EBUSY` in a `Temp` cleanup in `apps/host/tests/brand-font-renderer.test.mjs` and `apps/host/tests/brand-logo-renderer.test.mjs` |
| The two files alone | 0 | Each file passed in its first run alone |
| `corepack pnpm@11.28.5 check:docs` | 0 | 0 errors |

## Review

Codex reviewed the change read-only and accepted the extra `sharedCorners` field: SIGN-OFF.

## STOP and retries

None. The characteristics stayed far below 500 items.

## Not proven

The test uses two decks with one title shape on each slide. Chrome votes, a shared corner and the logo corner have no new test. A revision reuses the combined layout and does not read the decks again.
