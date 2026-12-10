# Task 66: Read the shapes and the style of a sample PPTX

Read this file to learn the steps of Task 66, which reads the filled shapes and a style summary from each sample PPTX.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/src/modules/design-systems/pptx-pictures.ts`
- `apps/host/src/modules/design-systems/brand-files.store.ts` (the class `BrandFileStore`: the constructor, `upload`, `pptxPictures`, `readFiles`)
- `apps/host/src/modules/design-systems/design-systems.prompts.ts` (the reading prompt)
- `apps/host/tests/fixtures/sample-pptx.mjs`
- `apps/host/tests/design-system-files.test.mjs` (the fake parser and the function `upload`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/host/tests/fixtures/sample-pptx.mjs` (the function `samplePptx`)
- Change: `apps/host/src/modules/design-systems/pptx-pictures.ts`
- Change: `apps/host/src/modules/design-systems/brand-files.store.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.prompts.ts`
- Change: `apps/host/src/modules/design-systems/index.ts` (the exports)
- Change: `apps/host/src/server.ts` (the `new BrandFileStore(...)` call)
- Create: `apps/host/tests/pptx-styles.test.mjs`
- Change: `package.json` (the script `test:design-systems`)

**Interfaces:**
- Uses: `PptxShape`, `PptxShapeFile` from `@deckagent/design`
- Produces:
  - `PptxStyle = { readonly slideCount: number; readonly shapes: readonly PptxShape[]; readonly summary: string | null }` and `readPptxStyle(bytes: Uint8Array): Promise<PptxStyle>` in `pptx-pictures.ts`, exported from the module index
  - The third constructor parameter of `BrandFileStore`: `readStyle: (bytes: Uint8Array) => Promise<PptxStyle> = async () => ({ slideCount: 0, shapes: [], summary: null })`
  - `BrandFileStore.pptxShapes(setupId: string): readonly PptxShapeFile[]`: the ready `.pptx` files in upload order, each `{ name, slideCount, shapes }`
  - `samplePptx({ ..., masterShapes = [], slideShapes = [] })`. A shape is `[prst, x, y, cx, cy, fill, run]` in EMU. `fill` is 6 hex digits or `null`. `run` is `{ text, font, size, color }` or absent. `size` is in hundredths of a point

**STOP when:** Task protocol only

**Forbidden:** Read the theme part (`ppt/theme/`) of a PPTX.

## Rules of `readPptxStyle`

| Item | Rule |
| --- | --- |
| `slideCount` | The count of `ppt/slides/slideN.xml` parts |
| `shapes` | Each top-level `p:sp` of each master, layout and slide, in the order of `readPptxPictures`, with `a:off` and `a:ext`, a `p:spPr/a:prstGeom/@prst` of `rect`, `roundRect` or `ellipse`, and a `p:spPr/a:solidFill/a:srgbClr/@val`. The box is in fractions of `p:sldSz`. `fill` is `#` and the uppercase value. `text` is `true` when an `a:t` of the shape has a character that is not a space. Ignore groups (`p:grpSp`) and shapes with `a:schemeClr` |
| Count scope | Only slide parts. Only top-level `p:sp` |
| Fonts line | `Fonts by size in px of a slide 1280 px wide, as the count of text runs: ` and the items `<font> <size> px: <count>`, joined by `; `. A run is an `a:r` with `a:rPr/@sz`. `<font>` is `a:rPr/a:latin/@typeface`, or `theme font` when it is absent. `<size>` is `round(sz / 100 × 12700 × 1280 / slide width in EMU)` |
| Text colours line | `Text colours, as the count of text runs: ` and the items `#<RRGGBB>: <count>`. A run counts when it has `a:rPr/a:solidFill/a:srgbClr/@val`. Do not count the runs of a slide that has a top-level `p:pic` with width 0.9 or more and height 0.9 or more of the slide |
| Shape fill colours line | `Shape fill colours, as the count of shapes: ` and the items `#<RRGGBB>: <count>`, from the `shapes` of the slides |
| Order and limit | Each line: count from large to small, then the order of the first appearance. At most 8 items. Leave out a line without items |
| `summary` | The lines joined by `\n`, in the order fonts, text colours, shape fill colours. `null` when no line has items |
| A file that cannot be read | `{ slideCount: 0, shapes: [], summary: null }` |

In `BrandFileStore.upload`, for a ready `.pptx` file, call `readStyle` after `readPictures`. Keep `shapes` and `slideCount` with the file. When `summary` is not `null`, put the part `{ label: 'style summary', text: summary }` before the other parts. A rejected file keeps no shapes.

- [x] **Step 1: Extend `samplePptx` in `apps/host/tests/fixtures/sample-pptx.mjs`**

Add the options `masterShapes = []` (shapes of the master) and `slideShapes = []` (item `i` has the shapes of slide `i + 1`). Each shape becomes a top-level `p:sp` after the pictures, with `p:nvSpPr`, `p:spPr` with `a:xfrm`, `a:prstGeom` and, when `fill` is not `null`, `a:solidFill/a:srgbClr`. When `run` is present, add `p:txBody` with one `a:r`: `a:rPr` with `sz`, `a:solidFill/a:srgbClr` and `a:latin`, and `a:t`. Change the top comment to tell the new options. Keep each existing output the same.

- [x] **Step 2: Write the failing test `apps/host/tests/pptx-styles.test.mjs`**

```js
/**
 * Tests: the Host reads the filled shapes and a style summary of a sample PPTX, and the brand file store gives them.
 * Environment: the built Host module in `lib/`, the sample PPTX of `fixtures/sample-pptx.mjs` and a fake parser.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/pptx-styles.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-099.i, FR-099.j) and the rules table of
 * docs/build/feature/design-systems/plan/task-66-read-the-shapes-and-the-style-of-a-sample-pptx.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { BrandFileStore, readPptxStyle } from '../lib/types/modules/design-systems/index.js'
import { samplePptx } from './fixtures/sample-pptx.mjs'

const bytes = Uint8Array.from([1, 2, 3, 4])
const circle = ['ellipse', 10119360, -2400300, 4023360, 4046220, 'e8f6f8']
const title = { text: 'Title one', font: 'Metropolis Semi Bold', size: 3200, color: '111A1F' }
const body = { text: 'Body', font: 'Metropolis', size: 1600, color: '111A1F' }
const part = { text: 'PART 1', font: 'Metropolis Semi Bold', size: 4600, color: 'FFFFFF' }

const sample = () =>
  samplePptx({
    logo: bytes,
    other: bytes,
    slides: [[], [['other', 0, 0, 12192000, 6858000]]],
    masterShapes: [['rect', 0, 0, 12192000, 274320, 'E6EFD6']],
    slideShapes: [
      [circle, ['rect', 609600, 342900, 9753600, 480060, 'FFFFFF', title], ['rect', 609600, 1371600, 5000000, 1000000, null, body]],
      [circle, ['rect', 609600, 2000000, 9753600, 900000, null, part]],
    ],
  })

test('The shapes have their box as fractions, and the summary counts fonts, text colours and fills', async () => {
  const style = await readPptxStyle(await sample())
  assert.equal(style.slideCount, 2)
  assert.deepEqual(style.shapes, [
    { part: 'master', index: 1, kind: 'rect', x: 0, y: 0, width: 1, height: 274320 / 6858000, fill: '#E6EFD6', text: false },
    {
      part: 'slide',
      index: 1,
      kind: 'ellipse',
      x: 10119360 / 12192000,
      y: -2400300 / 6858000,
      width: 4023360 / 12192000,
      height: 4046220 / 6858000,
      fill: '#E8F6F8',
      text: false,
    },
    {
      part: 'slide',
      index: 1,
      kind: 'rect',
      x: 609600 / 12192000,
      y: 342900 / 6858000,
      width: 9753600 / 12192000,
      height: 480060 / 6858000,
      fill: '#FFFFFF',
      text: true,
    },
    { part: 'slide', index: 2, kind: 'ellipse', fill: '#E8F6F8', text: false, x: 10119360 / 12192000, y: -2400300 / 6858000, width: 4023360 / 12192000, height: 4046220 / 6858000 },
  ])
  assert.equal(
    style.summary,
    [
      'Fonts by size in px of a slide 1280 px wide, as the count of text runs: Metropolis Semi Bold 43 px: 1; Metropolis 21 px: 1; Metropolis Semi Bold 61 px: 1',
      'Text colours, as the count of text runs: #111A1F: 2',
      'Shape fill colours, as the count of shapes: #E8F6F8: 2; #FFFFFF: 1',
    ].join('\n'),
  )
})

test('A PPTX without styled runs and fills has no summary, and bytes that are not a PPTX give nothing', async () => {
  assert.deepEqual(await readPptxStyle(await samplePptx({ logo: bytes, other: bytes })), {
    slideCount: 1,
    shapes: [],
    summary: null,
  })
  assert.deepEqual(await readPptxStyle(Uint8Array.from([9, 9, 9])), { slideCount: 0, shapes: [], summary: null })
})

test('The store puts the summary first and gives the shapes of each ready PPTX', async () => {
  const parser = { parse: async () => ({ parts: [{ type: 'text', text: 'Slide text', location: { kind: 'slide', slide: 1 } }] }) }
  const store = new BrandFileStore(parser, async () => [], readPptxStyle)
  const file = await sample()
  await store.upload({
    sessionId: 'setup-s',
    name: 'brand.pptx',
    expectedRevision: 0,
    bytes: (async function* () {
      yield file
    })(),
    signal: new AbortController().signal,
  })
  const [read] = store.readFiles('setup-s')
  assert.deepEqual(read.parts.map(item => item.label), ['style summary', 'slide 1'])
  const [shapes] = store.pptxShapes('setup-s')
  assert.equal(shapes.name, 'brand.pptx')
  assert.equal(shapes.slideCount, 2)
  assert.equal(shapes.shapes.length, 4)
})
```

- [x] **Step 3: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/pptx-styles.test.mjs`
Expected: FAIL. The output contains `readPptxStyle`.

- [x] **Step 4: Implement `readPptxStyle`, the store change and the wiring**

Obey the rules table of this task. In `apps/host/src/server.ts`, pass `readPptxStyle` as the third argument of `new BrandFileStore`.

- [x] **Step 5: Add one line to the reading prompt in `design-systems.prompts.ts`**

Add this line after the line about the file parts:

`A part with the label style summary counts the fonts, the sizes and the colours on the slides of a .pptx file. Take theme values from it like from other text: the font of the largest size that is used often for font.heading, the font that is used most for font.body, the text colour that is used most for color.text, and a strong colour that is used often for color.accent. The source of such a value is the file with the location style summary. A font in the summary without a font file goes to the fonts that are not used. The words of the user come first.`

- [x] **Step 6: Add the test to `test:design-systems`**

Append ` apps/host/tests/pptx-styles.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 7: Run the tests**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/pptx-styles.test.mjs apps/host/tests/pptx-pictures.test.mjs apps/host/tests/design-system-files.test.mjs && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The first `node --test` output contains `ℹ fail 0`. `test:design-systems` has the fail count of the report of Task 63. Each other command exits with code 0.

- [x] **Step 8: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
