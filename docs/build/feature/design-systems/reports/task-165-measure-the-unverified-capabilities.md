# Task 165 Report · Measure the unverified capabilities

Read this file to learn which PPTX values PowerPoint COM gives correctly, as the measurement of Task 165 shows.

## Result

PowerPoint COM is an oracle for fills, strokes, corner radii, groups, tables, backgrounds and colour transforms. All 23 new values agree with the expected values. Charts stay `unverified`.

## Files

- Change `apps/host/tests/fixtures/synthetic-pptx.mjs`: `fill`, `tree`, `slide`, the comment of `syntheticPptx`, and four new builder functions.
- Change `scripts/design-benchmark/write-synthetic.mjs`: the decks `p9` to `p15`.
- Change `scripts/design-benchmark/read-com.ps1`: the new function `Add-Style` and one background row for each slide.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| `write-synthetic.mjs` before and after the change | 0 | `differ []` for `p1` to `p8` |
| `tasklist` before the measurement | 0 | `0` |
| `read-com.ps1` for the 15 decks | 0 | One JSON array in 5.4 s |
| `tasklist` after the measurement | 0 | `1` after 3 s, and no process at the next check |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| The file list of `test:design-systems`, one process for each file, at most three at one time | 0 | 237 tests, 237 pass, 0 fail, 0 todo |

The decks and `com.json` are in `C:/Users/THIEN DUC/AppData/Local/Temp/claude/s/342679031446/scratchpad/t165/after`. This folder is temporary.

## Files of the measurement

| File | Opened | Error |
| --- | --- | --- |
| `p1-theme.pptx` to `p8-size.pptx`, 8 files | yes | none |
| `p9-fill.pptx` | yes | none |
| `p10-stroke.pptx` | yes | none |
| `p11-radius.pptx` | yes | none |
| `p12-group.pptx` | yes | none |
| `p13-table.pptx` | yes | none |
| `p14-background.pptx` | yes | none |
| `p15-transform.pptx` | yes | none |

## Oracle

The 13 rows of Task 136 for `p1` to `p8` match again.

| File | Shape | Property | Expected | COM | Match |
| --- | --- | --- | --- | --- | --- |
| `p9-fill.pptx` | Shape 1 | left, top, width, height | 72, 72, 144, 72 | 72, 72, 144, 72 | yes |
| `p9-fill.pptx` | Shape 1 | fill | F2A541 | F2A541 | yes |
| `p9-fill.pptx` | Shape 2 | fill | C8553D | C8553D | yes |
| `p10-stroke.pptx` | Shape 1 | line weight, line color | 2, 3D5A80 | 2, 3D5A80 | yes |
| `p11-radius.pptx` | Shape 1 | adjustments | 0.25 | 0.25 | yes |
| `p12-group.pptx` | Group item 1 | left, top, width, height | 72, 72, 72, 72 | 72, 72, 72, 72 | yes |
| `p12-group.pptx` | Group item 1 | fill | 98C1D9 | 98C1D9 | yes |
| `p13-table.pptx` | Cell 1 | text, fill | A, EEF1F5 | A, EEF1F5 | yes |
| `p13-table.pptx` | Cell 2 | text, fill | B, 0B6E4F | B, 0B6E4F | yes |
| `p14-background.pptx` | Slide 1 | background, followMaster | 1F2A44, false | 1F2A44, false | yes |
| `p14-background.pptx` | Slide 2 | background | 0B6E4F | 0B6E4F | yes |
| `p15-transform.pptx` | Shape 1 | fill | 08533B | 08533B | yes |
| `p15-transform.pptx` | Shape 2 | fill | 2BEAAE | 2BEAAE | yes |

## Capabilities

| Capability | Rows | Verdict |
| --- | --- | --- |
| fill | `p9-fill.pptx` | `oracle` |
| stroke | `p10-stroke.pptx` | `oracle` |
| corner radius | `p11-radius.pptx` | `oracle` |
| group | `p12-group.pptx` | `oracle` |
| table | `p13-table.pptx` | `oracle` |
| background | `p14-background.pptx` | `oracle` |
| colour transform | `p15-transform.pptx` | `oracle` |
| chart | none | `unverified` |

## Deviations from the plan

None. I also changed the helper `tree`, because the background comes before the shape tree.

## STOP and retries

- One retry of the last `tasklist`. PowerPoint needs some seconds to end after `Quit`. It ended without help.
- The task ends with STOP. Revision 17 uses the table `Capabilities`.

## Not proven

- Each capability has one to three simple values. Gradients, pictures as fills, dashed lines, nested groups, rotated shapes, merged cells and table styles have no measurement.
- The colour transforms are only `lumMod` and `lumOff`. `tint`, `shade`, `alpha` and `satMod` have no measurement.
- `read-com.ps1` puts control characters in the JSON without an escape. A reader must accept or remove them.
