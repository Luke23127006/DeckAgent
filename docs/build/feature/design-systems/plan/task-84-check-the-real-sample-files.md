# Task 84: Check the real sample files

Read this file to learn the steps of Task 84, which measures the slide layout of the three decks of the user.

**Type:** Investigation

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/slide-layout.ts` (the function `slideLayoutFromSlides`)
- `apps/host/src/modules/design-systems/pptx-pictures.ts` (the function `readPptxStyle`)

**Files:** none

**Interfaces:**
- Uses: `readPptxStyle(bytes)` of `apps/host/lib/types/modules/design-systems/index.js` and `slideLayoutFromSlides(file, slides)` of `@deckagent/design`.

**STOP when:** Task protocol only. A criterion that fails is a result, not a STOP.

**Forbidden:** Copy, move or change a file of `C:/My Workspace/My Project/ttse/slide_output`. Put such a file or its text in the repository.

- [ ] **Step 1: Measure each deck**

Run `corepack pnpm@11.28.5 build`. Then, from the repository root, for each row of the table `Criteria`, run:

`node --input-type=module -e "import { readFile } from 'node:fs/promises'; import { readPptxStyle } from './apps/host/lib/types/modules/design-systems/index.js'; import { slideLayoutFromSlides } from '@deckagent/design'; const style = await readPptxStyle(new Uint8Array(await readFile(process.argv[1]))); console.log(JSON.stringify(slideLayoutFromSlides('deck.pptx', style.slides)))" '<path>'`

`<path>` is `C:/My Workspace/My Project/ttse/slide_output/` and the file of the row.

| File | Criterion |
| --- | --- |
| `content_deck/SEMH_presentation.pptx` | `cover.background` is `#1D262B`, `section.align` is `center`, `margin` is from 50 to 64, `chrome` has `page-number` at `bottom-right` and `deck-title` at `top-right` |
| `invig_deck/Invigilation_Scheduling.pptx` | `section.background` is `#1D262B`, `titleAlign` is `left`, `chrome` has `page-number` at `bottom-right` |
| `semh_demo.pptx` | The command exits with code 0 |

- [ ] **Step 2: Write the tables**

Write the table `Criteria` with the columns `File | Criterion | Result | Pass` and the table `Slide layouts` with the columns `File | margin | titleAlign | cover | section | chrome | lowContrast | pictures | sharedCorners`. Do not copy text of the decks other than colours.

- [ ] **Step 3: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
