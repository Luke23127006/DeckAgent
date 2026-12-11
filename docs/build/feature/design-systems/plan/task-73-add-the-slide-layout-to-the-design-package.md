# Task 73: Add the slide layout to the design package

Read this file to learn the steps of Task 73, which adds the slide layout to the design data, the snapshot and the contracts.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/contracts.ts` (the types `FrameShape`, `DesignSystem`, `DesignSnapshot`, `LogoPlacement`)
- `packages/presentation/design/src/index.ts` (the functions `validFrame`, the catalog validation of a design system, `resolveDesign`, `decodeDesignSnapshot`)
- `packages/contracts/src/design-system-validation.ts` (the constant `frameSchema`)
- `packages/contracts/src/brief-validation.ts` (the schema `designSnapshotSchema`)
- `packages/contracts/src/brief.ts` and `packages/contracts/src/design-systems.ts` (the type `DesignSystemFrameShape`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/design/src/contracts.ts`
- Change: `packages/presentation/design/src/index.ts`
- Change: `packages/contracts/src/design-systems.ts`, `packages/contracts/src/brief.ts`, `packages/contracts/src/index.ts`
- Change: `packages/contracts/src/design-system-validation.ts`, `packages/contracts/src/brief-validation.ts`
- Change: `package.json` (the script `test:design-systems`)
- Test: `packages/presentation/design/tests/slide-layout-data.test.mjs`

**Interfaces:**
- Produces in `@deckagent/design`: the types `SlideKindStyle`, `ChromeRole`, `ChromeItem`, `SlideLayout` of the README decision `Slide layout data`. `DesignSystem.slideLayout?: SlideLayout`, `DesignSnapshot.slideLayout?: SlideLayout`. `designForLayout(design: DesignSnapshot, layoutId: string): DesignSnapshot`.
- Produces in `@deckagent/host-contracts`: the types `DesignSystemSlideLayout` (same shape as `SlideLayout`) and `export const slideLayoutSchema` in `design-system-validation.ts`. `DesignSnapshot.slideLayout?` in `brief.ts`.

**STOP when:** Task protocol only

**Forbidden:** Task protocol only

## Rules

| Item | Rule |
| --- | --- |
| Validation | A slide layout that does not obey the README decision `Slide layout data` makes the catalog throw `DESIGN_CATALOG_INVALID`, like a bad frame. The validation refuses an unknown key |
| Snapshot | `resolveDesign` copies `slideLayout` (a deep copy) only when the design system has it. `decodeDesignSnapshot` accepts and keeps it |
| `designForLayout` | When `layoutId` is `cover` or `section` and `design.slideLayout` has the style of that kind: the theme gets `color.background` = style background, `color.text` and `color.muted` = style text. The result has no `frame` key when the style `frame` is `false`. `slideLayout.titleAlign` becomes the style `align`. In each other case the function returns `design` |
| Contracts | `slideLayoutSchema` is a strict Zod object of the same rules. `designSnapshotSchema` has `slideLayout: slideLayoutSchema.exactOptional()` |

- [ ] **Step 1: Write the failing test**

```js
/**
 * Tests: a design system keeps a slide layout, the catalog refuses a bad one, the snapshot copies it, and
 * designForLayout gives the look of cover and section slides.
 * Environment: the built design package in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/slide-layout-data.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V10) and the decisions `Slide layout data` and
 * `Look of a slide` of docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  builtInDesignCatalog,
  createDesignCatalog,
  decodeDesignSnapshot,
  designForLayout,
  resolveDesign,
} from '@deckagent/design'

const neutral = builtInDesignCatalog.designSystems[0]
const frame = [{ kind: 'ellipse', x: 0.83, y: -0.35, width: 0.33, height: 0.59, fill: '#E8F6F8' }]
const layout = {
  margin: 58,
  titleAlign: 'left',
  cover: { background: '#1D262B', text: '#FFFFFF', align: 'left', frame: false },
  section: { background: '#E8F6F8', text: '#111A1F', align: 'center', frame: true },
  chrome: [
    { role: 'deck-title', corner: 'top-right' },
    { role: 'page-number', corner: 'bottom-right' },
  ],
}
const system = (id, extra) => ({ id, version: 1, name: id, theme: neutral.theme, rules: [], brandAssets: [], ...extra })
const pick = id => ({ designSystem: { id, version: 1 }, template: { id: 'html-basic', version: 3 } })
const catalog = createDesignCatalog([system('ds-layout', { frame, slideLayout: layout }), system('ds-plain', {})])

test('A design system keeps its slide layout, and the snapshot copies it', () => {
  assert.deepEqual(catalog.designSystems[1].slideLayout, layout)
  const snapshot = resolveDesign(pick('ds-layout'), catalog)
  assert.deepEqual(snapshot.slideLayout, layout)
  assert.equal(Object.hasOwn(resolveDesign(pick('ds-plain'), catalog), 'slideLayout'), false)
  assert.deepEqual(decodeDesignSnapshot(JSON.parse(JSON.stringify(snapshot))).slideLayout, layout)
  const other = createDesignCatalog([system('ds-layout', { frame, slideLayout: { ...layout, margin: 60 } })])
  assert.notEqual(snapshot.fingerprint, resolveDesign(pick('ds-layout'), other).fingerprint)
})

test('The catalog refuses a bad slide layout', () => {
  for (const slideLayout of [
    {},
    { margin: 23 },
    { margin: 97 },
    { margin: 40.5 },
    { titleAlign: 'right' },
    { cover: { ...layout.cover, background: '#1d262b' } },
    { section: { ...layout.section, extra: 1 } },
    { chrome: [] },
    { chrome: [layout.chrome[0], { role: 'deck-title', corner: 'top-left' }] },
    { chrome: [layout.chrome[0], { role: 'page-number', corner: 'top-right' }] },
    { chrome: [{ role: 'logo', corner: 'top-left' }] },
    { other: 1 },
  ])
    assert.throws(() => createDesignCatalog([system('ds-bad', { slideLayout })]), { code: 'DESIGN_CATALOG_INVALID' })
})

test('designForLayout gives the colours, the frame and the alignment of cover and section slides', () => {
  const snapshot = resolveDesign(pick('ds-layout'), catalog)
  const cover = designForLayout(snapshot, 'cover')
  assert.equal(cover.theme['color.background'], '#1D262B')
  assert.equal(cover.theme['color.text'], '#FFFFFF')
  assert.equal(cover.theme['color.muted'], '#FFFFFF')
  assert.equal(Object.hasOwn(cover, 'frame'), false)
  assert.equal(cover.slideLayout.titleAlign, 'left')
  const section = designForLayout(snapshot, 'section')
  assert.equal(section.theme['color.background'], '#E8F6F8')
  assert.deepEqual(section.frame, frame)
  assert.equal(section.slideLayout.titleAlign, 'center')
  assert.equal(designForLayout(snapshot, 'title-body'), snapshot)
  const plain = resolveDesign(pick('ds-plain'), catalog)
  assert.equal(designForLayout(plain, 'cover'), plain)
})
```

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/slide-layout-data.test.mjs`
Expected: FAIL. The output contains `designForLayout`.

- [ ] **Step 3: Implement the rules table of this task**

Add `packages/presentation/design/tests/slide-layout-data.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [ ] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/slide-layout-data.test.mjs && node --test "packages/contracts/tests/*.test.mjs" && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. Each command exits with code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
