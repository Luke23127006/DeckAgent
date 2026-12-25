# Task 136 Report · Measure the PowerPoint oracle

Read this file to check the results of [Task 136](../plan/task-136-measure-the-powerpoint-oracle.md).

## Result

PowerPoint COM opened the 8 synthetic decks of the Task 135 builder without an error. Each measured value matches the expected value. COM is an oracle for boxes, fonts, font sizes, colours, slide order, pictures and slide size. The other capabilities have no measurement yet.

## Files

- Create `scripts/design-benchmark/write-synthetic.mjs` and `scripts/design-benchmark/read-com.ps1`.
- Update the task, this report and the two indexes.

## Checks

PowerPoint: `C:\Program Files\Microsoft Office\root\Office16\POWERPNT.EXE`. Node.js 22.19.0.

| Command | Exit | Result |
| --- | --- | --- |
| `tasklist //FI "IMAGENAME eq POWERPNT.EXE" \| grep -ci powerpnt` (before) | 1 | `0` |
| `node scripts/design-benchmark/write-synthetic.mjs "$O"` and `read-com.ps1 -Folder` | 0 | `com.json` is a JSON array of 21 items: 8 presentations and 13 shapes |
| `tasklist //FI "IMAGENAME eq POWERPNT.EXE" \| grep -ci powerpnt` (after) | 1 | `0` |
| `corepack pnpm@11.28.5 check:docs` | 0 | 0 errors |

Folder: `C:\Users\THIEN DUC\AppData\Local\Temp\design-oracle-xFgh`.

## Files table

| File | Opened | Error |
| --- | --- | --- |
| `p1-theme.pptx` | yes | none |
| `p2-master.pptx` | yes | none |
| `p3-layout.pptx` | yes | none |
| `p4-direct.pptx` | yes | none |
| `p5-office.pptx` | yes | none |
| `p6-order.pptx` | yes | none |
| `p7-picture.pptx` | yes | none |
| `p8-size.pptx` | yes | none |

## Oracle

The `COM` column rounds to 2 decimals. The raw values are in `com.json`, for example 104.375038 and 342.625031. Each difference is less than 0.5 pt.

| File | Shape | Property | Expected | COM | Match |
| --- | --- | --- | --- | --- | --- |
| `p1-theme.pptx` | Title | box | 66, 28.75, 828, 104.38 | 66, 28.75, 828, 104.38 | yes |
| `p1-theme.pptx` | Title | font, size, color | Georgia, 44, 1F2A44 | Georgia, 44, 1F2A44 | yes |
| `p1-theme.pptx` | Body | box | 66, 143.75, 828, 342.63 | 66, 143.75, 828, 342.63 | yes |
| `p1-theme.pptx` | Body | font, size, color | Verdana, 28, 222222 | Verdana, 28, 222222 | yes |
| `p2-master.pptx` | Title | color | C8553D | C8553D | yes |
| `p3-layout.pptx` | Title | top, height, color | 216, 108, 0B6E4F | 216, 108, 0B6E4F | yes |
| `p4-direct.pptx` | Title | box | 48, 36, 864, 72 | 48, 36, 864, 72 | yes |
| `p4-direct.pptx` | Title | font, size, color | Arial, 36, 3D5A80 | Arial, 36, 3D5A80 | yes |
| `p5-office.pptx` | Title | font, size, color | Calibri Light, 44, 0B2A4A | Calibri Light, 44, 0B2A4A | yes |
| `p5-office.pptx` | Body | font, size, color | Calibri, 28, 000000 | Calibri, 28, 000000 | yes |
| `p6-order.pptx` | Slide 1 title | text | Title 2 | Title 2 | yes |
| `p7-picture.pptx` | Picture | type, box | 13, 0, 0, 960, 540 | 13, 0, 0, 960, 540 | yes |
| `p8-size.pptx` | Presentation | slide size | 720, 540 | 720, 540 | yes |

## Capabilities

| Capability | Rows | Verdict |
| --- | --- | --- |
| box | p1, p3, p4, p7 | oracle |
| font | p1, p4, p5 | oracle |
| size | p1, p4, p5 | oracle |
| colour | p1, p2, p3, p4, p5 | oracle |
| slide order | p6 | oracle |
| picture | p7 | oracle |
| slide size | p8 | oracle |
| fill, stroke, corner radius, group, table, chart, background, colour transform | none | unverified |

## STOP and retries

None. The task ends with STOP after this report, as the task file says.

## Not proven

`Presentations.Open` without a window does not show a repair dialog. An exception did not occur, but a silent repair is not excluded. The Open XML SDK validation of Task 135 (8 decks, 0 errors) reduces this risk. The unverified capabilities need fixtures in Pass 2b.
