# Task 153: Check the final draft

Read this file to check the entire design after each edit and after the final logo placement.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (contrast, frame, layout, profile, sources and save, FR-099.j, BR-017.V9, V10, V14, FR-168, FR-170 and FR-171)
- `apps/host/tests/design-system-creation.test.mjs` (`createProposals`, `input`, `propose`, the PPTX upload and the SQLite reopen test)
- `apps/host/src/modules/design-systems/brand-files.store.ts` (`upload` and `setUse`), `apps/host/src/modules/design-systems/design-systems.service.ts` (`save`)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`view`, `proposed`, `review` and the four removal methods), `apps/host/src/modules/design-systems/design-review.ts` (`reviewProposal` and `checkDesign`)
- `packages/contracts/src/design-systems.ts` (`DesignSystemProposal` and `DesignImportReport`)
- `packages/presentation/design/src/catalog.ts` (`createDesignCatalog`), `packages/presentation/design/src/slide-frame.ts` (`contrast`)
- `packages/presentation/design/src/snapshot.ts` (`resolveDesign`, `decodeDesignSnapshot` and `designForLayout`)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop), `.agents/skills/codebase-design/SKILL.md` (DeckAgent compatibility and Principles)
- `.agents/skills/asd-ste100/SKILL.md` (Core Rewrite Rules)

**Files:**
- Create: `apps/host/src/modules/design-systems/design-draft.ts` (definition, placement and snapshot)
- Change: `apps/host/src/modules/design-systems/design-review.ts` (`checkDesign` and `reviewProposal`)
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`view`, `review`, `removeFrame`, `removeSlideLayout`, `removeAsset` and `removePreference`)
- Change: `apps/host/src/modules/design-systems/design-systems.service.ts` (`save`)
- Test: `apps/host/tests/design-system-creation.test.mjs` (frame contrast and the citation of a font the user selected)

**Interfaces:**
- Uses: `createDesignCatalog(custom: readonly unknown[]): DesignCatalog`, `resolveDesign(value?: unknown, catalog?: DesignCatalog): DesignSnapshot`.
- Uses: `decodeDesignSnapshot(value: unknown): DesignSnapshot`, `designForLayout(design: DesignSnapshot, layoutId: string): DesignSnapshot`, `contrast(a: string, b: string): number`.
- Keep `DesignSystemService.save(proposal: DesignSystemProposal, name: string | null, expectedVersion: number, logoPlacement: LogoPlacement | null): DesignSystemSaveResult`.
- Export the first four declarations from `design-draft.ts`. Export the last two from `design-review.ts`.

```ts
export type DraftFields = Pick<DesignSystemProposal, 'theme' | 'rules' | 'brandAssets' | 'frame' | 'slideLayout' | 'profile'>
export function draftDefinition(draft: DraftFields): Omit<DesignSystem, 'id' | 'version' | 'name'>
export function draftSnapshot(draft: DraftFields): DesignSnapshot
export function placeLogo(proposal: DesignSystemProposal, placement: LogoPlacement | null): DesignSystemProposal
export function checkDesign(draft: DraftFields, review?: DesignReview): { blocking: string[], warnings: string[] }
export function checkFinal(draft: DraftFields, report: DesignImportReport | null): string[]
```

**STOP when:** Task protocol only.

**Forbidden:** Store the snapshot, raw instructions or a preview in SQLite. Change the renderer, extraction or database schema. Enable no `todo` tests.

- [x] **Step 1: Write the failing tests**

In `apps/host/tests/design-system-creation.test.mjs`, include FR-099.j, FR-168, FR-170 and FR-171 in the header. Add `readFile` to the import from `node:fs/promises`. Import `createRequire` from `node:module`.
In `a reviewed proposal saves only the selected style with a separate report in web.sqlite`, replace `const proposal = await propose(settings.db, ds)` with this code.

```js
const files = new BrandFileStore({})
const font = await readFile(createRequire(import.meta.url).resolve('pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf'))
const face = await files.upload({ sessionId: 'import', name: 'Face.ttf', expectedRevision: 0, bytes: (async function* () { yield font })(), signal: new AbortController().signal })
if (face.state !== 'ready') throw new Error('Precondition failed: Face.ttf')
files.setUse('import', face.fileId, 'font.heading')
const proposal = await propose(settings.db, ds, files)
const wrong = { ...proposal, fileSources: { 'font.heading': { file: 'Other.ttf', location: 'font file' } } }
assert.throws(() => ds.save(wrong, 'Annual', 0, null), { code: 'DESIGN_PROPOSAL_CONFLICT' })
```

Keep all existing assertions. After `const report = reopened.report(saved.id)`, add both checks.
- `assert.equal(report.sources['font.heading'], 'words')`
- `assert.deepEqual(report.fileSources['font.heading'], { file: 'Face.ttf', location: 'font file' })`

Append this test to the same file.

```js
test('review checks frame contrast again after a text edit and after frame removal', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const ds = system(db.db)
  const files = new BrandFileStore({ parse: ({ name, bytes }) => extractAttachment(name, bytes) },
    readPptxPictures, readPptxStyle)
  const bytes = await samplePptx({
    logo: Uint8Array.of(1), other: Uint8Array.of(2),
    masterShapes: [['rect', 0, 0, 1219200, 685800, 'F26B1D']],
  })
  const file = await files.upload({ sessionId: 'import', name: 'frame.pptx', expectedRevision: 0,
    bytes: (async function* () { yield bytes })(), signal: new AbortController().signal })
  if (file.state !== 'ready') throw new Error('Precondition failed: frame upload')
  const runs = createProposals(db.db, ds, files)
  const first = await runs.start(input)
  if (first.proposal?.frame[0]?.fill !== '#F26B1D' || first.proposal.review.blocking.length)
    throw new Error('Precondition failed: readable frame')
  const changed = runs.review(first.requestId, { theme: { 'color.text': '#555555' } }).proposal
  assert.deepEqual(changed.review.blocking, ['Increase contrast between color.text and the frame.'])
  const stale = { ...changed, review: first.proposal.review }
  assert.throws(() => ds.save(stale, 'Annual', 0, null), { code: 'DESIGN_PROPOSAL_CONFLICT' })
  assert.equal(ds.version(), 0)
  const clean = runs.removeFrame(first.requestId).proposal
  assert.deepEqual(clean.review.blocking, [])
  assert.equal(clean.frameFile, null)
  assert.equal(ds.save(clean, 'Annual', 0, null).saved.version, 1)
})
```

- [x] **Step 2: Run the tests and check the failures**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^(a reviewed proposal saves only the selected style|review checks frame contrast)' apps/host/tests/design-system-creation.test.mjs`
Expected: FAIL. Exit code 1, `# fail 2` and `# todo 0`. Both tests give `ERR_ASSERTION`.

- [x] **Step 3: Build one definition and snapshot**

- Move the existing definition construction from `save` to `draftDefinition`. Include rules, theme and assets. Omit an empty frame, a null layout and an absent profile.
- In `draftSnapshot` add `{ id: 'draft', version: 1, name: 'Draft' }` to the definition. Call `createDesignCatalog` with this single entry. Resolve `{ designSystem: { id: 'draft', version: 1 } }` against it.
- Return `decodeDesignSnapshot` of that result. Keep the profile outside the snapshot. Check it in the catalog with its rules.
- Move the placement and source update from `save` to `placeLogo`. Copy the changed paths. Keep an unchanged citation. Keep an unplaced logo in the editable draft. Do not set a default corner.

- [x] **Step 4: Check every returned draft**

- Run `reviewProposal` from `view` after a reading, a revision, an edit and each removal. Rebuild the review from the current fields.
- Pass the current layout requirements and exclusions to `checkDesign`. Remove duplicate checks from `reviewProposal`. Keep all checks of active instructions, conflicts, no change, questions, type order and warnings.
- Use `draftSnapshot` in `checkDesign`. Keep the base contrast checks. Inspect the effective frame of each layout. Use `designForLayout` with `title-body`, `cover` and `section`. Closing uses the cover.
- Apply all matching rows. Deduplicate messages in this order.

| Signal | Action |
| --- | --- |
| Catalog or snapshot validation throws `DesignError` | Block with `Check the design values.` Keep the editable proposal. |
| A required layout is missing | Block with `Review the required layout <id>.` Substitute the layout ID. |
| An excluded layout is present | Block with `Remove the excluded layout <id>.` Substitute the layout ID. |
| A fill has contrast below `MIN_CONTRAST` against the effective text | Block with `Increase contrast between color.text and the frame.` |
| A logo and chrome share a corner | Block with `Move the logo to another corner.` |
| No row matches | Add no blocker. |

- Ignore null fills. For opacity use `Math.round(alpha * fill + (1 - alpha) * background)` per RGB channel. Use 1 for absent opacity. Check both background endpoints of a gradient. Preserve the catalog checks of the slide styles.
- Clear the source rows of removed items. Keep unrelated questions and evidence. Allow a later edit to clear a resolved blocker.

- [x] **Step 5: Check the exact data for the write**

- In `save` retain the name check. Apply `placeLogo` before the final checks. Separate the report fields from the placed draft.
- Call `checkFinal` before any write. Compute `checkDesign` again. For a null report check only the definition and its effective styles.
- Include existing review blockers, conflicts and open questions. Check the number of rule sources against the rules.
- Require exactly one `fileSources[role]` citation when `sources[role] === 'file'`. Block citations for `kept` and `inferred` roles.
- For `words`, allow a citation only for a font the user selected for that role. Match `{ file: asset.name, location: 'font file' }` to the font in `draft.brandAssets` with `asset.role === role`. Require `{ file: asset.name, use: role, source: 'words' }` in `report.review?.fileUses` for this exception.
- Return an empty array for success. Reject any blocker with `DESIGN_PROPOSAL_CONFLICT`. Keep `DESIGN_LOGO_PLACEMENT_MISSING` for a missing placement.
- Use `draftDefinition` of the checked draft for the payload. Keep the report decoder, transaction and stale version checks.

- [x] **Step 6: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-creation.test.mjs apps/host/tests/design-system-review-rules.test.mjs e2e/design-system-save.test.mjs`
Expected: PASS. Exit code 0, `# fail 0` and `# todo 0`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 7: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
