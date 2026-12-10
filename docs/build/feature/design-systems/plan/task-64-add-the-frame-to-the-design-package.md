# Task 64: Add the frame to the design package

Read this file to learn the steps of Task 64, which adds the slide frame to the design system, the catalog and the snapshot.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/contracts.ts` (the interfaces `DesignSystem`, `DesignSnapshot`, `PptxPicture`)
- `packages/presentation/design/src/index.ts` (the functions `validDesignSystem`, `resolveDesign`, `decodeDesignSnapshot`, `validBrandAssets`, and the export lists)
- `packages/presentation/html/tests/html-logo.test.mjs` (the catalog setup)
- `packages/contracts/src/brief-validation.ts` (`designSnapshotSchema`) and `packages/contracts/src/design-system-validation.ts` (`brandAssetsSchema`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/design/src/contracts.ts`
- Change: `packages/presentation/design/src/index.ts`
- Change: `packages/contracts/src/design-systems.ts`, `packages/contracts/src/brief.ts` (the interface of the design snapshot)
- Change: `packages/contracts/src/design-system-validation.ts`, `packages/contracts/src/brief-validation.ts` (`designSnapshotSchema`)
- Create: `packages/presentation/design/tests/slide-frame-data.test.mjs`
- Change: `package.json` (the script `test:design-systems`)

**Interfaces:**
- Uses: none
- Produces:
  - `FrameShape = { readonly kind: 'rect' | 'roundRect' | 'ellipse'; readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly fill: string }`, exported from `@deckagent/design`
  - `DesignSystem.frame?: readonly FrameShape[]` and `DesignSnapshot.frame?: readonly FrameShape[]`
  - `DesignSystemFrameShape` in `packages/contracts/src/design-systems.ts`, with the keys of `FrameShape`, and `export const frameSchema` in `packages/contracts/src/design-system-validation.ts`: a strict array schema of 1 to 12 frame shapes with the rules of Step 4
  - The optional key `frame` of the design snapshot in `packages/contracts/src/brief.ts` and of `designSnapshotSchema`
  - `PptxShape = { readonly part: 'master' | 'layout' | 'slide'; readonly index: number; readonly kind: FrameShape['kind']; readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly fill: string; readonly text: boolean }` and `PptxShapeFile = { readonly name: string; readonly slideCount: number; readonly shapes: readonly PptxShape[] }`, exported from `@deckagent/design`

**STOP when:** Task protocol only

**Forbidden:** Change the built-in design system `deckagent-neutral`.

- [x] **Step 1: Write the failing test `packages/presentation/design/tests/slide-frame-data.test.mjs`**

```js
/**
 * Tests: a design system keeps a valid slide frame, refuses an invalid one, and its snapshot copies the frame.
 * Environment: the built package in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/slide-frame-data.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V9) and the Decisions of
 * docs/build/feature/design-systems/plan/README.md (Frame shape, Frame in the data).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, decodeDesignSnapshot, resolveDesign } from '@deckagent/design'

const neutral = builtInDesignCatalog.designSystems[0]
const ellipse = { kind: 'ellipse', x: 0.83, y: -0.35, width: 0.33, height: 0.59, fill: '#E8F6F8' }
const bar = { kind: 'rect', x: 0, y: 0.95, width: 1, height: 0.05, fill: '#7AB800' }
const system = (id, extra) => ({ id, version: 1, name: id, theme: neutral.theme, rules: [], brandAssets: [], ...extra })
const pick = id => ({ designSystem: { id, version: 1 }, template: { id: 'html-basic', version: 3 } })

test('A design system keeps its frame, and a design system without a frame has no frame key', () => {
  const catalog = createDesignCatalog([system('ds-frame', { frame: [ellipse, bar] }), system('ds-plain', {})])
  assert.deepEqual(catalog.designSystems[1].frame, [ellipse, bar])
  assert.equal(Object.hasOwn(catalog.designSystems[2], 'frame'), false)
})

test('The catalog refuses an empty frame, 13 shapes, an unknown kind and a fill that is not uppercase hex', () => {
  for (const frame of [
    [],
    Array.from({ length: 13 }, () => bar),
    [{ ...bar, kind: 'triangle' }],
    [{ ...bar, fill: '#7ab800' }],
    [{ ...bar, fill: 'green' }],
    [{ ...bar, extra: 1 }],
    [{ ...bar, width: 0 }],
  ])
    assert.throws(() => createDesignCatalog([system('ds-bad', { frame })]), { code: 'DESIGN_CATALOG_INVALID' })
})

test('The snapshot copies the frame, the frame changes the fingerprint, and a decoded snapshot keeps it', () => {
  const catalog = createDesignCatalog([system('ds-frame', { frame: [ellipse] }), system('ds-plain', {})])
  const framed = resolveDesign(pick('ds-frame'), catalog)
  const plain = resolveDesign(pick('ds-plain'), catalog)
  assert.deepEqual(framed.frame, [ellipse])
  assert.equal(Object.hasOwn(plain, 'frame'), false)
  const other = resolveDesign(
    pick('ds-frame'),
    createDesignCatalog([system('ds-frame', { frame: [{ ...ellipse, fill: '#E6EFD6' }] })]),
  )
  assert.notEqual(framed.fingerprint, other.fingerprint)
  assert.deepEqual(decodeDesignSnapshot(JSON.parse(JSON.stringify(framed))).frame, [ellipse])
  assert.equal(Object.hasOwn(decodeDesignSnapshot(JSON.parse(JSON.stringify(plain))), 'frame'), false)
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/slide-frame-data.test.mjs`
Expected: FAIL. The output contains `ℹ fail 2`. The refusal test passes already, because the catalog refuses each unknown key.

- [x] **Step 3: Add the types to `packages/presentation/design/src/contracts.ts`**

Add `FrameShape`, `PptxShape` and `PptxShapeFile` with the exact shapes of the Interfaces block, after `PptxPictureFile`. Each has a one-line JSDoc comment. Add `readonly frame?: readonly FrameShape[]` to `DesignSystem` and to `DesignSnapshot`. Export the three types from `packages/presentation/design/src/index.ts`.

- [x] **Step 4: Validate and copy the frame in `packages/presentation/design/src/index.ts`**

Add `function validFrame(value: unknown): readonly FrameShape[] | undefined`. A valid value is an array of 1 to 12 records with exactly the keys `kind`, `x`, `y`, `width`, `height` and `fill`. In each record, `kind` is one of the 3 kinds, and `x` and `y` are finite numbers. `width` and `height` are finite numbers larger than 0, and `fill` matches `/^#[0-9A-F]{6}$/`. For each other value the function gives `undefined`.

- `validDesignSystem`: allow the key `frame`. When the key is present and `validFrame` gives `undefined`, call `invalid()`. Add `frame` to the result only when the key is present.
- `resolveDesign`: add `frame` to `snapshot`, before `viewport`, only when the chosen design system has a frame. The fingerprint is the hash of the snapshot, so it covers the frame.
- `decodeDesignSnapshot`: allow the key `frame`. When it is present and `validFrame` gives `undefined`, call `invalid()`. Keep the key order of `resolveDesign`.

- [x] **Step 5: Add the frame to the contracts**

Add `DesignSystemFrameShape` and `frameSchema` of the Interfaces block. Add `readonly frame?: readonly DesignSystemFrameShape[]` to the design snapshot interface of `packages/contracts/src/brief.ts`, and `frame: frameSchema.optional()` to `designSnapshotSchema`. A deck view in the browser then accepts a snapshot with a frame.

- [x] **Step 6: Add the test to `test:design-systems`**

Append ` packages/presentation/design/tests/slide-frame-data.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 7: Run the tests**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/slide-frame-data.test.mjs && node --test "packages/presentation/design/tests/*.test.mjs" "packages/contracts/tests/*.test.mjs" && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The first `node --test` output contains `ℹ fail 0`. The second has the fail count of the report of Task 63. Each other command exits with code 0.

- [x] **Step 8: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
