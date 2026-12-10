# Task 67: Check the real sample files

Read this file to learn the steps of Task 67, which measures the style summary and the frame of three decks of the user.

**Type:** Investigation

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/src/modules/design-systems/pptx-pictures.ts` (the function `readPptxStyle`)
- `packages/presentation/design/src/slide-frame.ts` (the function `slideFrameFromShapes`)

**Files:**
- None. The task reads the files of the user and changes no file of the repository.

**Interfaces:**
- Uses: `readPptxStyle(bytes: Uint8Array): Promise<PptxStyle>` from `apps/host/lib/types/modules/design-systems/index.js`, and `slideFrameFromShapes(files, textColour)` from `@deckagent/design`

**STOP when:** The step 3 is complete. Send the report. Do not change code to make a criterion pass.

**Forbidden:** Copy, move or change a file of `C:/My Workspace/My Project/ttse/slide_output`. Put a file of that folder, or a part of its text, in the repository.

| Name | Path | Text colour |
| --- | --- | --- |
| SEMH | `C:/My Workspace/My Project/ttse/slide_output/content_deck/SEMH_presentation.pptx` | `#111A1F` |
| Invigilation | `C:/My Workspace/My Project/ttse/slide_output/invig_deck/Invigilation_Scheduling.pptx` | `#111A1F` |
| Demo | `C:/My Workspace/My Project/ttse/slide_output/semh_demo.pptx` | `#2A3339` |

- [x] **Step 1: Build**

Run: `corepack pnpm@11.28.5 build`
Expected: exit code 0.

- [x] **Step 2: Measure each file**

For each row of the table, run this command with `<path>` and `<colour>` of the row:

```bash
node --input-type=module -e "
import { readFile } from 'node:fs/promises'
import { readPptxStyle } from './apps/host/lib/types/modules/design-systems/index.js'
import { slideFrameFromShapes } from '@deckagent/design'
const style = await readPptxStyle(new Uint8Array(await readFile(process.argv[1])))
const frame = slideFrameFromShapes([{ name: 'deck.pptx', slideCount: style.slideCount, shapes: style.shapes }], process.argv[2])
console.log(JSON.stringify({ slideCount: style.slideCount, shapeCount: style.shapes.length, summary: style.summary, frame }, null, 1))
" '<path>' '<colour>'
```

Expected: exit code 0 and one JSON object. When `@deckagent/design` cannot be found from the repository root, run the same command from `apps/host` with the import path `./lib/types/modules/design-systems/index.js`, and record this in the report.

- [x] **Step 3: Write the tables `Criteria` and `Frames`**

`Criteria` has the columns `File | Criterion | Result | Pass`. Use these criteria:

| File | Criterion |
| --- | --- |
| SEMH, Invigilation | The fonts line contains `Metropolis` |
| Demo | The fonts line contains `Segoe UI` |
| Each file | The first item of the text colours line is the text colour of the row |
| Each file | `slideCount` is larger than 20 |

`Frames` has the columns `File | Frame shapes | textShapes | lowContrast | overLimit | Each shape (kind, fill, box rounded to 2 decimals)`. Write `null` when `frame` is `null`.

- [x] **Step 4: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. Do not copy the text lines of the summary into the report, except the font names and the colour values.
