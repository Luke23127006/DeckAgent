# Task 151 Report · Retain sources across versions

Read this file to check the results of [Task 151](../plan/task-151-retain-sources-across-versions.md).

## Result

A value that does not change in a new version keeps its source, citation, method and inference status, also after a save and a database reopen. The Host reads the import report of a saved design system after the exact check of its ID and version. The draft keeps that report for its revisions, and the model never reads it. The first reading of the saved system takes the saved evidence for each unchanged value and each unchanged rule. Each later turn takes the evidence of the prior turn. A changed value keeps only its current evidence. The no-change check and the direct edits compare values, and a color compares in upper case. Claude executed this task in the foreground.

## Files

- Change `apps/host/src/modules/design-systems/design-evidence.ts`: add `sameThemeValue` and `inheritEvidence`.
- Change `apps/host/src/modules/design-systems/design-review.ts`: `retainEvidence` keeps the prior evidence of a value that equals the prior value, also on a model echo. The no-change check of `reviewProposal` compares the current and the starting theme.
- Change `apps/host/src/modules/design-systems/design-systems.proposals.ts`: `DesignSystemProposalsOptions.report`, `HeldProposal.originReport`, `inheritEvidence` on the first reading of a saved system, `inheritReview` in `view`, and the comparison of `sameThemeValue` for direct edits and edit markers.
- Change `apps/host/src/server.ts`: `createHostOptions` gives `report: id => runtime.designSystems.report(id)`.
- Change `apps/host/tests/design-system-creation.test.mjs`: inject the report reader, add FR-097.d to the header and add `unchanged citations survive another save and a database reopen`.
- Change `apps/host/tests/design-system-review-rules.test.mjs`: inject the report reader in `setup`.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: `corepack pnpm@11.28.5 build` and the named test | 1 | `# pass 0`, `# fail 1`, `# todo 0`. The test gives `code: 'ERR_ASSERTION'` |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| Step 4: the four test files | 0 | `# pass 48`, `# fail 0`, `# todo 1` |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | 184 pass, 0 fail, 7 todo |
| A manual run on the built Host: a file accent, a cited rule and a direct edit; a save; a start from the saved system with a model echo; a revision; a case-only edit | 0 | Each output is the expected one. The accent keeps `file.text`, the edit keeps `user.edit`, the rule keeps its citation, and the no-change check asks for a change |
| The same checks after the round 1 fixes | 0 | Step 4 `# pass 48`, `# fail 0`, `# todo 1`; suite 184 pass, 0 fail, 7 todo |
| `retainEvidence` on two rule lists with a repeated rule, a manual run on the built code | 0 | Each rule keeps the source of the same text at the same occurrence |
| The same checks after the round 2 fix | 0 | Step 4 `# pass 48`, `# fail 0`, `# todo 1`; suite 184 pass, 0 fail, 7 todo |
| A manual run on the built Host: a saved `user.edit` role changes in one turn and goes back in the next turn | 0 | The method is `user.words`, not the saved `user.edit` |
| `corepack pnpm@11.28.5 check:docs` | 0 | 0 errors |

## Decisions in the code

- A deck start and a built-in start have no report. A custom system without a report gives `null`, and the reading keeps its current evidence.
- `inheritEvidence` runs on the final reading of the first turn, after the citation checks, the assets and the scoped rules. `retainEvidence` runs on each later turn.
- A font role with a `font file` citation of this setup is a new selection, so it keeps the current evidence.
- `retainEvidence` restores the prior evidence of an unchanged value when the current source is not `words`. The words of the user stay the current evidence.
- `view` gives the saved method of each unchanged theme value when the source equals the saved source, the role has no edit in this draft, and the value never left the starting value in a turn of this draft. `HeldProposal.departed` keeps those roles. A saved `user.edit` stays `user.edit`, and the role does not go into `edited`.
- `view` adds the saved asset use rows of each asset that the proposal keeps with the same ID and role, when this setup has no row for that use. It adds the saved layout source rows of each field that equals the field of the start, only when the slide layout is `kept`. A field is `margin`, `titleAlign`, `cover`, `section`, or `chrome.` and the role of a chrome item.
- The logo placement keeps the existing `kept` indicator. This task does not restore the saved logo source.
- A rule keeps the saved citation of the same text at the same occurrence, in `inheritEvidence` and in `retainEvidence`. Its kind comes from the starting profile, as before.

## Review

Codex has no credits, so Gemini (agy, `gemini-4-hydrogen-xhigh`) reviews this task. The contract is fixed from round 1, and the rounds stop at three.

Round 1 found two defects. Claude fixed both:

1. The carry of layout source rows knew only `margin`, `titleAlign`, `cover` and `section`, so a `chrome.page-number` row was lost. Now a `chrome.` row stays when the chrome item of its role did not change.
2. `retainEvidence` found the prior source of a rule by its first occurrence, so the second copy of a repeated rule lost its citation. Now it uses the same occurrence, as `inheritEvidence` does.

Round 2 confirmed the round 1 fixes and found one defect: a role with a saved `user.edit` that changed in one turn and went back to the saved value in the next turn took the saved method again. Now the draft keeps the roles that left the starting value in any turn, and those roles take only the current method.

Round 3 found no defect and confirmed the fixes of rounds 1 and 2. Gemini gave `T151: SIGN-OFF`.

## STOP and retries

none

## Not proven

- No test covers the carry of asset use rows and layout source rows. Only a code review covers them.
- A start from an older version of a saved system reads the report of the current version, because the catalog lists only the current version.
