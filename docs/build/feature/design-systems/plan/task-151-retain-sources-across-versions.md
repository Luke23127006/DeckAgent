# Task 151: Retain sources across versions

Read this file to keep the original evidence for unchanged values after a save and a database reopen.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (retained values and evidence, FR-097, FR-097.d and FR-168)
- `apps/host/src/modules/design-systems/design-systems.service.ts` (`catalog`, `report` and `save`)
- `apps/host/src/modules/design-systems/design-systems.store.ts` (`report` and `saveDesignSystem`)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`DesignSystemProposalsOptions`, `start`, `view` and `review`)
- `apps/host/src/modules/design-systems/design-review.ts` (`retainEvidence` and `reviewProposal`)
- `apps/host/src/modules/design-systems/design-evidence.ts` (`attributeTheme` and `themeMethods`)
- `apps/host/src/server.ts` (`createHostOptions`, the proposal constructor)
- `apps/host/tests/design-system-creation.test.mjs` (`createProposals`, `system` and the database reopen test)
- `apps/host/tests/design-system-review-rules.test.mjs` (`setup`)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (DeckAgent compatibility and Principles)

**Files:**
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`DesignSystemProposalsOptions`, `HeldProposal`, `start`, `view` and `review`)
- Change: `apps/host/src/modules/design-systems/design-evidence.ts` (copy evidence for unchanged values)
- Change: `apps/host/src/modules/design-systems/design-review.ts` (`retainEvidence` and `reviewProposal`)
- Change: `apps/host/src/server.ts` (`createHostOptions`)
- Test: `apps/host/tests/design-system-creation.test.mjs` (proposal constructors and version test)
- Test: `apps/host/tests/design-system-review-rules.test.mjs` (`setup`, inject the report reader)

**Interfaces:**
- Uses: `DesignSystemService.report(id: string): DesignImportReport | null` and `catalog(): DesignCatalog`.
- Uses: `DesignSystemService.save(proposal: DesignSystemProposal, name: string | null, expectedVersion: number, logoPlacement: LogoPlacement | null): DesignSystemSaveResult`.
- Add `readonly report: (id: string) => DesignImportReport | null` to `DesignSystemProposalsOptions`.
- Add `readonly originReport: DesignImportReport | null` to `HeldProposal`.
- Export `inheritEvidence(from: DesignSystem, report: DesignImportReport | null, reading: BrandReading): BrandReading` from `design-evidence.ts`.
- Keep `retainEvidence(prior: BrandReading, reading: BrandReading): BrandReading` and `DesignImportReport` unchanged.

**STOP when:** Task protocol only.

**Forbidden:** Read the next version as the original. Copy raw files into SQLite. Change the database schema or the render snapshot. Enable no `todo` tests.

- [x] **Step 1: Write the failing test**

In `apps/host/tests/design-system-creation.test.mjs`, inject `report: id => systems.report(id)` beside the catalog in `createProposals`.
Use `report: id => service.report(id)` in the failure recovery test and in `setup` of `apps/host/tests/design-system-review-rules.test.mjs`.
Add the version requirement to the header of `apps/host/tests/design-system-creation.test.mjs`. Append this test there.

```js
test('unchanged citations survive another save and a database reopen', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'brand-sources-'))
  const path = join(dir, 'web.sqlite')
  let db = new SettingsDatabase(path)
  t.after(async () => {
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  const files = new BrandFileStore({ parse: ({ name, bytes }) => extractAttachment(name, bytes) })
  const file = await files.upload({
    sessionId: 'import', name: 'brand.md', expectedRevision: 0, signal: new AbortController().signal,
    bytes: (async function* () { yield Buffer.from('Accent #E4572E. Text #222222.') })(),
  })
  if (file.state !== 'ready') throw new Error('Precondition failed: brand.md')
  const source = { file: 'brand.md', location: 'lines 1-1' }
  const ds = system(db.db)
  const first = createProposals(db.db, ds, files, {
    ...reading, theme: { 'color.accent': '#E4572E', 'color.text': '#222222' },
    fileSources: { 'color.accent': source, 'color.text': source },
  })
  const view = await first.start(input)
  const from = ds.save(view.proposal, 'Annual', 0, null).saved
  db.close()
  db = new SettingsDatabase(path)
  const reopened = system(db.db)
  const second = createProposals(db.db, reopened, new BrandFileStore({}), {
    ...reading, theme: { 'color.accent': '#e4572e', 'color.text': '#141414' },
  })
  const value = await second.start({ ...input, from, change: true, words: 'Text color #141414.' })
  const p = decodeDesignSystemProposalView(value).proposal
  assert.deepEqual(p.fileSources, { 'color.accent': source })
  assert.equal(p.sources['color.accent'], 'file')
  assert.equal(p.sources['color.text'], 'words')
  const next = reopened.save(p, null, 1, null)
  assert.deepEqual(next.saved, { id: from.id, version: 2 })
  db.close()
  db = new SettingsDatabase(path)
  const report = decodeDesignReport(system(db.db).report(from.id))
  assert.deepEqual(report.fileSources, { 'color.accent': source })
  assert.equal(report.review.methods['color.accent'], 'file.text')
  assert.deepEqual(report.review.inferred, [])
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^unchanged citations survive' apps/host/tests/design-system-creation.test.mjs`

Expected: FAIL. Exit code 1. The output contains `code: 'ERR_ASSERTION'` and `# todo 0`.

- [x] **Step 3: Bind the source report to the starting revision**

Wire `report: id => runtime.designSystems.report(id)` beside `catalog` in `createHostOptions`.
Read the current report synchronously after the exact ID and version check. Never use `report.from.version` as the saved version.
Use `null` for a deck start or a built-in start. Accept a custom system without an import report.
For a revision retain the held origin. Never send saved metadata to the model.

Apply `inheritEvidence` after checking current citations, assets and final rule order. Use it on the first reading of a saved system.
Use `retainEvidence` on subsequent turns. Compare normalized colors in uppercase and other values by exact equality.
Apply these rules to both copies.

| Signal | Action |
| --- | --- |
| A new explicit selection changes who assigned an asset role | Record the new selection and the actual file. |
| A value equals its predecessor and has prior evidence | Restore its source, citation, method and inference status, even on a model echo. |
| A value changes | Use only the current evidence. Delete stale citations, method and edit markers for this role. |
| No predecessor exists | Keep the current evidence. |
| No row matches | Keep the current evidence. |

Carry prior methods in `view` for unchanged roles. Preserve user edits as `user.edit` without treating them as a new edit.
Rebuild `review.inferred` from the restored sources. Compare the current and starting theme for the no-change check.
Use the same comparison for direct edits, including case-only edits.
Keep rule citations by exact text and occurrence order. Preserve their kinds.
Keep asset use rows only for matching asset ID and role. Keep layout source rows only for retained fields.
Preserve the existing `kept` indicators for inherited frames and layouts.
Do not recheck a saved citation against another setup. Never inherit old blockers, questions, conflicts or unrelated exclusions.
Keep the current report write inside `saveDesignSystem`. Do not carry evidence into the render payload.

- [x] **Step 4: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-creation.test.mjs apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-characteristics.test.mjs e2e/design-system-save.test.mjs`

Expected: PASS. Exit code 0, `# fail 0` and `# todo 1`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`

Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
