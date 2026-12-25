# Task 153 Report · Check the final draft

Read this file to learn the result of Task 153, which checks the entire draft after each edit and the exact data of the save.

## Result

Each returned draft gets a review from its current fields, and the review checks the entire draft. A save places the logo first and then checks the exact data that it writes. A stale review, a wrong citation or a frame that is hard to read blocks the save before any write.

## Files

- Create `apps/host/src/modules/design-systems/design-draft.ts`: `DraftFields`, `draftDefinition`, `draftSnapshot` and `placeLogo`.
- Change `apps/host/src/modules/design-systems/design-review.ts`: `checkDesign` checks the draft snapshot, the layouts of the review, the effective frame of each slide kind and the logo corner. Add `checkFinal`. `reviewProposal` gives its layout lists to `checkDesign` and does not check the required layouts again.
- Change `apps/host/src/modules/design-systems/design-systems.service.ts`: `save` uses `placeLogo`, `checkFinal` and `draftDefinition`.
- Change `apps/host/tests/design-system-creation.test.mjs`: the header, the font citation checks and the test `review checks frame contrast again after a text edit and after frame removal`.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: `corepack pnpm@11.28.5 build` and the two named tests | 1 | `# pass 0`, `# fail 2`, `# todo 0`. Each test gives `code: 'ERR_ASSERTION'` |
| Step 6: the three test files | 0 | `# pass 45`, `# fail 0`, `# todo 0` |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | 187 pass, 0 fail, 6 todo |
| `checkDesign` on 12 drafts, a manual run on the built code | 0 | An opaque black frame blocks and a black frame with opacity 0.1 does not. A fill of `null` blocks nothing. A cover gradient end of `#777777` makes the same frame block. A frame of the section style is checked. A logo in a chrome corner, an excluded layout, a missing required layout and an invalid color block |
| The same checks after the round 1 fix | 0 | Step 6 `# pass 45`, `# fail 0`, `# todo 0`; suite 187 pass, 0 fail, 6 todo |
| `checkFinal` on a review with a stale logo corner blocker, a manual run | 0 | A new corner clears the blocker and keeps the other blocker. The chrome corner blocks with a review that has no blocker |
| `corepack pnpm@11.28.5 check:docs` | 0 | 0 errors |

## Decisions in the code

- `view` already gives each reading, revision, edit and removal a new review from the current fields. The task keeps this path.
- The frame check uses `designForLayout` for `title-body`, `cover` and `section`. A closing slide uses the cover style, so it needs no other check. The text color of each layout and each background end, with the gradient end, are compared with the blended fill.
- `checkFinal` computes the blockers of the draft again from the placed draft, and it does not use these blockers from the review. It adds the other blockers of the report, `Answer the open conflicts.`, `Answer the open questions.`, `Check the sources of the rules.` and `Check the source of <role>.` to the checks of the draft. The save gives `DESIGN_PROPOSAL_CONFLICT` for each of them.
- A `words` source has a citation only when a font asset has the role, the citation names this font with `font file`, and `report.review.fileUses` has the row `{ file, use: role, source: 'words' }`.
- `placeLogo` changes nothing when the placement is null or the same. A new placement sets `logoPlacementFrom` to `words` and `logoPlacementFile` to null.

## Deviations from the plan

- Step 5 says "Include existing review blockers". `checkFinal` includes them, except the blockers that `checkDesign` gives from the draft alone (`DRAFT_BLOCKERS`). The save computes these again from the placed draft, because the final logo placement can resolve one. Round 1 of the review found this case.

## Review

Gemini (`gemini-4-hydrogen-xhigh`) reviewed the task, because Codex has no credits.

Round 1 found one defect. A review with the blocker `Move the logo to another corner.` blocked a save that placed the logo in another corner. Claude fixed it: the save computes the blockers of the draft again and does not use the old ones from the review.

Round 2 confirmed the fix, found no new defect and gave `T153: SIGN-OFF`.

## STOP and retries

none

## Not proven

- No web test shows the message of a save that a logo corner in a chrome corner blocks. The save gives `DESIGN_PROPOSAL_CONFLICT`.
- No test renders a deck from a saved draft with a blended frame. The check uses the same snapshot functions as the renderer.
