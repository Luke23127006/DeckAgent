# Task 142: Record who set each file use

Read this file to make file use independent of upload order and give user selections priority.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (file use and sources, FR-096.e, FR-099.e and FR-170)
- `apps/host/src/modules/design-systems/brand-files.store.ts` (`StoredFile`, `firstFreeUse`, `upload`, `remove`, `setUse` and `keptFiles`)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`HeldProposal`, `start`, `view` and `removeAsset`)
- `packages/presentation/design/src/brand-reading.ts` (`withBrandAssets`)
- `packages/contracts/src/design-systems.ts` (`BrandFileView` and `BrandFileUse`)
- `packages/contracts/src/design-system-validation.ts` (`brandFileSchema`, `reviewSchema` and `insightsSchema`)
- `apps/host/tests/design-system-review-rules.test.mjs` (`setup`, `need`, `upload` and `empty`)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (DeckAgent compatibility and Principles)

**Files:**
- Change: `apps/host/src/modules/design-systems/brand-files.store.ts` (`StoredFile`, `BrandKeptFile` and use assignment)
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`HeldProposal`, `start`, `view` and `removeAsset`)
- Change: `packages/contracts/src/design-systems.ts` (`BrandFileView`)
- Change: `packages/contracts/src/design-system-validation.ts` (`brandFileSchema` and `reviewSchema`)
- Test: `apps/host/tests/design-system-review-rules.test.mjs` (file uses)

**Interfaces:**
- Uses: `withBrandAssets(from: DesignSystem, reading: BrandReading, uses: readonly BrandAsset[], logo?: { readonly placement: LogoPlacement, readonly from: BrandSource | null } | 'none' | null): { readonly reading: BrandReading, readonly brandAssets: readonly BrandAsset[] }`.
- Keeps: `setUse(setupId: string, fileId: string, use: BrandFileUse | null): BrandFileList`, `list(setupId: string): BrandFileList` and `keptFiles(setupId: string): readonly BrandKeptFile[]`.
- Produces: private `suggestedUse(file: StoredFile): BrandFileUse | null` and `refreshUses(setup: Setup): void`.
- Add `readonly selected?: BrandFileUse | null` to `StoredFile` and `readonly useSource: 'words' | 'file'` to `BrandKeptFile`.
- Add `readonly useSource?: 'words' | 'file' | null` to `BrandFileView`. Use `exactOptional()` for old views.
- Add `fileUses?: { file: string, use: BrandFileUse, source: 'file' | 'words' }[]` to `DesignReview` via `reviewSchema`.
- Keep `fileUses` outside `insightsSchema`. Add `fileUses?: DesignReview['fileUses']` to `HeldProposal`.

**STOP when:** Task protocol only.

**Forbidden:** Infer user intent from upload position. Put the selection source in `BrandAsset`. Change a `todo` option. This task enables none.

- [x] **Step 1: Write the failing test**

Add the source rule (FR-170) to the header of `apps/host/tests/design-system-review-rules.test.mjs`. Insert these imports and append this test.

```js
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { decodeDesignSystemProposalView } from '@deckagent/host-contracts'

test('file roles follow explicit selections and unique names in either upload order', async t => {
  const font = await readFile(createRequire(import.meta.url).resolve('pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf'))
  const png = encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 200) })
  const inputs = [['Body.ttf', font], ['Face.ttf', font], ['screen.png', png], ['logo.png', png]]
  for (const order of [inputs, inputs.toReversed()]) {
    const { files, propose } = setup(t, [empty])
    for (const [name, bytes] of order) need((await upload(files, name, bytes)).state === 'ready', name)
    const rows = () => Object.fromEntries(files.list('import').files.map(f => [f.name, f]))
    assert.deepEqual([rows()['Body.ttf'].use, rows()['Face.ttf'].use], ['font.body', null])
    assert.deepEqual([rows()['screen.png'].use, rows()['logo.png'].use], [null, 'logo'])
    assert.equal(rows()['logo.png'].useSource, 'file')
    files.setUse('import', rows()['Face.ttf'].fileId, 'font.heading')
    files.setUse('import', rows()['screen.png'].fileId, 'logo')
    assert.equal(rows()['logo.png'].use, null)
    assert.equal(rows()['screen.png'].useSource, 'words')
    const { proposal: p } = decodeDesignSystemProposalView(await propose('Use these files.'))
    assert.deepEqual([p.sources['font.heading'], p.sources['font.body']], ['words', 'file'])
    assert.deepEqual(p.fileSources['font.heading'], { file: 'Face.ttf', location: 'font file' })
    assert.deepEqual(p.review.fileUses.find(x => x.use === 'logo'), { file: 'screen.png', use: 'logo', source: 'words' })
    assert.equal(p.logoPlacementFrom, null)
  }
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^file roles follow' apps/host/tests/design-system-review-rules.test.mjs`

Expected: FAIL. Exit code 1. The output contains `code: 'ERR_ASSERTION'` and `# todo 0`.

- [x] **Step 3: Replace the first free slot with explicit selection and name evidence**

Use this policy under the product owner's delegation. Name tokens protect recognizable roles without assigning arbitrary files by arrival.
Remove `firstFreeUse`. Split the lower-case basename without its extension on runs of nonalphanumeric characters.
Use whole tokens. Count distinct suggested roles. Use the first row that matches.

| Signal | Action |
| --- | --- |
| The file is unreadable or has no retained bytes | Give it no use. |
| The user set `selected`, including `null` | Keep that value. Use source `words`. |
| An image at most 262144 bytes contains the token `logo` | Suggest `logo`. |
| A font has a heading token (`head` or `heading`) and `body` | Give it no use. |
| A font has a heading token | Suggest `font.heading`. |
| A font contains `body` | Suggest `font.body`. |
| No row matches | Give the file no use. |

For each exclusive role, assign the suggestion only to a sole candidate without a user claim.
Use `file` for a suggestion and `null` for an unassigned file without a selection.
Keep multiple explicit references. Never set `reference` automatically.
After validation, record each selection, even the same value or `null`. Replace the stored object to change `selected`.
For an exclusive selection, set the displaced explicit selection to `null`.
Refresh after insertion, removal and selection. Return the refreshed view. Keep upload order for display only.

- [x] **Step 4: Copy each use into the review**

Use a strict Zod object for each review row. Use the existing use enum and file name bounds.
Create one row per non-null use in list order. Copy prior rows on a revision. Drop the matching role on asset removal.
Add the rows to the review in `view`. Keep them in the decoded report.
After `withBrandAssets`, set each new font source from `BrandKeptFile.useSource`. Retain its real `font file` citation.
Keep logo placement separate from logo selection. A reference selection gives no authority over its colors.
Keep the existing reason for each unused file.

- [x] **Step 5: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-system-files.test.mjs e2e/design-system-files.test.mjs e2e/design-system-save.test.mjs packages/contracts/tests/design-system-setup.test.mjs`

Expected: PASS. Exit code 0, `# fail 0` and `# todo 11`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`

Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
