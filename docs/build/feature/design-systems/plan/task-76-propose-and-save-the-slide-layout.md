# Task 76: Propose and save the slide layout

Read this file to learn the steps of Task 76, which puts the slide layout in the proposal, removes it on request and saves it.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (the type `ProposalFrame`, the functions `proposalFrame`, `removeFrame`, `view`, `deckStart`)
- `apps/host/src/modules/design-systems/design-systems.service.ts` (the method `save`), `design-systems.routes.ts` (the route of the frame), `deck-starts.ts`
- `packages/contracts/src/design-systems.ts` (the types `DesignSystemProposal`, `DeckStartView`) and `packages/contracts/src/design-system-validation.ts` (the proposal and deck start schemas, `slideLayoutSchema`)
- `e2e/design-system-frame.test.mjs`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts`, `design-systems.service.ts`, `design-systems.routes.ts`, `deck-starts.ts`
- Change: `packages/contracts/src/design-systems.ts`, `packages/contracts/src/design-system-validation.ts`
- Change: `packages/contracts/tests/design-system-deck-start.test.mjs`, `packages/contracts/tests/design-system-setup.test.mjs`
- Change: each file in `apps/web/tests/` with a proposal object that has `frameFile`, or a deck start object that has `frame`
- Change: `package.json` (the script `test:design-systems`)
- Test: `e2e/design-system-slide-layout.test.mjs`

**Interfaces:**
- Uses: `slideLayoutFromSlides(file, slides)` and the type `SlideLayout` of `@deckagent/design`. `BrandFileStore.pptxSlides(setupId)`. `slideLayoutSchema` of `@deckagent/host-contracts`.
- Produces: `DesignSystemProposal.slideLayout: DesignSystemSlideLayout | null`, `slideLayoutFrom: 'kept' | 'file' | null`, `slideLayoutFile: BrandSource | null`. `DeckStartView.slideLayout: DesignSystemSlideLayout | null`. `DesignSystemProposals.removeSlideLayout(requestId: string): DesignSystemProposalView`. Route `DELETE /api/design-systems/proposals/:requestId/slide-layout`.

**STOP when:** Task protocol only

**Forbidden:** Task protocol only

## Rules

| Item | Rule |
| --- | --- |
| Order | The README decision `Slide layout order in a proposal` |
| Logo corner | After the reading, a chrome item whose corner is the corner of the `placement` of the logo of the proposal goes out of `chrome`. When `chrome` becomes empty, the key goes. When the slide layout then has no key, it is `null` |
| Not used items | `{ kind: 'other', text, reason, from }`, after the items of the frame, in this order: one item for each chrome item at the logo corner (`text` is `Page number`, `Deck title` or `Section title`, `reason` is `The logo is in this corner.`). Then when `lowContrast > 0`: `Slide style`, `The text is hard to read on the background of this kind of slide.` When `pictures > 0`: `Picture that fills a slide`, `A design system does not keep a picture of a sample slide.` When `sharedCorners > 0`: `Corner text`, `Two kinds of text are in the same corner.` `from` is the `from` of the reading. A kept slide layout gives no item |
| Remove | `DELETE /api/design-systems/proposals/:requestId/slide-layout` gives `200` and the view. It sets the three keys to `null` and keeps the not used items. A proposal that is not `proposed` gives `DESIGN_PROPOSAL_NOT_FOUND` (404) |
| Save | The payload has `slideLayout` only when it is not `null` |
| Deck start | `DeckStartView.slideLayout` is the slide layout of the deck design, else `null`. A start from a deck keeps it |
| Fixtures | Add `slideLayout: null, slideLayoutFrom: null, slideLayoutFile: null` after `frameFile` of each proposal object, and `slideLayout: null` after `frame` of each deck start object |

- [x] **Step 1: Write the failing test**

Create `e2e/design-system-slide-layout.test.mjs`. Copy the imports, `neutral`, `empty`, `setup` and `uploadFile` of `e2e/design-system-frame.test.mjs` without change, and add `import { encodePng } from '../scripts/lib/png.mjs'`. Then add:

```js
const logoPng = encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 200) })
const otherPng = encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 50) })
const topRight = ['logo', 10972800, 228600, 914400, 381000]
const run = (text, size, color, align) => ({ text, font: 'Metropolis', size, color, ...(align ? { align } : {}) })
const title = (text, color, align, y = 457200) => ['rect', 548640, y, 10241280, 822960, null, run(text, 3400, color, align)]
const band = k => [
  ['rect', 7985760, 294894, 3657600, 274320, null, run('Smart Hub', 1100, '33414A', 'r')],
  ['rect', 10911840, 6400800, 731520, 274320, null, run(String(k), 1000, '33414A', 'r')],
]
const deckPptx = () =>
  samplePptx({
    logo: logoPng,
    other: otherPng,
    master: [topRight],
    slides: [[], [], [], []],
    backgrounds: ['1D262B', 'FFFFFF', 'FFFFFF', '1D262B'],
    slideShapes: [
      [title('Brand deck', 'FFFFFF', 'l', 1371600)],
      [title('Agenda', '111A1F', 'l'), ...band(2)],
      [title('Scope', '111A1F', 'l'), ...band(3)],
      [title('Requirements', 'FFFFFF', 'ctr', 2331720), ...band(4)],
    ],
  })
const from = { file: 'brand.pptx', location: 'slides' }
const layout = {
  margin: 58,
  titleAlign: 'left',
  cover: { background: '#1D262B', text: '#FFFFFF', align: 'left', frame: false },
  section: { background: '#1D262B', text: '#FFFFFF', align: 'center', frame: false },
  chrome: [{ role: 'page-number', corner: 'bottom-right' }],
}

test('A sample PPTX gives the slide layout, and the corner of the logo is not used', async t => {
  const { read, f } = await setup(t)
  await uploadFile(f, 'setup-l', 'logo.png', logoPng)
  await uploadFile(f, 'setup-l', 'brand.pptx', await deckPptx())
  const proposal = (await read('setup-l', empty)).proposal
  assert.deepEqual(proposal.slideLayout, layout)
  assert.equal(proposal.slideLayoutFrom, 'file')
  assert.deepEqual(proposal.slideLayoutFile, from)
  assert.deepEqual(
    proposal.notUsed.filter(item => item.text === 'Deck title'),
    [{ kind: 'other', text: 'Deck title', reason: 'The logo is in this corner.', from }],
  )
})

test('A saved slide layout is kept, and a removed one is not saved', async t => {
  const { read, save, version, f } = await setup(t)
  await uploadFile(f, 'setup-m', 'brand.pptx', await deckPptx())
  const view = await read('setup-m', empty)
  const saved = await save({ requestId: view.requestId, name: 'Layout', expectedVersion: await version() })
  assert.equal(saved.status, 200)
  const kept = (await read('setup-n', empty, saved.data.saved)).proposal
  assert.deepEqual(kept.slideLayout, { ...layout, chrome: [layout.chrome[0], { role: 'deck-title', corner: 'top-right' }] })
  assert.equal(kept.slideLayoutFrom, 'kept')
  await uploadFile(f, 'setup-o', 'brand.pptx', await deckPptx())
  const other = await read('setup-o', empty)
  assert.notEqual(other.proposal.slideLayout, null)
  const removed = await f.call(`design-systems/proposals/${other.requestId}/slide-layout`, 'DELETE')
  assert.equal(removed.status, 200)
  assert.equal(removed.data.proposal.slideLayout, null)
  const plain = await save({ requestId: other.requestId, name: 'Plain', expectedVersion: await version() })
  assert.equal((await read('setup-p', empty, plain.data.saved)).proposal.slideLayout, null)
  const missing = await f.call('design-systems/proposals/req-missing/slide-layout', 'DELETE')
  assert.deepEqual([missing.status, missing.data.error.code], [404, 'DESIGN_PROPOSAL_NOT_FOUND'])
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-slide-layout.test.mjs`
Expected: FAIL.

- [x] **Step 3: Implement the rules table of this task**

Add `e2e/design-system-slide-layout.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-slide-layout.test.mjs && node --test "packages/contracts/tests/*.test.mjs" && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000 && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. Each command exits with code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
