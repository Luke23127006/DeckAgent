# Task 65: Find the slide frame

Read this file to learn the steps of Task 65, which finds the slide frame in the shapes of the sample PPTX files.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/contracts.ts` (the types `FrameShape`, `PptxShape`, `PptxShapeFile`, `BrandSource`)
- `packages/presentation/design/src/brand-reading.ts` (the function `logoPlacementFromPictures`, as the pattern)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Create: `packages/presentation/design/src/slide-frame.ts`
- Change: `packages/presentation/design/src/contracts.ts` (add `SlideFrameReading`)
- Change: `packages/presentation/design/src/index.ts` (the export lists)
- Create: `packages/presentation/design/tests/slide-frame.test.mjs`
- Change: `package.json` (the script `test:design-systems`)

**Interfaces:**
- Uses: `FrameShape`, `PptxShape`, `PptxShapeFile` and `BrandSource` from `packages/presentation/design/src/contracts.ts`
- Produces:
  - `SlideFrameReading = { readonly frame: readonly FrameShape[]; readonly from: BrandSource; readonly textShapes: number; readonly lowContrast: number; readonly overLimit: number }`
  - `slideFrameFromShapes(files: readonly PptxShapeFile[], textColour: string): SlideFrameReading | null`, exported from `@deckagent/design`

**STOP when:** Task protocol only

**Forbidden:** Task protocol only

## Rules of `slideFrameFromShapes`

Read the files in the given order. Give the reading of the first file whose `frame` is not empty. When no file gives a shape, give `null`. For one file:

| Step | Rule |
| --- | --- |
| 1 | The key of a shape is its `kind`, `fill`, `text`, and `x`, `y`, `width`, `height` each rounded to 2 decimals (`Math.round(v * 100) / 100`) |
| 2 | A shape of `part: 'master'` with `text: false` is a candidate. Ignore other master shapes and each `part: 'layout'` shape |
| 3 | A key of `part: 'slide'` shapes repeats when the count of different slide `index` values that have it is 2 or more, and 2 × count ≥ `slideCount` |
| 4 | A repeated key with `text: true` adds 1 to `textShapes` and is not a candidate. Other repeated keys are candidates |
| 5 | Order: master candidates in their order, then the slide keys in the order of their first shape. Each key occurs one time. A slide key that has the key of a master candidate is not added again |
| 6 | A candidate whose `fill` has a WCAG 2 contrast ratio less than 4.5 with `textColour` adds 1 to `lowContrast` and is not taken |
| 7 | `frame` is the first 12 taken candidates, as `FrameShape` values of the first shape of each key, not rounded. `overLimit` is the count of the other taken candidates |
| 8 | `from` is `{ file: <name of the file>, location: 'slides' }` |

- [x] **Step 1: Write the failing test `packages/presentation/design/tests/slide-frame.test.mjs`**

```js
/**
 * Tests: the slide frame is the filled shapes that repeat on half of the slides of a sample PPTX, without text boxes
 * and without shapes that make the text hard to read.
 * Environment: the built package in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/slide-frame.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V9, FR-099.j) and the rules table of
 * docs/build/feature/design-systems/plan/task-65-find-the-slide-frame.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { slideFrameFromShapes } from '@deckagent/design'

const shape = (part, index, kind, x, y, width, height, fill, text = false) => ({
  part,
  index,
  kind,
  x,
  y,
  width,
  height,
  fill,
  text,
})
const band = shape('master', 1, 'rect', 0, 0, 1, 0.04, '#E6EFD6')
const circle = index => shape('slide', index, 'ellipse', index === 4 ? 0.834 : 0.83, -0.35, 0.33, 0.59, '#E8F6F8')
const dark = index => shape('slide', index, 'rect', 0.05, 0.05, 0.8, 0.07, '#0F6B57')
const label = index => shape('slide', index, 'rect', 0.65, 0.04, 0.3, 0.04, '#FFFFFF', true)
const once = shape('slide', 2, 'roundRect', 0.5, 0.5, 0.1, 0.1, '#F2C14E')

test('A dark shape behind the text and a repeated text box stay out of the frame', () => {
  const shapes = [band, ...[1, 2, 3, 4].flatMap(i => [dark(i), label(i)]), circle(1), circle(2), once, circle(4)]
  assert.deepEqual(slideFrameFromShapes([{ name: 'brand.pptx', slideCount: 4, shapes }], '#111A1F'), {
    frame: [
      { kind: 'rect', x: 0, y: 0, width: 1, height: 0.04, fill: '#E6EFD6' },
      { kind: 'ellipse', x: 0.83, y: -0.35, width: 0.33, height: 0.59, fill: '#E8F6F8' },
    ],
    from: { file: 'brand.pptx', location: 'slides' },
    textShapes: 1,
    lowContrast: 1,
    overLimit: 0,
  })
})

test('The frame comes from the first file that gives one', () => {
  const first = { name: 'a.pptx', slideCount: 4, shapes: [once, circle(1)] }
  const second = { name: 'b.pptx', slideCount: 2, shapes: [circle(1), circle(2)] }
  const reading = slideFrameFromShapes([first, second], '#111A1F')
  assert.deepEqual(reading.from, { file: 'b.pptx', location: 'slides' })
  assert.equal(reading.frame.length, 1)
})

test('A frame keeps 12 shapes and counts the others', () => {
  const shapes = Array.from({ length: 14 }, (_, n) => [1, 2].map(i => shape('slide', i, 'rect', n / 20, 0.9, 0.04, 0.04, '#E8F6F8'))).flat()
  const reading = slideFrameFromShapes([{ name: 'many.pptx', slideCount: 2, shapes }], '#111A1F')
  assert.equal(reading.frame.length, 12)
  assert.equal(reading.overLimit, 2)
})

test('No file, and a shape on one slide only, give no frame', () => {
  assert.equal(slideFrameFromShapes([], '#111A1F'), null)
  assert.equal(slideFrameFromShapes([{ name: 'one.pptx', slideCount: 1, shapes: [circle(1)] }], '#111A1F'), null)
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/slide-frame.test.mjs`
Expected: FAIL. The output contains `slideFrameFromShapes`.

- [x] **Step 3: Implement `slideFrameFromShapes` in `packages/presentation/design/src/slide-frame.ts`**

Obey the rules table of this task. The contrast ratio is `(L1 + 0.05) / (L2 + 0.05)` of the WCAG 2 relative luminance, where `L1` is the larger value. Add `SlideFrameReading` to `contracts.ts`, and export the function and the type from `index.ts`.

- [x] **Step 4: Add the test to `test:design-systems`**

Append ` packages/presentation/design/tests/slide-frame.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 5: Run the tests**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/slide-frame.test.mjs && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The `node --test` output contains `ℹ fail 0`. Each other command exits with code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
