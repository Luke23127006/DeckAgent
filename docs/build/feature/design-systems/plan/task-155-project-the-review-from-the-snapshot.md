# Task 155: Project the review from the snapshot

Read this file to give the review and the saved detail the effective cover and content values of one snapshot.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (review, cover, frame and profile, FR-096, BR-017.V9, V10, V14 and FR-171)
- `apps/host/src/modules/design-systems/design-draft.ts` (`draftSnapshot`)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`view` and `proposed`), `apps/host/src/modules/design-systems/design-systems.service.ts` (`list` and `save`)
- `packages/presentation/design/src/snapshot.ts` (`resolveDesign` and `designForLayout`)
- `packages/contracts/src/design-systems.ts` (`DesignSystemView`, `DesignSystemProposal` and `DesignImportReport`)
- `packages/contracts/src/design-system-validation.ts` (`designSystemViewSchema`, `proposalFields` and `reportSchema`)
- `apps/host/tests/design-system-creation.test.mjs` (`propose`, `createProposals` and the reopened design)
- `packages/contracts/src/index.ts` (design system type exports)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (DeckAgent compatibility and Principles)

**Files:**
- Change: `packages/contracts/src/design-systems.ts` (`DesignSlidePreview`, `DesignDraftPreview`, `DesignSystemProposal`, `DesignSystemView` and `DesignImportReport`)
- Change: `packages/contracts/src/index.ts` (design type exports)
- Change: `packages/contracts/src/design-system-validation.ts` (`designSystemViewSchema`, `proposalFields` and `reportSchema`)
- Change: `apps/host/src/modules/design-systems/design-draft.ts` (`draftPreview`)
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`view`)
- Change: `apps/host/src/modules/design-systems/design-systems.service.ts` (`list` and `save`)
- Test: `apps/host/tests/design-system-creation.test.mjs` (review and saved preview)

**Interfaces:**
- Uses: `draftSnapshot(draft: DraftFields): DesignSnapshot` and `designForLayout(design: DesignSnapshot, layoutId: string): DesignSnapshot`.
- Uses: `DesignSystemProposals.view(requestId: string): DesignSystemProposalView`, `DesignSystemService.list(): DesignSystemList`.
- Export these types from `design-systems.ts` and `index.ts`. Add `readonly preview?: DesignDraftPreview` to `DesignSystemProposal` and `DesignSystemView`.

```ts
export type DesignSlidePreview = Pick<DesignSystemProposal, 'theme' | 'brandAssets' | 'frame' | 'slideLayout'>
export type DesignDraftPreview = { readonly cover: DesignSlidePreview, readonly content: DesignSlidePreview }
```

- Export `draftPreview(draft: DraftFields): DesignDraftPreview` from `design-draft.ts`.
- Omit `preview` in `DesignImportReport`. Keep `decodeDesignSystemProposalView(value: unknown): DesignSystemProposalView` and `decodeDesignSystemList(value: unknown): DesignSystemList`.

**STOP when:** Task protocol only.

**Forbidden:** Change snapshots, fingerprints, deck output, pricing or model input. Store preview fields in a payload or a report. Enable no `todo` tests.

- [x] **Step 1: Write the failing test**

Add `designForLayout` to the import from `@deckagent/design` in `apps/host/tests/design-system-creation.test.mjs`.
Append this test. Add the preview requirement to the header.

```js
test('review and saved detail use the same cover and content as the resolved design', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const ds = system(db.db)
  const initial = await propose(db.db, ds)
  const frame = [{ kind: 'rect', x: 0, y: 0, width: 0.2, height: 0.1, fill: '#EEEEEE' }]
  const cover = { background: '#112233', text: '#FFFFFF', align: 'center', frame: false, gradient: '#223344' }
  const { saved: from } = ds.save({
    ...initial, frame, frameFrom: 'kept', slideLayoutFrom: 'kept',
    slideLayout: { margin: 48, titleAlign: 'left', cover },
  }, 'Source', 0, null)
  const runs = createProposals(db.db, ds, new BrandFileStore({}))
  const { requestId } = await runs.start({ ...input, from })
  const next = runs.review(requestId, { theme: { 'color.accent': '#123456' } })
  const p = decodeDesignSystemProposalView(next).proposal
  assert.ok(p.preview)
  assert.equal(p.preview.cover.theme['color.background'], '#112233')
  assert.equal(p.preview.cover.slideLayout.titleAlign, 'center')
  assert.deepEqual(p.preview.cover.frame, [])
  assert.deepEqual(p.preview.content.frame, frame)
  assert.equal(p.preview.content.theme['color.accent'], '#123456')
  const { saved } = ds.save(p, 'Copy', 1, null)
  const snap = resolveDesign({ designSystem: saved }, ds.catalog())
  const wire = s => ({ theme: s.theme, brandAssets: s.brandAssets,
    frame: s.frame ?? [], slideLayout: s.slideLayout ?? null })
  assert.deepEqual(p.preview, {
    cover: wire(designForLayout(snap, 'cover')), content: wire(designForLayout(snap, 'title-body')),
  })
  const item = decodeDesignSystemList(ds.list()).designSystems.find(row => row.id === saved.id)
  assert.deepEqual(item.preview, p.preview)
  assert.equal('preview' in ds.report(saved.id), false)
  const row = new SqliteDesignSystemStore(db.db).rows().find(entry => entry.id === saved.id)
  assert.equal('preview' in JSON.parse(row.payload), false)
  assert.throws(() => decodeDesignSystemProposalView({
    ...next, proposal: { ...p, preview: { ...p.preview, cover: { ...p.preview.cover, raw: true } } },
  }))
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^review and saved detail' apps/host/tests/design-system-creation.test.mjs`

Expected: FAIL. Exit code 1. The output contains `code: 'ERR_ASSERTION'` and `# todo 0`.

- [x] **Step 3: Add a transient response field**

Before `designSystemViewSchema` define a strict `slidePreviewSchema`.
Use `themeSchema`, `brandAssetsSchema`, `frameListSchema` and `slideLayoutSchema.nullable()` in field order.
Define strict `draftPreviewSchema` with `cover` and `content`. Use `draftPreviewSchema.exactOptional()` on both response types.
Exclude `preview` in `reportSchema` and the metadata destructure in `save`. Never accept preview data in a write request.

- [x] **Step 4: Create the projection at the response boundary**

Call `draftSnapshot` once in `draftPreview`. Call `designForLayout` for `cover` and `title-body` on this exact snapshot.
Copy only the four fields of `DesignSlidePreview`. Use `[]` for an absent frame and `null` for an absent layout.
Keep the effective title alignment, gradient and logo. Do not reconstruct a slide kind from the theme.
Keep the profile, rules and validation results on the enclosing proposal.

| Signal | Action |
| --- | --- |
| A proposed view has a valid snapshot, including a draft with questions | Compute `preview` on the current proposal after review. |
| Snapshot construction throws `DesignError` in review | Keep the validation blocker. Omit the preview. |
| A custom system passed the read checks | Use `draftPreview` on the corresponding list item with a nullable layout. |
| A built-in item or a view without a proposal | Omit `preview`. |
| No row matches | Omit `preview`. |

Apply the same path to every returned edit and removal. Never read a previous projection as input.
Keep the saved list projection outside the catalog. Preserve old responses without the optional field.

- [x] **Step 5: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-creation.test.mjs apps/host/tests/design-systems.test.mjs apps/host/tests/design-system-review-rules.test.mjs e2e/design-system-save.test.mjs e2e/design-system-slide-layout.test.mjs`

Expected: PASS. Exit code 0 and `# fail 0`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`

Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
