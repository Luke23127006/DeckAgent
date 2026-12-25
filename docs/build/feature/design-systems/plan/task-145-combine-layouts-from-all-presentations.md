# Task 145: Combine layouts from all presentations

Read this file to combine the layout evidence from every sample deck without joining their slide sequences.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (sample layout, geometry and sources, FR-099.k, BR-017.V14, FR-166 and FR-168)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`firstSlideLayout`, `ProposalSlideLayout`, `proposalSlideLayout`, `start` and `view`)
- `apps/host/src/modules/design-systems/brand-files.store.ts` (`PptxSample`)
- `packages/presentation/design/src/slide-layout.ts` (`slideLayoutFromSlides`)
- `apps/host/src/modules/design-systems/design-profile.ts` (`proposalProfile`)
- `packages/contracts/src/design-system-validation.ts` (`reviewSchema` and `brandSourceSchema`)
- `apps/host/tests/design-system-creation.test.mjs` (`system`, `createProposals`, `input` and `samplePptx`)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (DeckAgent compatibility and Principles)
- `.agents/skills/asd-ste100/SKILL.md` (Core Rewrite Rules)

**Files:**
- Create: `apps/host/src/modules/design-systems/sample-layouts.ts` (layout voting and ratio)
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (remove `firstSlideLayout`, change `ProposalSlideLayout`, `proposalSlideLayout`, `start`, `view` and `removeSlideLayout`)
- Change: `packages/contracts/src/design-system-validation.ts` (`reviewSchema` and `brandSourceSchema`)
- Test: `apps/host/tests/design-system-creation.test.mjs` (multiple PPTX files)

**Interfaces:**
- Uses: `BrandFileStore.pptxSlides(setupId: string): readonly PptxSample[]`, with `name`, `hash`, `slides` and optional `aspectRatio`.
- Uses: `slideLayoutFromSlides(file: string, slides: readonly PptxSlideFacts[]): SlideLayoutReading | null`.
- Produces: move `brandSourceSchema` before `reviewSchema`. Add `layoutSources?: { field: string, from: BrandSource }[]` only to `reviewSchema`.
- Export these interfaces from `sample-layouts.ts` inside the Host module.

```ts
export type LayoutSource = { field: string, from: BrandSource }
export function sampleLayouts(files: readonly PptxSample[], corner: ChromeItem['corner'] | undefined): {
  readings: SlideLayoutReading[]
  layout: SlideLayout | null
  sources: LayoutSource[]
  ratio: Characteristic | null
}
```

- Keep `proposalSlideLayout(from: DesignSystem, reading: SlideLayoutReading | null, logoCorner: ChromeItem['corner'] | undefined): ProposalSlideLayout` for individual diagnostics.
- Add `readonly sources?: LayoutSource[]` to `ProposalSlideLayout`. Use a strict row with `field: nonEmptyText` and `from: brandSourceSchema`.

**STOP when:** A new key would exceed the 500 items of the characteristics schema. Record the case. Do not discard an item.

**Forbidden:** Change the single-file layout algorithm, frame selection, deck rendering or theme slots. Enable no `todo` tests.

- [x] **Step 1: Write the failing test**

Append the test to `apps/host/tests/design-system-creation.test.mjs`. Add the layout requirements and the in-memory store to its header.

```js
test('two decks supply separate cover and section styles in either order', async t => {
  const title = color => ['rect', 609600, 457200, 10972800, 914400, null,
    { text: 'Title', font: 'Arial', size: 3600, color }]
  const deck = backgrounds => samplePptx({
    logo: Uint8Array.of(1), other: Uint8Array.of(2), backgrounds,
    slides: backgrounds.map(() => []),
    slideShapes: backgrounds.map(bg => [title(bg === 'FFFFFF' ? '111111' : 'FFFFFF')]),
  })
  const a = await deck(['111111', 'FFFFFF', 'FFFFFF'])
  const b = await deck(['FFFFFF', 'FFFFFF', 'FFFFFF', '222222'])
  const pairs = [['a.pptx', a], ['b.pptx', b]]
  for (const order of [pairs, pairs.toReversed()]) {
    const db = new SettingsDatabase(':memory:')
    t.after(() => db.close())
    const files = new BrandFileStore({ parse: ({ name, bytes }) => extractAttachment(name, bytes) },
      readPptxPictures, readPptxStyle)
    for (const [name, data] of order) {
      const file = await files.upload({ sessionId: 'import', name, expectedRevision: 0,
        signal: new AbortController().signal, bytes: (async function* () { yield data })() })
      if (file.state !== 'ready') throw new Error('Precondition failed: ' + name)
    }
    const runs = createProposals(db.db, system(db.db), files)
    const { proposal: p } = decodeDesignSystemProposalView(await runs.start(input))
    assert.equal(p.slideLayout.cover?.background, '#111111')
    assert.equal(p.slideLayout.section?.background, '#222222')
    assert.equal(p.slideLayout.margin, 64)
    assert.equal(p.review.layoutSources.find(x => x.field === 'section').from.file, 'b.pptx')
    const ratio = p.profile.characteristics.items.find(x => x.key === 'geometry.aspect-ratio')
    assert.equal(ratio.value, 16 / 9)
    assert.equal(ratio.provenance.file, 'a.pptx')
  }
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^two decks supply separate' apps/host/tests/design-system-creation.test.mjs`

Expected: FAIL. Exit code 1. The output contains `code: 'ERR_ASSERTION'` and `# todo 0`.

- [x] **Step 3: Combine independent layout readings**

Sort samples by ascending UTF-16 name, then SHA-256 hash. Use this order for the profile slide input too.
Call `slideLayoutFromSlides` once per file. Keep each non-null reading. Never use the flat profile array for this call.
Vote separately for `margin`, `titleAlign`, `cover`, `section` and each chrome role.
Each deck gives one vote per present field. Count identical JSON values. Use the highest count.
Break ties by the first supporting sample in sorted order. Use that sample for the citation.
The product owner delegated this rule. It prevents a long deck from suppressing a distinct style in a short deck.
Keep observed differences nonblocking. Apply the following rules in field order.

| Signal | Action |
| --- | --- |
| A chrome candidate uses the logo corner | Omit it before voting. Retain its individual diagnostic. |
| A winning chrome corner already has a role | Keep the earlier role. Record `SHARED_CORNER_REASON` with the losing source. |
| A field has a winner | Record the value and one row with its field name and `reading.from`. |
| All fields lack winners | Keep the starting layout and its existing fallback semantics. |
| No row matches | Omit the field from the combined layout. |

Use `chrome.page-number`, `chrome.deck-title` and `chrome.section-title` in this order.
Use the first winning citation for `slideLayoutFile`. Put all winning rows in `review.layoutSources`.
Collect `notUsed` from `proposalSlideLayout` for every valid reading. Keep its per-file exclusions.
Reuse the combined result on revisions. Clear its citations on removal.

- [x] **Step 4: Record the aspect ratio as a characteristic**

Vote once per file with a ratio, including decks without a layout. Use the same order and tie rule.
For the winner, use this item with its actual ratio, name and hash.

```ts
{ key: 'geometry.aspect-ratio', status: 'known', value: aspectRatio,
  provenance: { kind: 'declared', file: name, locator: 'p:sldSz', method: 'ooxml.sldSz', scope: 'all', hash } }
```

Merge by key into `profile.characteristics.items` after `proposalProfile`. Keep version 1, other items and prior user evidence.
For a missing profile, start with empty layouts, tokens and visual fields and one preferred kind per rule.
Keep the starting item when no sample supplies a ratio. Never change the output viewport.

- [x] **Step 5: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-creation.test.mjs apps/host/tests/design-characteristics.test.mjs e2e/design-system-slide-layout.test.mjs e2e/design-system-frame.test.mjs`

Expected: PASS. Exit code 0 and `# fail 0`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`

Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
