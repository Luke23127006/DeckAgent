# Task 170: Warn about missing Vietnamese letters

Read this file to learn the steps of Task 170, which adds a review warning for a kept font file without Vietnamese letters.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (FR-099.e, FR-099.f, BR-017.V6)
- `apps/host/src/modules/design-systems/brand-files.store.ts` (`keptFiles`, `BrandKeptFile`)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`HeldProposal`, `view`)
- `apps/host/tests/design-system-creation.test.mjs` (`createProposals`, `input`, `system` and the upload of `Face.ttf`)
- `apps/host/tests/fixtures/synthetic-font.mjs` (`syntheticSfnt`)
- `.agents/skills/tdd/SKILL.md` (Rules of the loop)

**Files:**
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`view`)
- Test: `apps/host/tests/design-system-creation.test.mjs`

**Interfaces:**
- Uses: `BrandFileStore.keptFiles(setupId: string): readonly BrandKeptFile[]`. `BrandKeptFile.vietnameseMissing?: number` is the count of the 134 Vietnamese letters without a glyph. Only a font file has it.
- Keep the type of `review.warnings` (`readonly string[]`).

**STOP when:** a test that is not in `Files` fails because of the new warning. An example is a test that compares the full list of review warnings for a font of `pdfjs-dist/standard_fonts`.

**Forbidden:** reject a font for missing Vietnamese letters. Block the save for this warning.

## Decisions of this task

The warning does not block the save. The owner approved this product decision on 19 December 2026.

At each call, `view` reads `keptFiles(setupId)` of the setup of the proposal. Thus a revision keeps the warning. For each kept font file with `vietnameseMissing` above 0 whose name and role are still in `brandAssets` of the proposal, `view` adds this text to `review.warnings`: `The font file <name> for <role> has no glyph for <N> Vietnamese letters.` Remove duplicate texts. Put these warnings after the other warnings.

- [x] **Step 1: Write the failing test**

In `apps/host/tests/design-system-creation.test.mjs`, add `import { syntheticSfnt } from './fixtures/synthetic-font.mjs'` and this test at the end:

```js
test('a font without Vietnamese letters gives a review warning', async t => {
  const settings = new SettingsDatabase(':memory:')
  t.after(() => settings.close())
  const files = new BrandFileStore({})
  const plain = await files.upload({
    sessionId: 'import',
    name: 'Plain.ttf',
    expectedRevision: 0,
    bytes: (async function* () {
      yield syntheticSfnt()
    })(),
    signal: new AbortController().signal,
  })
  if (plain.state !== 'ready') throw new Error('Precondition failed: Plain.ttf')
  files.setUse('import', plain.fileId, 'font.body')
  const result = decodeDesignSystemProposalView(await createProposals(settings.db, system(settings.db), files).start(input))
  assert.ok(
    result.proposal.review.warnings.includes('The font file Plain.ttf for font.body has no glyph for 134 Vietnamese letters.'),
  )
  assert.deepEqual(result.proposal.review.blocking, [])
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-creation.test.mjs`
Expected: FAIL. Exit code 1 and `not ok` for `a font without Vietnamese letters gives a review warning`.

- [x] **Step 3: Add the warning in `view`**

Apply the decisions of this task.

- [x] **Step 4: Run the tests and the checks**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-creation.test.mjs apps/host/tests/design-system-review-rules.test.mjs e2e/design-system-files.test.mjs e2e/design-system-save.test.mjs`
Expected: PASS. Exit code 0 and `# fail 0`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 test:design-systems`
Expected: exit code 0, or only failures that obey the suite baseline of the README.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
