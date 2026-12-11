# Task 87: Extend the frame and the slide kind style

Read this file to learn the steps of Task 87, which extends the frame shape and the slide kind style in the design data.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/contracts.ts` (the types `FrameShape`, `SlideKindStyle`)
- `packages/presentation/design/src/index.ts` (the functions `validFrame`, `validKindStyle`, `validSlideLayout`, `copySlideLayout`, `designForLayout`)
- `packages/presentation/design/src/slide-frame.ts` (the exports `MIN_CONTRAST`, `contrast`)
- `packages/contracts/src/design-systems.ts` and `packages/contracts/src/design-system-validation.ts` (the frame and slide layout types and schemas)
- `packages/presentation/pptx/src/index.ts` (the loop over `design.frame` in the method `build`)
- `apps/web/src/components/design-sample.tsx` (the function `SampleFrame`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/design/src/contracts.ts`, `packages/presentation/design/src/index.ts`
- Change: `packages/contracts/src/design-systems.ts`, `packages/contracts/src/design-system-validation.ts`
- Change: `packages/presentation/pptx/src/index.ts` (the loop over `design.frame`), `apps/web/src/components/design-sample.tsx` (the function `SampleFrame`)
- Change: `package.json` (the script `test:design-systems`)
- Test: `packages/presentation/design/tests/frame-style-data.test.mjs`

**Interfaces:**
- Uses: `designForLayout(design: DesignSnapshot, layoutId: string): DesignSnapshot`, `MIN_CONTRAST`, `contrast(a: string, b: string): number`.
- Produces: `slideKindStyle(design: DesignSnapshot, layoutId: string): SlideKindStyle | undefined`, exported from `@deckagent/design`.
- Produces: `FrameShape = { kind; x; y; width; height; fill: string | null; opacity?: number; stroke?: { color: string; width: number } }`. `SlideKindStyle = { background; text; align; frame: boolean | readonly FrameShape[]; gradient?: string; numbered?: boolean }`.

**STOP when:** Task protocol only

**Forbidden:** Change the reading of a sample PPTX (`frameFromSlides`, `slideLayoutFromSlides`).

## Rules

| Item | Rule |
| --- | --- |
| `fill` | `#RRGGBB` in capitals, or `null`. `null` only when the shape has `stroke` |
| `opacity` | Optional. A number from 0.05 to 1 |
| `stroke` | Optional. `{ color, width }` with exactly these keys. `color` is `#RRGGBB` in capitals. `width` is an integer from 1 to 8 |
| Shape keys | `kind`, `x`, `y`, `width`, `height`, `fill`, and the optional `opacity` and `stroke`. No other key |
| Style `frame` | `true`, `false`, or a list of 1 to 12 valid shapes |
| Style `gradient` | Optional. `#RRGGBB`. The style is not valid when `contrast(text, gradient) < MIN_CONTRAST` |
| Style contrast | The style is not valid when `contrast(text, background) < MIN_CONTRAST` |
| Style `numbered` | Optional boolean. Only in `section`. `numbered` in `cover` makes the slide layout not valid |
| `designForLayout` | `closing` takes the cover style, as `cover` does. The frame of the result is the style list when `frame` is a list, no frame when `false`, the design frame when `true` |
| `slideKindStyle` | It returns the cover style for `cover` and `closing`, the section style for `section`, else `undefined`. `designForLayout` uses it |
| Copy | `copySlideLayout` and the snapshot copy each new key and each shape list |
| PPTX | A shape with `fill: null` has `fill: { type: 'none' }`. Other keys do not change in this task |
| Library card | `SampleFrame` draws `fill={shape.fill ?? 'none'}`, `opacity={shape.opacity}`, `stroke={shape.stroke?.color}` and `strokeWidth={shape.stroke?.width}` |
| Zod | The schemas of `design-system-validation.ts` and the types of `design-systems.ts` have the same rules. `fill` is `string \| null` |

- [ ] **Step 1: Write the failing test**

```js
/**
 * Tests: a frame shape can have opacity, a stroke and no fill, and a slide kind style can have its own frame,
 * a gradient and the part number setting.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/frame-style-data.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V9, BR-017.V10) and the rules table of
 * docs/build/feature/design-systems/plan/task-87-extend-the-frame-and-the-slide-kind-style.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, designForLayout, resolveDesign, slideKindStyle } from '@deckagent/design'

const neutral = builtInDesignCatalog.designSystems[0]
const ring = { kind: 'ellipse', x: 0.7, y: -0.2, width: 0.4, height: 0.6, fill: null, stroke: { color: '#C6F432', width: 2 } }
const blob = { kind: 'ellipse', x: -0.1, y: 0.8, width: 0.3, height: 0.3, fill: '#FFFFFF', opacity: 0.15 }
const band = { kind: 'rect', x: 0, y: 0, width: 1, height: 0.01, fill: '#0B4F8A' }
const system = (id, extra) => ({ id, version: 1, name: id, theme: neutral.theme, rules: [], brandAssets: [], ...extra })
const valid = extra => {
  try {
    createDesignCatalog([system('ds-test', extra)])
    return true
  } catch {
    return false
  }
}
const cover = { background: '#7C3AED', text: '#FFFFFF', align: 'center', frame: [blob], gradient: '#C026D3' }
const section = { background: '#C2410C', text: '#FFFFFF', align: 'left', frame: false, numbered: true }

test('A shape takes opacity, a stroke and no fill', () => {
  assert.equal(valid({ frame: [ring, blob, band] }), true)
  assert.equal(valid({ frame: [{ ...band, fill: null }] }), false)
  assert.equal(valid({ frame: [{ ...blob, opacity: 0.01 }] }), false)
  assert.equal(valid({ frame: [{ ...ring, stroke: { color: '#C6F432', width: 9 } }] }), false)
  assert.equal(valid({ frame: [{ ...band, shadow: true }] }), false)
})

test('A slide kind style takes a frame list, a gradient and the part number', () => {
  assert.equal(valid({ frame: [band], slideLayout: { cover, section } }), true)
  assert.equal(valid({ slideLayout: { cover: { ...cover, numbered: true } } }), false)
  assert.equal(valid({ slideLayout: { cover: { ...cover, gradient: '#FDE68A' } } }), false)
  assert.equal(valid({ slideLayout: { section: { ...section, text: '#FDBA74' } } }), false)
})

test('Cover and closing slides take the cover frame, a section has no frame, and content keeps the design frame', () => {
  const catalog = createDesignCatalog([system('ds-test', { frame: [band], slideLayout: { cover, section } })])
  const design = resolveDesign({ designSystem: { id: 'ds-test', version: 1 } }, catalog)
  assert.deepEqual(designForLayout(design, 'cover').frame, [blob])
  assert.deepEqual(designForLayout(design, 'closing').frame, [blob])
  assert.equal(designForLayout(design, 'closing').theme['color.background'], '#7C3AED')
  assert.equal(designForLayout(design, 'section').frame, undefined)
  assert.deepEqual(designForLayout(design, 'title-body').frame, [band])
  assert.equal(design.slideLayout.section.numbered, true)
  assert.equal(design.slideLayout.cover.gradient, '#C026D3')
  assert.equal(slideKindStyle(design, 'closing').gradient, '#C026D3')
  assert.equal(slideKindStyle(design, 'section').numbered, true)
  assert.equal(slideKindStyle(design, 'title-body'), undefined)
})
```

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/frame-style-data.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the rules table of this task**

Add `packages/presentation/design/tests/frame-style-data.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [ ] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test "packages/presentation/design/tests/*.test.mjs" "packages/contracts/tests/*.test.mjs" && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000 && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 85. Each other command exits with code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
