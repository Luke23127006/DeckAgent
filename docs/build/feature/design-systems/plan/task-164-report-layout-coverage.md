# Task 164: Report layout coverage

Read this file to learn the steps of Task 164, which shows each sample layout and each slide or page the Host read.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (layout inventory and coverage, BR-017.V14 and FR-169)
- `packages/contracts/src/design-systems.ts` (`Characteristic`, `DesignSystemProposal` and `DesignImportReport`), `packages/contracts/src/design-system-validation.ts` (`layoutId`, `reviewSchema`, `proposalFields` and `reportSchema`)
- `apps/host/src/modules/design-systems/brand-files.store.ts` (`PptxSample` and `PdfSample`), `apps/host/src/modules/design-systems/design-profile.ts` (`sampleLayouts`), `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`start`, `view` and `removePreference`)
- `apps/host/tests/design-system-creation.test.mjs` (`createProposals`, `brandPdfBytes` and the column spacing test), `apps/host/tests/fixtures/synthetic-pptx.mjs` (`syntheticPptx`), `apps/host/src/modules/design-systems/sample-layouts.ts` (`sortedSamples`)
- `apps/web/src/pages/design-systems/components/proposal-body.tsx` (`ProposalBody`), `apps/web/src/text.ts` (`designReviewText`), `apps/web/tests/design-system-review.test.tsx` (`review`, `proposal` and the source test)
- `docs/design/README.md` (Browser), `apps/web/DESIGN.md` (Design system review), `apps/web/PRODUCT.md` (Accessibility & Inclusion)
- `docs/conventions/code.md` (Browser, Style, TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md`
- `.agents/skills/tdd/SKILL.md` (Rules of the loop), `.agents/skills/asd-ste100/SKILL.md` (Core Rewrite Rules)

**Files:**
- Change: `packages/contracts/src/design-system-validation.ts` (`layoutCoverageSchema` and `reviewSchema`), `packages/contracts/src/index.ts` (`DesignReview` export group)
- Change: `apps/host/src/modules/design-systems/design-profile.ts` (`sampleLayouts` and `samplePattern`)
- Create: `apps/host/src/modules/design-systems/layout-coverage.ts` (inventory and match against the current profile)
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`HeldProposal`, `start` and `view`)
- Change: `apps/web/src/pages/design-systems/components/proposal-body.tsx` (`ProposalBody`), `apps/web/src/text.ts` (`designReviewText`)
- Test: `apps/host/tests/design-system-creation.test.mjs` and `apps/web/tests/design-system-review.test.tsx` (headers and coverage tests)

**Interfaces:**
- Uses: `sortedSamples(files: readonly PptxSample[]): PptxSample[]`, `BrandFileStore.pptxSlides(setupId: string): readonly PptxSample[]` and `BrandFileStore.pdfSamples(setupId: string): readonly PdfSample[]`. Use `PptxSample.layouts?: readonly PptxLayout[]` with `{ part: string; slides: readonly number[] }`, `slides`, `name` and `PdfSample.pageCount`.
- Produces: keep `Characteristic.status`. Add `layoutCoverage: layoutCoverageSchema.exactOptional()` to `reviewSchema`. Export `type LayoutCoverage = z.infer<typeof layoutCoverageSchema>` through the contracts index.
- In `design-profile.ts` export `function samplePattern(slide: PptxSlideFacts): DesignProfile['layouts'][number] | undefined`. Use these declarations in `layout-coverage.ts`. Use `DesignLayoutId` and `LayoutCoverage` from `@deckagent/host-contracts`.

```ts
type Pattern = { id: DesignLayoutId; gap?: number }
export type LayoutInput = { sample: number; file: string; unit: 'layout' | 'slide' | 'page'; index: number; read: number[]; patterns: (Pattern | null)[] }
export function layoutInputs(samples: readonly PptxSample[], pdfs: readonly PdfSample[]): LayoutInput[]
export function layoutCoverage(inputs: readonly LayoutInput[], profile: DesignProfile | undefined): LayoutCoverage
```

**STOP when:** Task protocol only.

**Forbidden:** Copy sample text, raw part names or image data into the report. Accept coverage from the model. Change old reports or screenshot baselines. Add non-ASCII literals or comments to source code. Use `\uXXXX` for non-ASCII data.

- [x] **Step 1: Write the failing Host test**

Add FR-169 and the mapping rules of Step 4 to both test headers. Append the Host test. Use the existing `extractAttachment` import and `brandPdfBytes(stream, count = 1)` helper. Import `syntheticPptx` from `./fixtures/synthetic-pptx.mjs` and `layoutCoverage` from `layout-coverage.js`.

```js
test('layout coverage follows the draft and keeps all sample locations', async t => {
  const db = new SettingsDatabase(':memory:'), ds = system(db.db)
  t.after(() => db.close())
  const parser = { parse: ({ name, bytes, brandFile }) => extractAttachment(name, bytes, { brandFile }) }
  const files = new BrandFileStore(parser, readPptxPictures, readPptxStyle)
  const box = x => ['rect', x, 2743200, 4572000, 685800, null, { text: 'Private', color: '111111', font: 'Arial', size: 1800 }]
  const deck = await samplePptx({ logo: Uint8Array.of(1), other: Uint8Array.of(2), slides: [[], [], []],
    slideShapes: [[box(1219200), box(6096000)], [box(1219200), box(7315200)], []] })
  const shared = await syntheticPptx({ slides: [{ title: { text: 'Private' } }, { title: { text: 'Secret' } }] })
  for (const [name, data] of [['b.pptx', shared], ['a.pptx', deck], ['a.pdf', brandPdfBytes('0 1 0 rg 0 0 10 10 re f BT /F1 12 Tf 10 40 Td (Guide) Tj ET', 2)]]) {
    const file = await files.upload({ sessionId: 'import', name, expectedRevision: 0,
      bytes: (async function* () { yield data })(), signal: new AbortController().signal })
    assert.equal(file.state, 'ready')
  }
  const runs = createProposals(db.db, ds, files)
  const view = decodeDesignSystemProposalView(await runs.start({ ...input, inspectVisuals: false })), rows = view.proposal.review.layoutCoverage
  assert.ok(rows, 'LAYOUT_COVERAGE_MISSING')
  assert.deepEqual(rows, [
    { sample: 1, file: 'a.pptx', unit: 'slide', index: 1, read: [1], status: 'mapped', target: 'two-column' },
    { sample: 1, file: 'a.pptx', unit: 'slide', index: 2, read: [2], status: 'approximated', target: 'two-column' },
    { sample: 1, file: 'a.pptx', unit: 'slide', index: 3, read: [3], status: 'unmapped', target: null },
    { sample: 2, file: 'b.pptx', unit: 'layout', index: 1, read: [1, 2], status: 'unmapped', target: null },
    { sample: 3, file: 'a.pdf', unit: 'page', index: 1, read: [1], status: 'unmapped', target: null },
    { sample: 3, file: 'a.pdf', unit: 'page', index: 2, read: [2], status: 'unmapped', target: null },
  ])
  for (const patch of [{ status: 'known' }, { target: null }, { read: [0] }, { read: [1, 1] }, { text: 'Secret' }]) {
    const review = { ...view.proposal.review, layoutCoverage: [{ ...rows[0], ...patch }] }
    assert.throws(() => decodeDesignSystemProposalView({ ...view, proposal: { ...view.proposal, review } }), /INVALID_RESPONSE/)
  }
  const mixed = { sample: 1, file: 'c.pptx', unit: 'layout', index: 9 }, cards = { id: 'cards', gap: 24 }
  const split = layoutCoverage([{ ...mixed, read: [1, 2, 3, 4], patterns: [cards, { id: 'two-column', gap: 32 }, null, cards] }],
    { ...profile, layouts: [cards, { id: 'two-column', gap: 16 }] })
  assert.deepEqual(split, [
    { ...mixed, read: [1, 4], status: 'mapped', target: 'cards' },
    { ...mixed, read: [2], status: 'approximated', target: 'two-column' },
    { ...mixed, read: [3], status: 'unmapped', target: null },
  ])
  const decode = rows => decodeDesignSystemProposalView({ ...view, proposal: { ...view.proposal, review: { ...view.proposal.review, layoutCoverage: rows } } })
  assert.deepEqual(decode(split).proposal.review.layoutCoverage, split)
  assert.throws(() => decode([split[0], { ...split[1], read: [4] }]), /INVALID_RESPONSE/)
  assert.throws(() => decode([split[0], { ...split[0], read: [2] }]), /INVALID_RESPONSE/)
  const changed = runs.removePreference(view.requestId, 'two-column').proposal
  assert.deepEqual(changed.review.layoutCoverage.slice(0, 2).map(r => r.status), ['unmapped', 'unmapped'])
  const report = ds.report(ds.save(changed, 'Inventory', 0, null).saved.id)
  assert.deepEqual(report.review.layoutCoverage[3], { sample: 2, file: 'b.pptx', unit: 'layout', index: 1, read: [1, 2], status: 'unmapped', target: null })
  assert.doesNotMatch(JSON.stringify(report.review.layoutCoverage), /Private|Secret/)
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^layout coverage follows' apps/host/tests/design-system-creation.test.mjs`
Expected: FAIL. All imports and uploads succeed. The missing `layoutCoverage` assertion gives exit code 1 and `LAYOUT_COVERAGE_MISSING`.

- [x] **Step 3: Implement `layoutCoverageSchema`, `samplePattern` and `layoutInputs`**

- Use a Zod array of strict objects with exactly the seven test fields. Use `brandFileName` for `file`. Use the `unit` literals of `LayoutInput`. Require positive integers for `sample`, `index` and each member of `read`. Require strictly ascending `read` numbers. For `slide` or `page` require `[index]`. Allow an empty list only for an unused layout.
- Discriminate by `status`. Require `layoutId` as `target` for `mapped` and `approximated`. Require `null` for `unmapped`. An empty `read` requires `unmapped`. Reject duplicate `(sample,unit,index,target)` and repeated read numbers within one sample. Keep the field outside `insightsSchema`.
- Extract the existing single-slide row detector into `samplePattern`. Keep its first match, gap limit of 96 px and order. Store only `id` and optional `gap` in each pattern. Call it from `sampleLayouts` and `layoutInputs`.
- In the first `start` store `HeldProposal.layoutInputs: readonly LayoutInput[]`. Number files from 1 in `sortedSamples` order, then PDF upload order. Never merge equal names. Include ready files without visual consent. Reuse this inventory on revisions.
- Emit `layout` rows in part order, with one-based ordinals and all member slide numbers. Include unused parts. Next emit a `slide` row per unassigned slide. Use presentation order. Store the pattern or `null` for each member. Emit one `page` row per PDF page from 1 through `pageCount`. Use `null` for the pattern. The Host reads operators even when the tool sends no image.

- [x] **Step 4: Implement `layoutCoverage` and check the Host**

In `view` recompute `review.layoutCoverage` from the inventory and final profile after exclusions. Omit the field for no inventory. Remove `patterns` from each output row. Use the first matching row. A target is a detected ID still present in `profile.layouts`.

| Signal | Action |
| --- | --- |
| No target | Set `unmapped` and `target: null`. |
| Two or more distinct targets | Give one row for each target with its members, in the order of the first member. Give one `unmapped` row for the other members. Use the next two rows for each target. |
| Every member gives the same target and a defined gap equal to its profile gap | Set `mapped` and that target. |
| One target remains but a gap differs, a gap is absent or only some members match | Set `approximated` and that target. |
| No row matches | Add the item to the report. Do not change it. |

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-creation.test.mjs packages/contracts/tests/design-system-setup.test.mjs`
Expected: PASS. Exit code 0 and `# fail 0`.

- [x] **Step 5: Append the failing web test to `apps/web/tests/design-system-review.test.tsx`**

```tsx
it('shows sample layouts and read locations in design details', async () => {
  const layoutCoverage = [
    { sample: 1, file: 'a.pptx', unit: 'layout', index: 1, read: [1, 3], status: 'mapped', target: 'cards' },
    { sample: 1, file: 'a.pptx', unit: 'slide', index: 2, read: [2], status: 'approximated', target: 'two-column' },
    { sample: 2, file: 'a.pptx', unit: 'layout', index: 1, read: [], status: 'unmapped', target: null },
    { sample: 3, file: 'b.pdf', unit: 'page', index: 1, read: [1], status: 'unmapped', target: null },
  ]
  const details = { layoutCoverage, blocking: [], warnings: [], inheritedRules: [] }
  const { user } = await review(proposal({ review: details }), { from: neutral, change: false, chooseStart: false })
  await user.click(screen.getByText('Design details and sources'))
  const list = screen.queryByRole('list', { name: 'Sample layouts' })
  if (!list) throw new Error('SAMPLE_LAYOUTS_MISSING')
  expect(Array.from(list.children, li => li.textContent)).toEqual([
    '1. a.pptx / Layout 1 / Slides 1, 3 / Mapped to Cards',
    '1. a.pptx / Slide 2 / Approximated by Two columns',
    '2. a.pptx / Layout 1 / No slides / Unmapped',
    '3. b.pdf / Page 1 / Unmapped',
  ])
})
```

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web --pool=threads --maxWorkers=2 design-system-review.test.tsx -t 'shows sample layouts'`
Expected: FAIL. The response passes the new schema. The list check gives exit code 1 and `SAMPLE_LAYOUTS_MISSING`.

- [x] **Step 6: Show each row in `ProposalBody`**

- In `designReviewText` add `sampleLayouts: 'Sample layouts'` and `coverageLine(row: LayoutCoverage[number]): string`. Use the exact test format and `designReviewText.layoutName`. For a layout with one member use `Slide N`. For unit `slide` or `page` omit the separate member list. After the reference list in the details disclosure, add a visible heading and a `ul` with `aria-labelledby` only for nonempty coverage. Use one wrapping `li` per row. Key by sample, unit, index and target. Keep the order. Use text nodes and the existing spacing and colour tokens.

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web --pool=threads --maxWorkers=2 design-system-review.test.tsx`
Expected: PASS. Exit code 0.

Run: `corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 build && export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 test:ui-visual`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 test:design-systems`
Expected: exit code 0, or only failures that meet the suite baseline in Global Constraints. Record each retry.

- [x] **Step 7: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
