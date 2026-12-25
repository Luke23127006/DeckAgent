# Task 164 Report · Report layout coverage

Read this file to learn the result of Task 164, which shows each sample layout and each slide or page that the Host read.

## Result

The review has a list of the layouts, slides and pages of the sample files. Each row tells which layout of the draft it gave. The list follows the draft after an exclusion, and the saved report keeps it. The details of the review show it as `Sample layouts`.

## Files

- Create `apps/host/src/modules/design-systems/layout-coverage.ts`.
- Change in the same folder: `design-profile.ts` (`samplePattern`, `sampleLayouts`) and `design-systems.proposals.ts` (`HeldProposal`, `start`, `view`).
- Change in `packages/contracts/src/`: `design-system-validation.ts` (`layoutCoverageSchema`, `reviewSchema`) and `index.ts`.
- Change in `apps/web/src/`: `pages/design-systems/components/proposal-body.tsx` and `text.ts`.
- Change `apps/host/tests/design-system-creation.test.mjs` and `apps/web/tests/design-system-review.test.tsx`: one test in each.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: the Host test | 1 | `LAYOUT_COVERAGE_MISSING`, `# fail 1` |
| The case of a layout with two arrangements before its code | 1 | `# fail 1` |
| Step 5: the web test | 1 | `SAMPLE_LAYOUTS_MISSING` |
| `apps/host/tests/design-system-creation.test.mjs` and `packages/contracts/tests/design-system-setup.test.mjs` after the code | 0 | 33 tests, 33 pass |
| `test:web design-system-review.test.tsx` | 0 | 18 tests, 18 pass |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| `check:ui-style`, `test:ui-visual` | 0 | Pass |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| The file list of `test:design-systems`, one process for each file, at most three at one time | 0 | 229 tests, 229 pass, 0 fail, 0 todo |

## Check with real files

All slides of each deck of the owner use one PowerPoint layout. The table shows the rows for that layout.

| Deck | First plan | New rule |
| --- | --- | --- |
| `semh_demo.pptx`, 28 slides | One row, `Unmapped` | Two columns 2, table 5, cards 2, unmapped 19 |
| `SEMH_presentation.pptx`, 35 slides | One row, `Unmapped` | Table 7, two columns 7, cards 5, key figures 1, unmapped 15 |

## Deviations from the plan

I updated the task file with this decision.

| First decision | New decision | Reason |
| --- | --- | --- |
| A layout with two or more targets is `unmapped` | It gives one row for each target and one row for its other slides | The first decision shows no layout for a deck that gave three or four layouts to the draft |

## STOP and retries

One retry. The Host tests failed with `INVALID_RESPONSE` before the full build, because they use the built contracts package.

## Not proven

- The detector knows only rows of two to five text boxes. It does not find cover slides, section slides, pictures, charts or diagrams, so most slides are unmapped.
- A layout without slides gives a row. The two decks above have ten such rows each.
- I did not look at the list in a browser with a real reading. The web test checks its text.
