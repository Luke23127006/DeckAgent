# Task 154: Check the reopened design

Read this file to check each saved definition and its own report when the Host reads them again.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (saved values, sources and checks, FR-097, FR-168, FR-171 and BR-017.V14)
- `apps/host/tests/design-system-creation.test.mjs` (`system`, `propose` and the SQLite reopen test)
- `apps/host/tests/design-systems.test.mjs` (stored rows and `DESIGN_SYSTEMS_UNREADABLE`)
- `apps/host/src/modules/design-systems/design-systems.service.ts` (`catalog`, `list` and `report`)
- `apps/host/src/modules/design-systems/design-systems.store.ts` (`rows` and `report`)
- `apps/host/src/modules/design-systems/design-review.ts` (`checkFinal`)
- `apps/host/src/modules/design-systems/design-draft.ts` (`DraftFields`)
- `packages/contracts/src/design-system-validation.ts` (`decodeDesignReport`)
- `apps/host/src/server.ts` (`brandAssets.deleteUnused`)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop)

**Files:**
- Change: `apps/host/src/modules/design-systems/design-systems.service.ts` (`catalog`, `report` and private `readCatalog`)
- Test: `apps/host/tests/design-system-creation.test.mjs` (inconsistent saved pairs)

**Interfaces:**
- Uses: `SqliteDesignSystemStore.rows(): readonly DesignSystemRow[]`, `SqliteDesignSystemStore.report(id: string): string | null`.
- Uses: `createDesignCatalog(custom: readonly unknown[]): DesignCatalog`, `decodeDesignReport(value: unknown): DesignImportReport | null`.
- Uses: `checkFinal(draft: DraftFields, report: DesignImportReport | null): string[]`. It calls `checkDesign` and `draftSnapshot`.
- Add `private readCatalog(): { catalog: DesignCatalog, reports: Map<string, DesignImportReport | null> }` to `DesignSystemService`.
- Keep `catalog(): DesignCatalog`, `list(): DesignSystemList` and `report(id: string): DesignImportReport | null` on this service.

**STOP when:** Task protocol only.

**Forbidden:** Change the schema, rewrite a row, substitute a built-in design, rerun the model or require the original uploads. Enable no `todo` tests.

- [x] **Step 1: Write the failing test**

Append this test to `apps/host/tests/design-system-creation.test.mjs`. Keep the successful reopen test with the `Face.ttf` citation. Keep FR-168 in the header.

```js
test('reopen checks a saved definition and report together without rewriting either', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'design-recheck-'))
  const path = join(dir, 'web.sqlite')
  let db = new SettingsDatabase(path)
  t.after(async () => { db.close(); await rm(dir, { recursive: true, force: true }) })
  const ds = system(db.db)
  const p = await propose(db.db, ds)
  const { saved } = ds.save(p, 'Annual', 0, null)
  const store = new SqliteDesignSystemStore(db.db)
  const original = JSON.parse(store.rows()[0].payload)
  const report = JSON.parse(store.report(saved.id))
  const cases = [
    [{ ...original, theme: { ...original.theme, 'color.text': original.theme['color.background'] } }, report],
    [original, { ...report, review: { ...report.review, questions: ['Which accent?'] } }],
    [original, { ...report, ruleSources: [] }],
  ]
  for (const [definition, metadata] of cases) {
    const payload = JSON.stringify(definition)
    const raw = JSON.stringify(metadata)
    db.db.prepare('UPDATE design_systems SET payload=? WHERE id=?').run(payload, saved.id)
    db.db.prepare('UPDATE design_system_imports SET report=? WHERE design_id=?').run(raw, saved.id)
    db.close()
    db = new SettingsDatabase(path)
    const reopened = system(db.db)
    for (const read of [() => reopened.catalog(), () => reopened.list(), () => reopened.report(saved.id)])
      assert.throws(read, { code: 'DESIGN_SYSTEMS_UNREADABLE' })
    const after = new SqliteDesignSystemStore(db.db)
    assert.equal(after.rows()[0].payload, payload)
    assert.equal(after.report(saved.id), raw)
    assert.equal(after.version(), 1)
  }
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^reopen checks a saved definition' apps/host/tests/design-system-creation.test.mjs`

Expected: FAIL. Exit code 1. The output contains `code: 'ERR_ASSERTION'` and `# todo 0`.

- [x] **Step 3: Read and check the saved pair**

Move the existing catalog parse and validation into `readCatalog`. Read each custom row and its report by ID.
Keep the original row ID, version and name in the catalog. Run `createDesignCatalog` before constructing `DraftFields`.
Skip built-in items. Supply the catalog fields with `frame: item.frame ?? []` and `slideLayout: item.slideLayout ?? null`.
Omit an absent profile. Decode each report once. Never read `report.from.id` as the ID of the saved row.
Run `checkFinal` for each pair. Preserve the `font file` citation when `words` and `review.fileUses` identify the font the user selected.
A logo in a reported design must have a placement. Check the placement source against the asset.
Require a non-null `logoPlacementFile` exactly when `logoPlacementFrom` is `file`.
Use these results before returning the catalog or metadata. Use the first row that matches.

| Signal | Action |
| --- | --- |
| Invalid JSON, invalid catalog or invalid report | Throw `new DesignSystemError('DESIGN_SYSTEMS_UNREADABLE')`. |
| A final check gives a blocker, or the logo check fails | Throw the same error. |
| The row has no report | Retain `null` for quick starts and old designs. Check their definition only. |
| An optional review field is absent | Preserve the old shape. Check the fields that exist. |
| There are only warnings or no findings | Return the checked item and its decoded report. |
| No row matches | Throw `new DesignSystemError('DESIGN_SYSTEMS_UNREADABLE')`. |

Keep the original handling of storage errors. A failed check must stop startup before unused asset deletion.
Check metadata consistency without opening source files. Preserve the pre-existing treatment of absent optional fields.

- [x] **Step 4: Use one read path**

Return `readCatalog().catalog` from `catalog`. Keep `list` on that path.
Return the report map entry from `report`. Distinguish a missing key from a null value with `Map.has`.
Throw `DESIGN_SYSTEM_NOT_FOUND` for an unknown ID. Never call the public `report` inside `readCatalog`.
Read again on each public call. Do not cache results across versions. Keep the write path unchanged.

- [x] **Step 5: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-creation.test.mjs apps/host/tests/design-systems.test.mjs apps/host/tests/design-characteristics.test.mjs e2e/design-system-save.test.mjs`

Expected: PASS. Exit code 0 and `# fail 0`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`

Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
