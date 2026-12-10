# Task 68: Propose and save the frame

Read this file to learn the steps of Task 68, which puts the slide frame in the proposal, removes it on request and saves it.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (the interface `HeldProposal`, the methods `start`, `view`, `removeAsset`, `deckStart`)
- `apps/host/src/modules/design-systems/design-systems.service.ts` (the save)
- `apps/host/src/modules/design-systems/design-systems.routes.ts` (the route of the asset removal)
- `apps/host/src/modules/design-systems/deck-starts.ts`
- `packages/contracts/src/design-systems.ts` (`DesignSystemProposal`, `DeckStartView`)
- `packages/contracts/src/design-system-validation.ts` (`proposalSchema`, `deckStartListSchema`)
- `e2e/design-system-save.test.mjs` (the functions `setup` and `uploadFile`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/contracts/src/design-systems.ts`
- Change: `packages/contracts/src/design-system-validation.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.service.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.routes.ts`
- Change: `apps/host/src/modules/design-systems/deck-starts.ts`
- Create: `e2e/design-system-frame.test.mjs`
- Change: `packages/contracts/tests/design-system-deck-start.test.mjs`, `packages/contracts/tests/design-system-setup.test.mjs` (the fixtures)
- Change: `package.json` (the script `test:design-systems`)

**Interfaces:**
- Uses: `DesignSystemFrameShape` and `frameSchema` of `packages/contracts`. `slideFrameFromShapes(files, textColour): SlideFrameReading | null` and `FrameShape` from `@deckagent/design`. `BrandFileStore.pptxShapes(setupId): readonly PptxShapeFile[]`. `samplePptx({ logo, other, slides, slideShapes })` of `apps/host/tests/fixtures/sample-pptx.mjs`, where a shape is `[prst, x, y, cx, cy, fill, run]`
- Produces:
  - `DesignSystemProposal.frame: readonly DesignSystemFrameShape[]`, `frameFrom: 'kept' | 'file' | null`, `frameFile: BrandSource | null`
  - `DeckStartView.frame: readonly DesignSystemFrameShape[]` (empty when the deck has no frame)
  - `DesignSystemProposals.removeFrame(requestId: string): DesignSystemProposalView`
  - Route `DELETE /api/design-systems/proposals/:requestId/frame`

**STOP when:** Task protocol only

**Forbidden:** Change `DesignSystemView`.

## Rules

| Item | Rule |
| --- | --- |
| Frame of a reading | In the executor of `start`, after `withBrandAssets`, call `slideFrameFromShapes(files.pptxShapes(setupId), result.reading.theme['color.text'])`. A reading gives `frameFrom: 'file'`. Else the frame of `from` gives `frameFrom: 'kept'` and `frameFile: null`. Else `frame: []`, `frameFrom: null`, `frameFile: null` |
| Not used items of the frame | After the `extraNotUsed` items, with `from` of the reading: when `textShapes > 0`, `{ kind: 'other', text: 'Repeated text', reason: 'A design system does not take the text of a presentation. Each slide shows its own text.', from }`. When `lowContrast > 0`, `{ kind: 'other', text: 'Frame shape', reason: 'The shape is behind the text, and the text is hard to read on its colour.', from }`. When `overLimit > 0`, `{ kind: 'other', text: 'Frame shape', reason: 'A slide frame has at most 12 shapes.', from }` |
| `removeFrame` | The checks and the errors of `removeAsset`. It sets `frame: []`, `frameFrom: null`, `frameFile: null`. The not used items of the frame stay |
| Save | The payload gets `frame` only when the proposal frame is not empty |
| Deck start | `deckStarts` gives `frame: design.frame ?? []`. `deckStart` adds `frame` to the starting design system only when the list is not empty |
| Schema | The proposal schema gets `frame: z.array(<the item schema of frameSchema>)` (0 to 12 items), `frameFrom` and `frameFile`. The deck start schema gets `frame` with the same array schema |
| Fixtures | Change the test files of the `Files` block. Add `frame: [], frameFrom: null, frameFile: null` after `logoPlacementFile` of each proposal object. Add `frame: []` after `brandAssets` of each deck start object, which has the keys `workspaceId` and `designSystem` |

- [x] **Step 1: Write the failing test `e2e/design-system-frame.test.mjs`**

Copy the imports that the copied code uses, `neutral`, `empty`, and the functions `setup` and `uploadFile` from `e2e/design-system-save.test.mjs` into the new file, without change. Then add:

```js
const bytes = Uint8Array.from([1, 2, 3, 4])
const light = ['ellipse', 10119360, -2400300, 4023360, 4046220, 'E8F6F8']
const dark = ['rect', 609600, 342900, 9753600, 480060, '0F6B57']
const label = ['rect', 7924800, 274320, 3657600, 274320, 'FFFFFF', { text: 'Project', font: 'Metropolis', size: 1100, color: '33414A' }]
const frame = [{ kind: 'ellipse', x: 10119360 / 12192000, y: -2400300 / 6858000, width: 4023360 / 12192000, height: 4046220 / 6858000, fill: '#E8F6F8' }]
const from = { file: 'brand.pptx', location: 'slides' }
const framedPptx = () =>
  samplePptx({ logo: bytes, other: bytes, slides: [[], []], slideShapes: [[light, dark, label], [light, dark, label]] })

test('A sample PPTX gives the frame, and the proposal tells which shapes it does not use', async t => {
  const { read, f } = await setup(t)
  await uploadFile(f, 'setup-f', 'brand.pptx', await framedPptx())
  const proposal = (await read('setup-f', empty)).proposal
  assert.deepEqual(proposal.frame, frame)
  assert.equal(proposal.frameFrom, 'file')
  assert.deepEqual(proposal.frameFile, from)
  assert.deepEqual(proposal.notUsed.slice(-2), [
    { kind: 'other', text: 'Repeated text', reason: 'A design system does not take the text of a presentation. Each slide shows its own text.', from },
    { kind: 'other', text: 'Frame shape', reason: 'The shape is behind the text, and the text is hard to read on its colour.', from },
  ])
})

test('A saved frame is kept by the next proposal', async t => {
  const { read, save, version, f } = await setup(t)
  await uploadFile(f, 'setup-g', 'brand.pptx', await framedPptx())
  const view = await read('setup-g', empty)
  const saved = await save({ requestId: view.requestId, name: 'Framed', expectedVersion: await version() })
  assert.equal(saved.status, 200)
  const next = (await read('setup-h', empty, saved.data.saved)).proposal
  assert.deepEqual(next.frame, frame)
  assert.equal(next.frameFrom, 'kept')
  assert.equal(next.frameFile, null)
})

test('The review removes the frame, and the save stores no frame', async t => {
  const { read, save, version, f } = await setup(t)
  await uploadFile(f, 'setup-i', 'brand.pptx', await framedPptx())
  const view = await read('setup-i', empty)
  const removed = await f.call(`design-systems/proposals/${view.requestId}/frame`, 'DELETE')
  assert.equal(removed.status, 200)
  assert.deepEqual(removed.data.proposal.frame, [])
  assert.equal(removed.data.proposal.frameFrom, null)
  const saved = await save({ requestId: view.requestId, name: 'Plain', expectedVersion: await version() })
  const next = (await read('setup-j', empty, saved.data.saved)).proposal
  assert.deepEqual(next.frame, [])
  assert.equal(next.frameFrom, null)
  const missing = await f.call('design-systems/proposals/dsr-missing/frame', 'DELETE')
  assert.equal(missing.status, 404)
  assert.equal(missing.data.error.code, 'DESIGN_PROPOSAL_NOT_FOUND')
})
```

Change the top comment: the checked behavior is the frame of a proposal, its removal and its save. The source is `docs/UCs/design-systems.md` (BR-017.V9, FR-096.g, FR-099.j) and the rules table of this task file.

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-frame.test.mjs`
Expected: FAIL. The output contains `ℹ fail 3`.

- [x] **Step 3: Implement the rules table of this task**

- [x] **Step 4: Add the test to `test:design-systems`**

Append ` e2e/design-system-frame.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 5: Run the tests**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-frame.test.mjs && corepack pnpm@11.28.5 test:design-systems && node --test "packages/contracts/tests/*.test.mjs" && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The first `node --test` output contains `ℹ fail 0`. The other test commands have the fail counts of the report of Task 63. Each other command exits with code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
