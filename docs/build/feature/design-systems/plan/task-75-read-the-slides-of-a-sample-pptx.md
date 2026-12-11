# Task 75: Read the slides of a sample PPTX

Read this file to learn the steps of Task 75, which reads the slides of a sample PPTX.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/src/modules/design-systems/pptx-pictures.ts` (the type `PptxStyle`, the functions `readPptxStyle`, `pxOf`, `slideSize`, `partNames`)
- `apps/host/src/modules/design-systems/brand-files.store.ts` (the type `StoredFile`, the method `pptxShapes`)
- `apps/host/tests/fixtures/sample-pptx.mjs`
- `apps/host/tests/pptx-styles.test.mjs`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/host/src/modules/design-systems/pptx-pictures.ts`, `apps/host/src/modules/design-systems/brand-files.store.ts`
- Change: `apps/host/tests/fixtures/sample-pptx.mjs`
- Change: `package.json` (the script `test:design-systems`)
- Test: `apps/host/tests/pptx-slides.test.mjs`

**Interfaces:**
- Uses: the types `PptxSlideFacts` and `PptxSlideText` of `@deckagent/design`.
- Produces: `PptxStyle.slides: readonly PptxSlideFacts[]` (empty when the file is not a PPTX). `BrandFileStore.pptxSlides(setupId: string): readonly { readonly name: string; readonly slides: readonly PptxSlideFacts[] }[]`, the ready files with a style in upload order. The fixture options `backgrounds` and `run.align`.

**STOP when:** Task protocol only

**Forbidden:** Task protocol only

## Rules

| Item | Rule |
| --- | --- |
| Order | The slides in the order of `ppt/slides/slideN.xml` by `N` |
| `background` | `p:cSld/p:bg/p:bgPr/a:solidFill/a:srgbClr/@val` as `#` and uppercase hex. Else `null` |
| `picture` | A `p:pic` of the slide with width and height at least 0.9 of the slide |
| `texts` | One item for each `p:sp` of the slide with an `a:xfrm` and at least one `a:r` with text. `text` is the `a:t` of all runs, with a space between paragraphs, trimmed. A shape with an empty `text` is not an item |
| Box | `a:xfrm` offset and extent divided by the slide size |
| `size` | `pxOf` of the `sz` of the first run with `sz`. `0` when no run has `sz` |
| `align` | The `algn` of the first `a:pPr`: `ctr` gives `center`, `r` gives `right`, each other value or no value gives `left` |
| `colour` | The `a:srgbClr` of the first run as `#` and uppercase hex. Else `null` |
| Fixture | `samplePptx` takes `backgrounds = []`: item `i` is 6 hex digits or `null`, and gives `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="..."/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` as the first child of `p:cSld` of slide `i + 1`. A run can have `align` (`l`, `ctr` or `r`), which gives `<a:pPr algn="..."/>` before the run |

- [x] **Step 1: Write the failing test**

```js
/**
 * Tests: the Host reads the background, the full pictures and the text boxes of each slide of a sample PPTX.
 * Environment: the built Host module in `lib/` and the sample PPTX of `fixtures/sample-pptx.mjs`.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/pptx-slides.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-099.k) and the rules table of
 * docs/build/feature/design-systems/plan/task-75-read-the-slides-of-a-sample-pptx.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { readPptxStyle } from '../lib/types/modules/design-systems/index.js'
import { samplePptx } from './fixtures/sample-pptx.mjs'

const bytes = Uint8Array.from([137, 80, 78, 71])
const run = (text, size, color, align) => ({ text, font: 'Metropolis', size, color, ...(align ? { align } : {}) })

test('Each slide gives its background, its full picture and its text boxes', async () => {
  const style = await readPptxStyle(
    await samplePptx({
      logo: bytes,
      other: bytes,
      slides: [[['other', 0, 0, 12192000, 6858000]], []],
      backgrounds: ['1d262b', null],
      slideShapes: [
        [['rect', 548640, 1371600, 5486400, 1714500, null, run('Smart Hub', 4000, 'FFFFFF', 'ctr')]],
        [
          ['rect', 548640, 457200, 10241280, 822960, null, run('Agenda', 3400, '111A1F')],
          ['rect', 10911840, 6400800, 731520, 274320, null, run('2', 1000, '33414A', 'r')],
        ],
      ],
    }),
  )
  assert.deepEqual(style.slides, [
    {
      background: '#1D262B',
      picture: true,
      texts: [{ text: 'Smart Hub', x: 0.045, y: 0.2, width: 0.45, height: 0.25, size: 53, align: 'center', colour: '#FFFFFF' }],
    },
    {
      background: null,
      picture: false,
      texts: [
        { text: 'Agenda', x: 0.045, y: 0.06666666666666667, width: 0.84, height: 0.12, size: 45, align: 'left', colour: '#111A1F' },
        { text: '2', x: 0.895, y: 0.9333333333333333, width: 0.06, height: 0.04, size: 13, align: 'right', colour: '#33414A' },
      ],
    },
  ])
})

test('A file that is not a PPTX gives no slides', async () => {
  assert.deepEqual((await readPptxStyle(Uint8Array.from([9, 9, 9]))).slides, [])
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/pptx-slides.test.mjs`
Expected: FAIL.

- [x] **Step 3: Implement the rules table of this task**

`BrandFileStore` keeps `slides` in `StoredFile.style`. Add `apps/host/tests/pptx-slides.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/pptx-slides.test.mjs apps/host/tests/pptx-styles.test.mjs && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. Each command exits with code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
