# Task 141: Apply image limits by use

Read this file to keep reference images up to 20 MiB and restrict logos to 256 KiB.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (file and asset limits, BR-017.V5, BR-017.V6, BR-017.V15 and FR-099.e)
- `apps/host/src/modules/design-systems/brand-files.store.ts` (`upload`, `setUse`, `references` and `keptFiles`)
- `apps/host/src/modules/design-systems/design-systems.errors.ts`
- `apps/host/src/http/multipart.ts` (`receiveAttachment`)
- `e2e/design-system-deck-start.test.mjs` (`setup` and the test for the logo limit)
- `apps/host/tests/design-system-review-rules.test.mjs` (`setup`, `need` and `upload`)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (DeckAgent compatibility and Principles)

**Files:**
- Change: `apps/host/src/modules/design-systems/brand-files.store.ts` (`upload` and `setUse`)
- Change: `apps/host/src/modules/design-systems/design-systems.errors.ts` (`DesignSystemErrorCode` and `designSystemStatus`)
- Test: `e2e/design-system-deck-start.test.mjs` (the logo limit)
- Test: `apps/host/tests/design-system-review-rules.test.mjs` (the reference limit)

**Interfaces:**
- Uses: `BrandFileStore.upload(input: Parameters<AttachmentUploadTarget['upload']>[0]): Promise<BrandFileView>`. Keep its current parameter fields.
- Keeps: `setUse(setupId: string, fileId: string, use: BrandFileUse | null): BrandFileList`, `keptFiles(setupId: string): readonly BrandKeptFile[]`.
- Keeps: `references(setupId: string): { name: string, bytes: Uint8Array }[]`.
- Produces: `BRAND_ASSET_TOO_LARGE` from `setUse` with HTTP 400. Keep `ATTACHMENT_TOO_LARGE` with HTTP 413 at the transport.

**STOP when:** Task protocol only.

**Forbidden:** Change multipart limits, the font checks or the consent check. Change a `todo` option. This task enables no `todo` test.

- [x] **Step 1: Write the failing test**

Add the image limits (BR-017.V15) to both test headers. Append this test to `apps/host/tests/design-system-review-rules.test.mjs`.

```js
test('a reference can fill the upload limit without replacing the logo', async t => {
  const { files } = setup(t, [])
  const image = encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 200) })
  const logo = await upload(files, 'logo.png', image)
  need(logo.state === 'ready', 'the logo is ready')
  files.setUse('import', logo.fileId, 'logo')
  const padded = Buffer.concat([image, Buffer.alloc(20971520 - image.length)])
  const ref = await upload(files, 'reference.png', padded)
  assert.deepEqual([ref.state, ref.rejectionCode, ref.use], ['ready', null, null])
  files.setUse('import', ref.fileId, 'reference')
  assert.throws(() => files.setUse('import', ref.fileId, 'logo'), { code: 'BRAND_ASSET_TOO_LARGE' })
  assert.deepEqual(files.references('import').map(f => [f.name, f.bytes.length]), [['reference.png', 20971520]])
  assert.deepEqual(files.keptFiles('import').map(f => f.name), ['logo.png'])
})
```

In `e2e/design-system-deck-start.test.mjs` replace only the test `A logo file over 256 KiB is refused, and a font file up to 2 MiB is kept`.
Move the rejection assertion to role assignment. Retain the font and boundary assertions.

```js
test('a logo assignment enforces 256 KiB and the setup keeps the font', async t => {
  const { upload, f } = await setup(t)
  const sized = size => Buffer.concat([png.subarray(0, 8), Buffer.alloc(size - 8)])
  const assign = (file, use) => f.call('design-systems/setups/setup-size/files/' + file.fileId + '/use', 'PUT', { use })
  const big = (await upload('setup-size', 'big.png', sized(262145))).data
  assert.deepEqual([big.state, big.rejectionCode, big.use], ['ready', null, null])
  assert.equal((await assign(big, 'reference')).status, 200)
  const refused = await assign(big, 'logo')
  assert.deepEqual([refused.status, refused.data.error.code], [400, 'BRAND_ASSET_TOO_LARGE'])
  const edge = (await upload('setup-size', 'edge.png', sized(262144))).data
  assert.equal(edge.state, 'ready')
  const accepted = await assign(edge, 'logo')
  assert.deepEqual(accepted.data.files.map(row => row.use), ['reference', 'logo'])
  const font = Buffer.concat([Buffer.from('OTTO'), Buffer.alloc(300000)])
  assert.equal((await upload('setup-size', 'Brand.otf', font)).data.state, 'ready')
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^(a reference can fill|a logo assignment enforces)' apps/host/tests/design-system-review-rules.test.mjs e2e/design-system-deck-start.test.mjs`

Expected: FAIL. Exit code 1, `# fail 2` and `ERR_ASSERTION` for both image uploads.

- [x] **Step 3: Check each limit before the change**

Keep `MAX_BYTES` at 20971520. Stop collecting chunks above the applicable limit. Drain the iterator.
Preserve the first-byte checks, SVG checks and the wait for `input.complete`.

| Signal | Action |
| --- | --- |
| An image exceeds `MAX_BYTES` in a direct store call | Reject it with `ATTACHMENT_TOO_LARGE`. |
| An image fits `MAX_BYTES` | Keep its bytes for setup. Never assign `logo` automatically above 262144 bytes. |
| A font exceeds 2097152 bytes | Keep the existing `BRAND_ASSET_TOO_LARGE` rejection. |
| A ready image exceeds 262144 bytes and the user requests `logo` | Throw `new DesignSystemError('BRAND_ASSET_TOO_LARGE')` before you clear another use. |
| The user requests `reference` for a ready image | Accept it. Keep the image outside `keptFiles`. |
| No row matches | Apply the existing checks for this operation. |

Apply the first three rows in `upload`. Apply the two user request rows in `setUse`.
Include PNG, JPEG and SVG in the image paths.
Keep the current errors for a missing file, a rejected file and an invalid role.
Never store a reference in `SqliteBrandAssetStore`. Keep the existing Sharp conversion behind permission.

- [x] **Step 4: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs e2e/design-system-deck-start.test.mjs e2e/design-system-files.test.mjs`

Expected: PASS. Exit code 0, `# fail 0` and `# todo 11`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`

Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
