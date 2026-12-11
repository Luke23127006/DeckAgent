# Task 74: Find the slide layout

Read this file to learn the steps of Task 74, which finds the slide layout in the facts of the slides of a sample PPTX.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/slide-frame.ts` (the function `slideFrameFromShapes` and its contrast helper)
- `packages/presentation/design/src/contracts.ts` (the types `SlideFrameReading`, `SlideLayout`, `BrandSource`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Create: `packages/presentation/design/src/slide-layout.ts`
- Change: `packages/presentation/design/src/contracts.ts`, `packages/presentation/design/src/index.ts`
- Change: `package.json` (the script `test:design-systems`)
- Test: `packages/presentation/design/tests/slide-layout.test.mjs`

**Interfaces:**
- Uses: the types `SlideLayout`, `SlideKindStyle`, `ChromeItem`, `BrandSource` of `@deckagent/design`.
- Produces in `@deckagent/design`: `PptxSlideText = { text: string; x: number; y: number; width: number; height: number; size: number; align: 'left' | 'center' | 'right'; colour: string | null }` (box in fractions of the slide, size in px of a 1280 px slide). `PptxSlideFacts = { background: string | null; picture: boolean; texts: readonly PptxSlideText[] }`. `SlideLayoutReading = { slideLayout: SlideLayout; from: BrandSource; lowContrast: number; pictures: number; sharedCorners: number }`. `slideLayoutFromSlides(file: string, slides: readonly PptxSlideFacts[]): SlideLayoutReading | null`.

**STOP when:** Task protocol only

**Forbidden:** Task protocol only

## Rules

Slide `k` is the slide at index `k - 1`. `n` is the slide count.

| Item | Rule |
| --- | --- |
| Title of a slide | The text with the largest `size`. On a tie, the first text |
| Content background `B` | The most common non-null `background` of slides 2 to `n`. On a tie, the first. `null` when no slide has one |
| Plain slide | A slide whose `background` is `null` or `B` |
| No result | `null` when `n < 3` or fewer than 2 of slides 2 to `n` are plain |
| Alignment | `right` counts as `left` |
| `titleAlign` | The most common alignment of the titles of the plain slides 2 to `n`. On a tie, `left` |
| `margin` | The median of `title.x × 1280` of the plain slides 2 to `n` (the lower middle for an even count), rounded, then limited to 24 to 96 |
| `cover` | Slide 1 when it is not plain or its title alignment is not `titleAlign`. Style: `background` = its background, else `B`, else `#FFFFFF`. `text` = the title colour. `align` = the title alignment. `frame` = slide 1 is plain. No cover when the title colour is `null` |
| `section` | The slides 2 to `n` that are not plain. Group them by background, title colour and title alignment, and take the largest group (on a tie, the first). Style from the group, `frame: false`. No section when there is no such slide or the title colour is `null` |
| Contrast | A cover or section style with a contrast below 4.5 between `text` and `background` is not kept. `lowContrast` counts these styles |
| `pictures` | The count of the slides with `picture: true` among slide 1 of a kept cover and the slides of the group of a kept section |
| Band text | A text that is not the title of its slide, with `y + height <= 0.12` or `y >= 0.88` |
| Corner of a text | `top` when `y + height / 2 < 0.5`, else `bottom`. `left` when `x + width / 2 < 0.5`, else `right` |
| `page-number` | A band text equal to the slide number `k` as digits. A role when the count of such slides among slides 2 to `n` is at least half of `n - 1`. The corner of the first one |
| `deck-title` | A band text that is not only digits and has the same text on at least half of slides 2 to `n`. The corner of the first one |
| `section-title` | A band text that contains the title of the last section slide at or before its slide (the match ignores case). A role when the count of such slides is at least half of the slides from the first section slide to `n` |
| `chrome` | The roles in the order `page-number`, `deck-title`, `section-title`. A role at a corner that an earlier role took is not kept, and `sharedCorners` counts it. When the reading keeps no role, there is no `chrome` key |
| `from` | `{ file, location: 'slides' }` |

- [x] **Step 1: Write the failing test**

```js
/**
 * Tests: the slide layout of a sample deck: cover and section styles, margin, title alignment and chrome corners.
 * Environment: the built design package in `lib/`. No fake. The slide facts are literals.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/slide-layout.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V10, FR-099.k) and the rules table of
 * docs/build/feature/design-systems/plan/task-74-find-the-slide-layout.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { slideLayoutFromSlides } from '@deckagent/design'

const text = (value, x, y, size, align, colour = '#111A1F', width = 0.3, height = 0.04) => ({
  text: value, x, y, width, height, size, align, colour,
})
const sections = { 4: 'Requirements', 8: 'Use Cases' }
const deck = (sectionColour = '#FFFFFF') =>
  Array.from({ length: 10 }, (_, index) => {
    const k = index + 1
    if (k === 1)
      return { background: '#1D262B', picture: false, texts: [text('Smart Hub', 0.045, 0.2, 53, 'left', '#FFFFFF', 0.46, 0.25)] }
    const last = Object.keys(sections).map(Number).filter(s => s <= k).at(-1)
    const band = [text('Smart Hub', 0.655, 0.043, 15, 'right'), text(String(k), 0.895, 0.933, 13, 'right', '#33414A', 0.06)]
    if (last) band.push(text(`${last === 4 ? 1 : 2}. ${sections[last]}`, 0.045, 0.933, 13, 'left', '#33414A', 0.45))
    if (sections[k])
      return { background: '#1D262B', picture: k === 4, texts: [...band, text(sections[k], 0.075, 0.34, 61, 'center', sectionColour, 0.85, 0.17)] }
    return { background: '#FFFFFF', picture: false, texts: [text(`Title ${k}`, 0.045, 0.067, 45, 'left', '#111A1F', 0.84, 0.12), ...band] }
  })

test('A deck gives the cover and section styles, the margin, the title alignment and the chrome', () => {
  assert.deepEqual(slideLayoutFromSlides('brand.pptx', deck()), {
    slideLayout: {
      margin: 58,
      titleAlign: 'left',
      cover: { background: '#1D262B', text: '#FFFFFF', align: 'left', frame: false },
      section: { background: '#1D262B', text: '#FFFFFF', align: 'center', frame: false },
      chrome: [
        { role: 'page-number', corner: 'bottom-right' },
        { role: 'deck-title', corner: 'top-right' },
        { role: 'section-title', corner: 'bottom-left' },
      ],
    },
    from: { file: 'brand.pptx', location: 'slides' },
    lowContrast: 0,
    pictures: 1,
    sharedCorners: 0,
  })
})

test('A section style with low contrast is not kept, and a short deck gives no slide layout', () => {
  const reading = slideLayoutFromSlides('brand.pptx', deck('#1F2A30'))
  assert.equal(Object.hasOwn(reading.slideLayout, 'section'), false)
  assert.equal(reading.lowContrast, 1)
  assert.equal(reading.pictures, 0)
  assert.equal(slideLayoutFromSlides('brand.pptx', deck().slice(0, 2)), null)
})

test('Two roles at one corner keep the first role', () => {
  const slides = deck().map((slide, index) =>
    index === 0 ? slide : { ...slide, texts: slide.texts.map(t => (t.text === 'Smart Hub' ? { ...t, y: 0.933 } : t)) },
  )
  const reading = slideLayoutFromSlides('brand.pptx', slides)
  assert.deepEqual(reading.slideLayout.chrome, [
    { role: 'page-number', corner: 'bottom-right' },
    { role: 'section-title', corner: 'bottom-left' },
  ])
  assert.equal(reading.sharedCorners, 1)
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/slide-layout.test.mjs`
Expected: FAIL. The output contains `slideLayoutFromSlides`.

- [x] **Step 3: Implement `slideLayoutFromSlides` in `packages/presentation/design/src/slide-layout.ts`**

Export it and the types from `packages/presentation/design/src/index.ts`. Add `packages/presentation/design/tests/slide-layout.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/slide-layout.test.mjs && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. Each command exits with code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
