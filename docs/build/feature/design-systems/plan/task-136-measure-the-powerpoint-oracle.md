# Task 136: Measure the PowerPoint oracle

Read this file to measure, capability by capability, if PowerPoint COM can be the oracle of the benchmark.

**Type:** Investigation

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/tests/fixtures/synthetic-pptx.mjs` (the exports `syntheticTheme`, `officeTheme`, `syntheticPptx`)

**Files:**
- Create: `scripts/design-benchmark/write-synthetic.mjs`
- Create: `scripts/design-benchmark/read-com.ps1`

**Interfaces:**
- Uses: `syntheticTheme`, `officeTheme`, `syntheticPptx(options): Promise<Uint8Array>` from `apps/host/tests/fixtures/synthetic-pptx.mjs`.
- Produces: the tables `Files`, `Oracle` and `Capabilities` in the report. The second pass of Revision 15 uses them.

**STOP when:** Step 3 finds a running PowerPoint process. Ask the user to close PowerPoint. This task always ends with STOP after the report. A failure of one file is a result, not a STOP.

**Forbidden:** Save a PPTX file in the repository. Close a PowerPoint window that the script did not open. Change production code or a test.

- [x] **Step 1: Write the deck writer**

Create `scripts/design-benchmark/write-synthetic.mjs`. It takes one argument, an output folder. `direct` is `{ text: 'Title 1', box: [609600, 457200, 10972800, 914400], run: { font: 'Arial', size: 3600, srgb: '3D5A80' } }`. It writes these files with `syntheticPptx`:

| File | Options |
| --- | --- |
| `p1-theme.pptx` | `{ slides: [{ title: { text: 'Title 1' }, body: { text: 'Body 1' } }] }` |
| `p2-master.pptx` | The options of `p1-theme.pptx` and `masterTitleColor: { srgb: 'C8553D' }` |
| `p3-layout.pptx` | The options of `p1-theme.pptx` and `layoutTitle: { box: [838200, 2743200, 10515600, 1371600], scheme: 'accent1' }` |
| `p4-direct.pptx` | `{ slides: [{ title: direct }] }` |
| `p5-office.pptx` | `{ theme: officeTheme, slides: [{ title: { text: 'Title 1', run: { font: 'Calibri Light', size: 4400, srgb: '0B2A4A' } }, body: { text: 'Body 1' } }] }` |
| `p6-order.pptx` | `{ slides: [{ title: { ...direct, text: 'Title 1' } }, { title: { ...direct, text: 'Title 2' } }], order: [2, 1] }` |
| `p7-picture.pptx` | `{ slides: [{ picture: { box: [0, 0, 12192000, 6858000] } }] }` |
| `p8-size.pptx` | `{ size: { cx: 9144000, cy: 6858000 }, slides: [{ title: direct }] }` |

- [x] **Step 2: Write the COM reader**

Create `scripts/design-benchmark/read-com.ps1` for Windows PowerShell 5.1. Parameter: `-Folder`. The script:

- Creates one `PowerPoint.Application` object. Puts all work in `try`, and calls `$app.Quit()` and `[System.Runtime.InteropServices.Marshal]::ReleaseComObject($app)` in `finally`.
- For each `.pptx` file: in its own `try`/`catch`, opens it with `$app.Presentations.Open($path, $true, $false, $false)`, reads it, closes it. A `catch` writes one item `{ file, error }` and goes to the next file.
- Writes `file`, `slideWidth` and `slideHeight` (`PageSetup`, points).
- For each slide in the order of `Slides(i)`, and each shape: `file`, `slide`, `name`, `type`, `left`, `top`, `width`, `height` (points). When `HasTextFrame` and `TextFrame.HasText` are true: `text`, and for each run of `TextFrame.TextRange.Runs()`: `font` (`Font.Name`), `size` (`Font.Size`), `color` (`Font.Color.RGB` as `RRGGBB`). The COM value is BGR: red is `$rgb -band 0xFF`, green is `($rgb -shr 8) -band 0xFF`, blue is `($rgb -shr 16) -band 0xFF`.
- Writes the result as one JSON array to standard output.

- [x] **Step 3: Run the measurement**

Run: `tasklist //FI "IMAGENAME eq POWERPNT.EXE" | grep -ci powerpnt`

Expected: `0`. PowerPoint uses one process for all windows, so the script must not attach to a session of the user.

Run: `O="$(mktemp -d "/c/Users/THIEN DUC/AppData/Local/Temp/design-oracle-XXXX")" && node scripts/design-benchmark/write-synthetic.mjs "$O" && powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/design-benchmark/read-com.ps1 -Folder "$(cygpath -w "$O")" > "$O/com.json"; echo "exit $? folder $O"`

Expected: `exit 0`, and `com.json` is a JSON array.

Write the table `Files` with the columns `File | Opened | Error`. When PowerPoint shows a repair message, write `repair` in `Error`.

- [x] **Step 4: Compare with the expected values**

Write the table `Oracle` with the columns `File | Shape | Property | Expected | COM | Match`. A box value, a font size or a slide size matches when the difference is 0.5 pt or less. A font, a colour or a text matches when the text is equal.

| File | Shape | Expected values |
| --- | --- | --- |
| `p1-theme.pptx` | Title | left 66, top 28.75, width 828, height 104.38, font `Georgia`, size 44, color `1F2A44` |
| `p1-theme.pptx` | Body | left 66, top 143.75, width 828, height 342.63, font `Verdana`, size 28, color `222222` |
| `p2-master.pptx` | Title | color `C8553D` |
| `p3-layout.pptx` | Title | top 216, height 108, color `0B6E4F` |
| `p4-direct.pptx` | Title | left 48, top 36, width 864, height 72, font `Arial`, size 36, color `3D5A80` |
| `p5-office.pptx` | Title | font `Calibri Light`, size 44, color `0B2A4A` |
| `p5-office.pptx` | Body | font `Calibri`, size 28, color `000000` |
| `p6-order.pptx` | Slide 1 title | text `Title 2` |
| `p7-picture.pptx` | Picture | type 13, left 0, top 0, width 960, height 540 |
| `p8-size.pptx` | Presentation | slideWidth 720, slideHeight 540 |

- [x] **Step 5: Write the capability verdicts**

Write the table `Capabilities` with the columns `Capability | Rows | Verdict`. The capabilities are `box`, `font`, `size`, `colour`, `slide order`, `picture`, `slide size`, `fill`, `stroke`, `corner radius`, `group`, `table`, `chart`, `background`, `colour transform`. Use this table for `Verdict`:

| Signal | Verdict |
| --- | --- |
| No row of `Oracle` measures the capability | `unverified` |
| A file of the capability did not open, or showed `repair` | `builder error`. Add the file to the report |
| Each row of the capability has `Match` yes | `oracle` |
| One row of the capability or more has `Match` no | `not an oracle`. Add the rows to the report |
| No row matches | Write `unknown` and add the reason to the report |

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. Include the tables `Files`, `Oracle` and `Capabilities`, and the folder path of Step 3.
