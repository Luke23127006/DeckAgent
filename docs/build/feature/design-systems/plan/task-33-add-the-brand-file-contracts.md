# Task 33: Add the brand file contracts

Read this file to add the brand file types, the file sources and their decoders to `@deckagent/host-contracts` (Task 33).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `packages/contracts/src/design-systems.ts` (the types `DesignSystemNotUsed`, `DesignSystemProposal`, `DesignSystemProposalStart`)
- `packages/contracts/src/design-system-validation.ts` (the schemas `proposalStartSchema`, `proposalSchema` and the function `decodeDesignSystemProposalStart`)
- `packages/contracts/src/index.ts` (the export blocks of `design-systems.ts` and `design-system-validation.ts`)
- `packages/contracts/tests/design-system-setup.test.mjs`

**Files:**
- Change: `packages/contracts/src/design-systems.ts`
- Change: `packages/contracts/src/design-system-validation.ts`
- Change: `packages/contracts/src/index.ts`
- Test: `packages/contracts/tests/design-system-setup.test.mjs`

**Interfaces:**
- Produces in `design-systems.ts`:

```ts
export type BrandFileState = 'ready' | 'rejected'
export interface BrandFileView {
  readonly fileId: string
  readonly name: string
  readonly byteSize: number
  readonly state: BrandFileState
  readonly rejectionCode: string | null
  readonly read: boolean
}
export interface BrandFileList {
  readonly setupId: string
  readonly files: readonly BrandFileView[]
}
export interface BrandSource {
  readonly file: string
  readonly location: string
}
```

- Changes in `design-systems.ts`: `DesignSystemNotUsed` item `kind: 'other'` gets `readonly from: BrandSource | null`. `DesignSystemProposal.sources` has the values `'kept' | 'words' | 'file'`. `DesignSystemProposal` gets `readonly fileSources: Readonly<Partial<Record<DesignSystemThemeRole, BrandSource>>>` and `readonly ruleSources: readonly (BrandSource | null)[]`.
- Produces in `design-system-validation.ts`: `decodeBrandFileView(value: unknown): BrandFileView` and `decodeBrandFileList(value: unknown): BrandFileList`. Both throw through `invalidResponse()` for a value that does not match. Export both from `index.ts`, and export the types `BrandFileList`, `BrandFileState`, `BrandFileView` and `BrandSource`.

**STOP when:** Task protocol, and also: `corepack pnpm@11.28.5 exec tsc -b packages/contracts` gives an exit code that is not 0 after Step 3. Do not run `build` in this task: `apps/host` does not compile until Task 34.

**Forbidden:** Do not change `apps/host/`, `apps/web/` or `packages/presentation/`.

- [x] **Step 1: Write the failing tests**

In `packages/contracts/tests/design-system-setup.test.mjs`, import `decodeBrandFileList` and `decodeBrandFileView` from `../lib/index.js`. In the object `proposal`, add `fileSources: {}` and `ruleSources: [null]`, and add `from: null` to the first item of `notUsed`. Keep `sources` as it is. Add the object `fileProposal`, built as `{ ...proposal, sources: { ...sources, 'color.accent': 'file' }, fileSources: { 'color.accent': { file: 'brand.pdf', location: 'p. 3' } }, ruleSources: [{ file: 'brand.pdf', location: 'p. 4' }] }`.

Change the test `A reading start has ...`: the `words` value `'   '` is now valid. Remove it from the refused list, and add an assertion that `decodeDesignSystemProposalStart({ ...start, words: '   ' }).words` equals `'   '`.

Add these tests:

```js
const file = { fileId: 'bf-1', name: 'brand.pdf', byteSize: 2048, state: 'ready', rejectionCode: null, read: true }
const rejectedFile = { ...file, fileId: 'bf-2', name: 'a.exe', state: 'rejected', rejectionCode: 'ATTACHMENT_TYPE_UNSUPPORTED', read: false }

test('A brand file has an ID, a name, a size, a state and a rejection code only when it is rejected', () => {
  assert.deepEqual(decodeBrandFileView(file), file)
  assert.deepEqual(decodeBrandFileView(rejectedFile), rejectedFile)
  for (const value of [
    { ...file, fileId: 'file-1' },
    { ...file, name: '' },
    { ...file, byteSize: -1 },
    { ...file, state: 'rejected' },
    { ...rejectedFile, rejectionCode: null },
    { ...rejectedFile, read: true },
    { ...file, extra: true },
  ])
    assert.throws(() => decodeBrandFileView(value), /INVALID_RESPONSE/)
})

test('A brand file list has the setup ID and the files', () => {
  const list = { setupId: 'setup-1', files: [file, rejectedFile] }
  assert.deepEqual(decodeBrandFileList(list), list)
  assert.throws(() => decodeBrandFileList({ setupId: 'setup 1', files: [] }), /INVALID_RESPONSE/)
  assert.throws(() => decodeBrandFileList({ setupId: 'setup-1', files: [{ ...file, extra: 1 }] }), /INVALID_RESPONSE/)
})

test('A proposal names the file and the location of each value and rule that a file gives', () => {
  const result = decodeDesignSystemProposalView({ ...view, proposal: fileProposal })
  assert.deepEqual(result.proposal.fileSources, { 'color.accent': { file: 'brand.pdf', location: 'p. 3' } })
  assert.deepEqual(result.proposal.ruleSources, [{ file: 'brand.pdf', location: 'p. 4' }])
  assert.equal(result.proposal.sources['color.accent'], 'file')
  for (const proposal of [
    { ...fileProposal, fileSources: { 'color.accent': { file: '', location: 'p. 3' } } },
    { ...fileProposal, fileSources: { 'color.unknown': { file: 'brand.pdf', location: 'p. 3' } } },
    { ...fileProposal, ruleSources: [{ file: 'brand.pdf' }] },
    { ...fileProposal, sources: { ...sources, 'color.accent': 'brand' } },
  ])
    assert.throws(() => decodeDesignSystemProposalView({ ...view, proposal }), /INVALID_RESPONSE/)
})
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 exec tsc -b packages/contracts && node scripts/build-workspace.mjs && node --test packages/contracts/tests/design-system-setup.test.mjs`
Expected: FAIL. The output contains `decodeBrandFileView`.

- [x] **Step 3: Implement the types and the decoders**

In `design-systems.ts`, add the types of `Interfaces` and make the three changes. In `design-system-validation.ts`:

- `proposalStartSchema.words` becomes `z.string().refine(words => [...words].length <= WORDS_LIMIT)`.
- Add `const brandSourceSchema = z.strictObject({ file: z.string().min(1).max(255), location: z.string().min(1).max(100) })`.
- `proposalSchema.sources` becomes `z.record(themeSchema.keyof(), z.enum(['kept', 'words', 'file']))`. The item `kind: 'other'` of `notUsed` gets `from: brandSourceSchema.nullable()`.
- `proposalSchema` gets `fileSources: z.partialRecord(themeSchema.keyof(), brandSourceSchema)` and `ruleSources: z.array(brandSourceSchema.nullable())`.
- Add `brandFileSchema` as `z.strictObject({ fileId: z.string().regex(/^bf-[\w-]{1,100}$/), name: z.string().min(1).max(255), byteSize: nonNegativeInt, state: z.enum(['ready', 'rejected']), rejectionCode: z.string().min(1).nullable(), read: z.boolean() })` with a `refine` that requires `(state === 'rejected') === (rejectionCode !== null)` and `!(state === 'rejected' && read)`.
- Add `brandFileListSchema` as `z.strictObject({ setupId: wordId, files: z.array(brandFileSchema) })`, and the two decoders.

Update `index.ts` as `Interfaces` says.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 exec tsc -b packages/contracts && node scripts/build-workspace.mjs && node --test packages/contracts/tests/design-system-setup.test.mjs`
Expected: PASS. The output contains `ℹ fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. In the report, write the sentence `apps/host does not compile until Task 34, and apps/web tests fail until Task 37` under `What the commands do not prove`.
