# Task 165: Measure the unverified capabilities

Read this file to learn the steps of Task 165, which measures the Task 136 capabilities that have no COM verdict yet.

**Type:** Investigation

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/build/feature/design-systems/reports/task-136-measure-the-powerpoint-oracle.md` (the tables `Oracle` and `Capabilities`)
- `apps/host/tests/fixtures/synthetic-pptx.mjs` (`fill`, `slide`, `themePart`, `syntheticPptx`)
- `scripts/design-benchmark/write-synthetic.mjs` and `scripts/design-benchmark/read-com.ps1`

**Files:**
- Change: `apps/host/tests/fixtures/synthetic-pptx.mjs` (`fill`, `slide`, the comment of `syntheticPptx`)
- Change: `scripts/design-benchmark/write-synthetic.mjs` (add the decks `p9` to `p15`)
- Change: `scripts/design-benchmark/read-com.ps1` (add the values of Step 2)

**Interfaces:**
- Keep `syntheticPptx(options): Promise<Uint8Array>`. The decks `p1` to `p8` keep the same ZIP entries with the same contents. The ZIP time stamps can change, so do not compare the full bytes.
- Produces: the tables `Files`, `Oracle` and `Capabilities` in the report. Revision 17 uses them.

**STOP when:** Step 3 finds a running PowerPoint process. Ask the user to close PowerPoint. This task always ends with STOP after the report. A failure of one file is a result, not a STOP.

**Forbidden:** save a PPTX file in the repository. Close a PowerPoint window that the script did not open. Change production code. Measure charts: `chart` stays `unverified`.

- [x] **Step 1: Extend the builder and the deck writer**

Before a change, run: `B="$(mktemp -d "/c/Users/THIEN DUC/AppData/Local/Temp/design-before-XXXX")" && node scripts/design-benchmark/write-synthetic.mjs "$B"; echo "exit $? folder $B"`
Expected: `exit 0`. Keep the folder path. The next command uses it as `B`.

In `synthetic-pptx.mjs`, `fill` takes `lumMod` and `lumOff`. When one is a number, put `<a:lumMod val="..."/>` and then `<a:lumOff val="..."/>` inside the colour element. A slide takes four new options. Put their XML in the `p:spTree` after the title, the body and the picture, in this order. Use the `cNvPr` IDs of the table, because the title, the body and the picture use IDs below 10:

| Option | XML |
| --- | --- |
| `shapes: [{ prst, box, fill, line, adj }]` | For item `i` (from 0): `<p:sp><p:nvSpPr><p:cNvPr id="<10 + i>" name="Shape <i + 1>"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>`, then `transform(box)`, `<a:prstGeom prst="<prst>"><a:avLst>` with `<a:gd name="adj" fmla="val <adj>"/>` when `adj` is a number, `</a:avLst></a:prstGeom>`, then `fill(fill)`, then `<a:ln w="<width>"><a:solidFill><a:srgbClr val="<srgb>"/></a:solidFill></a:ln>` when `line` exists, then `</p:spPr></p:sp>` |
| `group: { box, child, shape }` | `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="20" name="Group 1"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x y/><a:ext cx cy/><a:chOff x y/><a:chExt cx cy/></a:xfrm></p:grpSpPr>`, with `a:off` and `a:ext` from `box` and `a:chOff` and `a:chExt` from `child`. Then the `p:sp` of `shape` as in the row `shapes`, with the ID 21 and the name `Shape in group`, then `</p:grpSp>` |
| `table: { box, cells: [{ text, srgb }] }` | `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="30" name="Table 1"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x y/><a:ext cx cy/></p:xfrm>` from `box`, then `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr/><a:tblGrid>` with one `<a:gridCol w="<box[2] / cells.length>"/>` for each cell, `</a:tblGrid><a:tr h="<box[3]>">`, for each cell `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t><text></a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="<srgb>"/></a:solidFill></a:tcPr></a:tc>`, then `</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>` |
| `background: { srgb } or { ref, scheme }` | `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="<srgb>"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`, or `<p:bg><p:bgRef idx="<ref>"><a:schemeClr val="<scheme>"/></p:bgRef></p:bg>`. Put `p:bg` as the first child of `p:cSld` |

In `write-synthetic.mjs`, add these decks. Each slide also has `{ title: { text: 'Title 1' } }`:

| File | Slide options |
| --- | --- |
| `p9-fill.pptx` | `shapes: [{ prst: 'rect', box: [914400, 914400, 1828800, 914400], fill: { srgb: 'F2A541' } }, { prst: 'rect', box: [914400, 2743200, 1828800, 914400], fill: { scheme: 'accent2' } }]` |
| `p10-stroke.pptx` | `shapes: [{ prst: 'rect', box: [914400, 914400, 1828800, 914400], fill: { srgb: 'FFFFFF' }, line: { width: 25400, srgb: '3D5A80' } }]` |
| `p11-radius.pptx` | `shapes: [{ prst: 'roundRect', box: [914400, 914400, 1828800, 914400], fill: { srgb: 'FFFFFF' }, adj: 25000 }]` |
| `p12-group.pptx` | `group: { box: [914400, 914400, 1828800, 1828800], child: [0, 0, 914400, 914400], shape: { prst: 'rect', box: [0, 0, 457200, 457200], fill: { srgb: '98C1D9' } } }` |
| `p13-table.pptx` | `table: { box: [914400, 914400, 3657600, 457200], cells: [{ text: 'A', srgb: 'EEF1F5' }, { text: 'B', srgb: '0B6E4F' }] }` |
| `p14-background.pptx` | Slide 1: `background: { srgb: '1F2A44' }`. Slide 2: `background: { ref: 1001, scheme: 'accent1' }` |
| `p15-transform.pptx` | `shapes: [{ prst: 'rect', box: [914400, 914400, 1828800, 914400], fill: { scheme: 'accent1', lumMod: 75000 } }, { prst: 'rect', box: [914400, 2743200, 1828800, 914400], fill: { scheme: 'accent1', lumMod: 60000, lumOff: 40000 } }]` |

Run: `B='<the folder path of the first command>' && A="$(mktemp -d "/c/Users/THIEN DUC/AppData/Local/Temp/design-after-XXXX")" && node scripts/design-benchmark/write-synthetic.mjs "$A" && python -I -c "import sys,os,zipfile as z;a,b=sys.argv[1:3];e=lambda f:[(n,f.read(n)) for n in sorted(f.namelist())];print('differ',[n for n in sorted(os.listdir(b)) if e(z.ZipFile(os.path.join(a,n)))!=e(z.ZipFile(os.path.join(b,n)))])" "$(cygpath -w "$A")" "$(cygpath -w "$B")"`
Expected: `differ []`.

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/pptx-inheritance.test.mjs apps/host/tests/pptx-styles.test.mjs && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check`
Expected: exit code 0 and `# fail 0`.

- [x] **Step 2: Extend the COM reader**

In `read-com.ps1`, add these values to the row of each shape. Use `ConvertTo-Hex` for each colour.

Office gives a true state as `-1` (`msoTrue`) and a mixed state as `-2`. Compare each state with `-eq -1`. Do not use the state as a Boolean.

- `fill`: `Fill.ForeColor.RGB` when `Fill.Visible -eq -1`, `Type` is not 6 and `HasTable` is not `-1`.
- `line`: `{ weight: Line.Weight, color: Line.ForeColor.RGB }` when `Line.Visible -eq -1`, with the same two exceptions.
- `adjustments`: `Adjustments.Item(1)` when `Type` is 1 (`msoAutoShape`) and `Adjustments.Count` is 1 or more.
- `items`: for `Type` 6, one item `{ left, top, width, height, fill }` for each shape of `GroupItems`.
- `cells`: when `HasTable -eq -1`, one item `{ text, fill }` for each cell of row 1, from `Table.Cell(1, c).Shape`.

For each slide, add one row `{ file, slide, background }` with `Background.Fill.ForeColor.RGB` and `followMaster` set to `($slide.FollowMasterBackground -eq -1)`, a JSON Boolean.

- [x] **Step 3: Run the measurement**

Run: `tasklist //FI "IMAGENAME eq POWERPNT.EXE" | grep -ci powerpnt`
Expected: `0`.

Run: `O="$(mktemp -d "/c/Users/THIEN DUC/AppData/Local/Temp/design-oracle-XXXX")" && node scripts/design-benchmark/write-synthetic.mjs "$O" && powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/design-benchmark/read-com.ps1 -Folder "$(cygpath -w "$O")" > "$O/com.json"; echo "exit $? folder $O"`
Expected: `exit 0`, and `com.json` is a JSON array.

Run: `tasklist //FI "IMAGENAME eq POWERPNT.EXE" | grep -ci powerpnt`
Expected: `0`.

Write the table `Files` with the columns `File | Opened | Error` for the 15 decks.

- [x] **Step 4: Compare with the expected values**

Write the table `Oracle` with the columns `File | Shape | Property | Expected | COM | Match`. A box value or a weight matches when the difference is 0.5 pt or less. A radius matches when the difference is 0.001 or less. A colour matches when each channel differs by 2 or less. A text matches when it is equal. The rows of `p1` to `p8` must match the Task 136 report again.

| File | Shape | Expected values |
| --- | --- | --- |
| `p9-fill.pptx` | first rectangle | left 72, top 72, width 144, height 72, fill `F2A541` |
| `p9-fill.pptx` | second rectangle | fill `C8553D` |
| `p10-stroke.pptx` | rectangle | line weight 2, line color `3D5A80` |
| `p11-radius.pptx` | rounded rectangle | adjustments 0.25 |
| `p12-group.pptx` | group item 1 | left 72, top 72, width 72, height 72, fill `98C1D9` |
| `p13-table.pptx` | cells | `A` with fill `EEF1F5`, `B` with fill `0B6E4F` |
| `p14-background.pptx` | slide 1 | background `1F2A44`, followMaster false |
| `p14-background.pptx` | slide 2 | background `0B6E4F` |
| `p15-transform.pptx` | first rectangle | fill `08533B` (HSL luminance of `0B6E4F` times 0.75) |
| `p15-transform.pptx` | second rectangle | fill `2BEAAE` (HSL luminance times 0.6, plus 0.4) |

- [x] **Step 5: Write the capability verdicts**

Write the table `Capabilities` with the columns `Capability | Rows | Verdict` for `fill`, `stroke`, `corner radius`, `group`, `table`, `background`, `colour transform` and `chart`. Use this table for `Verdict`:

| Signal | Verdict |
| --- | --- |
| No row of `Oracle` measures the capability | `unverified` |
| A file of the capability did not open, or showed `repair` | `builder error`. Add the file to the report |
| Each row of the capability has `Match` yes | `oracle` |
| One row of the capability or more has `Match` no | `not an oracle`. Add the rows and the COM values to the report |
| No row matches | Write `unknown` and add the reason to the report |

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. Include the tables `Files`, `Oracle` and `Capabilities`, and the folder path of Step 3.
