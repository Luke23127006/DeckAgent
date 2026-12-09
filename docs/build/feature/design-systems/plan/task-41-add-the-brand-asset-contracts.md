# Task 41: Add the brand asset contracts

Read this file to add the contracts of the brand assets and of the use of a file (Task 41).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `packages/contracts/src/design-systems.ts`
- `packages/contracts/src/design-system-validation.ts`
- `packages/contracts/src/brief.ts` (the interface of the design snapshot with `brandAssets`)
- `packages/contracts/src/brief-validation.ts` (the constant `designSnapshotSchema`)
- `packages/contracts/tests/design-system-setup.test.mjs`

**Files:**
- Change: `packages/contracts/src/design-systems.ts`
- Change: `packages/contracts/src/design-system-validation.ts`
- Change: `packages/contracts/src/brief.ts`
- Change: `packages/contracts/src/brief-validation.ts`
- Change: `packages/contracts/src/index.ts`
- Test: `packages/contracts/tests/design-system-setup.test.mjs`

**Interfaces:**
- Produces in `design-systems.ts`:
  - `export type BrandFileUse = 'logo' | 'font.heading' | 'font.body'`
  - `export type BrandFileKind = 'text' | 'image' | 'font'`
  - `export interface BrandAssetView { readonly id: string; readonly kind: 'logo' | 'font'; readonly name: string; readonly mediaType: 'image/png' | 'image/jpeg' | 'image/svg+xml' | 'font/ttf' | 'font/otf' | 'font/woff2'; readonly role: 'font.heading' | 'font.body' | null }`
  - `export interface BrandFileUseBody { readonly use: BrandFileUse | null }`
  - `BrandFileView` adds `readonly kind: BrandFileKind | null` and `readonly use: BrandFileUse | null`.
  - `DesignSystemView.brandAssets` and the `brandAssets` of the design snapshot in `brief.ts` become `readonly BrandAssetView[]`.
  - `DesignSystemProposal` adds `readonly brandAssets: readonly BrandAssetView[]`.
- Produces in `design-system-validation.ts`: `export const brandAssetsSchema` and `export function decodeBrandFileUseBody(value: unknown): BrandFileUseBody`. `index.ts` exports the new types and `decodeBrandFileUseBody`.

Rules of the schemas:

| Schema | Rule |
| --- | --- |
| One asset | `id` matches `^ba-[0-9a-f]{64}$`. `name` has 1 to 255 characters. `kind: 'logo'` has `role: null` and a media type that starts with `image/`. `kind: 'font'` has a role and a media type that starts with `font/` |
| `brandAssetsSchema` | An array of assets with at most one logo and at most one font for each role |
| Brand file | The rules of Revision 5 stay. `kind` is `null` only when `rejectionCode` is `ATTACHMENT_TYPE_UNSUPPORTED`. `use` is `null` when `state` is `rejected` or `kind` is `text`. `use: 'logo'` needs `kind: 'image'`. `font.heading` and `font.body` need `kind: 'font'` |
| Use body | A strict object `{ use }`. A value that is not one of the three uses or `null` gives `RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')` |
| Design snapshot of a brief | `brandAssets` uses `brandAssetsSchema` in place of the empty array of strings |

**STOP when:** Task protocol only.

**Forbidden:** Task protocol only.

- [x] **Step 1: Write the failing tests**

In `design-system-setup.test.mjs`, add `decodeBrandFileUseBody` and `decodeDesignSystemList` to the import. Add `kind: 'text', use: null` to the constant `file`. Add `kind: null, use: null` to the constant `rejectedFile`. Add `brandAssets: []` to the constant `proposal`. Add these tests at the end:

```js
const hash = 'a'.repeat(64)
const logo = { id: `ba-${hash}`, kind: 'logo', name: 'logo.svg', mediaType: 'image/svg+xml', role: null }
const heading = { id: `ba-${'b'.repeat(64)}`, kind: 'font', name: 'Head.woff2', mediaType: 'font/woff2', role: 'font.heading' }

test('A brand file has a kind and a use that the kind allows', () => {
  const font = { ...file, fileId: 'bf-3', name: 'Head.ttf', kind: 'font', use: 'font.heading' }
  const image = { ...file, fileId: 'bf-4', name: 'logo.png', kind: 'image', use: 'logo' }
  assert.deepEqual(decodeBrandFileView(font), font)
  assert.deepEqual(decodeBrandFileView(image), image)
  assert.deepEqual(decodeBrandFileView({ ...image, use: null }), { ...image, use: null })
  for (const value of [
    { ...file, use: 'logo' },
    { ...image, use: 'font.body' },
    { ...font, use: 'logo' },
    { ...font, state: 'rejected', rejectionCode: 'BRAND_ASSET_TOO_LARGE', read: false },
    { ...file, kind: null },
    { ...file, kind: 'video' },
  ])
    assert.throws(() => decodeBrandFileView(value), /INVALID_RESPONSE/)
  const tooLarge = { ...font, state: 'rejected', rejectionCode: 'BRAND_ASSET_TOO_LARGE', read: false, use: null }
  assert.deepEqual(decodeBrandFileView(tooLarge), tooLarge)
})

test('A use body has one of the three uses or null', () => {
  assert.deepEqual(decodeBrandFileUseBody({ use: 'font.body' }), { use: 'font.body' })
  assert.deepEqual(decodeBrandFileUseBody({ use: null }), { use: null })
  for (const value of [{ use: 'icon' }, {}, { use: null, extra: 1 }])
    assert.throws(() => decodeBrandFileUseBody(value), RequestValidationError)
})

test('A design system and a proposal have at most one logo and one font for each role', () => {
  const system = {
    id: 'ds-1',
    version: 1,
    name: 'Acme',
    origin: 'custom',
    theme,
    rules: [],
    brandAssets: [logo, heading],
    savedAt: '2026-12-09T00:00:00.000Z',
  }
  assert.deepEqual(decodeDesignSystemList({ version: 1, designSystems: [system] }).designSystems[0].brandAssets, [
    logo,
    heading,
  ])
  const proposed = decodeDesignSystemProposalView({ ...view, proposal: { ...proposal, brandAssets: [logo] } })
  assert.deepEqual(proposed.proposal.brandAssets, [logo])
  for (const brandAssets of [
    [logo, { ...logo, id: `ba-${'c'.repeat(64)}` }],
    [heading, { ...heading, id: `ba-${'c'.repeat(64)}` }],
    [{ ...logo, role: 'font.body' }],
    [{ ...heading, role: null }],
    [{ ...heading, mediaType: 'image/png' }],
    [{ ...logo, id: 'ba-1' }],
  ])
    assert.throws(
      () => decodeDesignSystemList({ version: 1, designSystems: [{ ...system, brandAssets }] }),
      /INVALID_RESPONSE/,
    )
})
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build && node --test packages/contracts/tests/design-system-setup.test.mjs`
Expected: FAIL. The output contains `decodeBrandFileUseBody`.

- [x] **Step 3: Implement the types and the schemas**

Change the files by the Interfaces and the rules above. Add `kind` and `use` to each object that the existing tests of the other test files of `packages/contracts/tests/` give to `decodeBrandFileView` or `decodeBrandFileList`, only when such an object exists.

- [x] **Step 4: Run the checks**

Run: `corepack pnpm@11.28.5 build && node --test "packages/contracts/tests/*.test.mjs"`
Expected: `ℹ fail 0`. The build can fail in `apps/` and in `packages/presentation/` because their objects do not have the new fields. When the build fails only in those folders, write the failing files in the report and run `npx tsc -b packages/contracts && node scripts/build-workspace.mjs && node --test "packages/contracts/tests/*.test.mjs"`. Expected: `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
