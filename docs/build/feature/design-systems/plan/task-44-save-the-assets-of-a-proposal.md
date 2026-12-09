# Task 44: Save the assets of a proposal

Read this file to keep the bytes of the assets and to save the assets of a proposal (Task 44).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `apps/host/src/db/settings.migrations.ts` (the function `migrateSettingsDatabase`: the table `design_systems` that it creates on demand)
- `apps/host/src/modules/design-systems/design-systems.store.ts` (the class shape)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (the interface `DesignSystemProposalsOptions`, the methods `start` and `view`, the constants `CUT_REASON` and `UNREAD_REASON`)
- `apps/host/src/modules/design-systems/design-systems.service.ts` (the method `save`)
- `apps/host/src/modules/design-systems/design-systems.routes.ts`
- `apps/host/src/server.ts` (the interfaces `StorageLayer` and `RuntimeLayer`, the creation of `designSystems` and of `DesignSystemProposals`)
- `e2e/design-system-save.test.mjs` (the function `setup`)

**Files:**
- Change: `apps/host/src/db/settings.migrations.ts`
- Create: `apps/host/src/modules/design-systems/brand-assets.store.ts`
- Change: `apps/host/src/modules/design-systems/index.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.service.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.routes.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.errors.ts`
- Change: `apps/host/src/server.ts`
- Test: `e2e/design-system-save.test.mjs`
- Test: `e2e/design-system-reading.test.mjs`

**Interfaces:**
- Uses: `BrandFileStore.keptFiles(setupId: string): readonly BrandKeptFile[]` with `BrandKeptFile { name, use, mediaType, bytes }` (Task 43). `withBrandAssets(from, reading, uses)` and the type `BrandAsset` from `@deckagent/design` (Task 42).
- Produces in `brand-assets.store.ts`: `export class SqliteBrandAssetStore { constructor(db: DatabaseSync); put(bytes: Uint8Array, mediaType: BrandAsset['mediaType']): string; read(id: string): { readonly mediaType: string; readonly bytes: Uint8Array } | undefined }`. `put` gives `ba-` and the hex SHA-256 of the bytes, and inserts with `INSERT OR IGNORE`.
- `DesignSystemProposalsOptions` adds `readonly assets: Pick<SqliteBrandAssetStore, 'put'>`, and its `files` adds `keptFiles`.
- `StorageLayer` adds `readonly brandAssets: SqliteBrandAssetStore`, created after `designSystems` on `settingsDb.db`.
- Error code `BRAND_ASSET_NOT_FOUND` with the status 404.
- Route `GET /api/design-systems/assets/:assetId`: 200 with the bytes, `content-type` of the row, `x-content-type-options: nosniff`, `cache-control: private, max-age=31536000, immutable` and `content-security-policy: sandbox; default-src 'none'`. An ID that does not match `^ba-[0-9a-f]{64}$`, or no row, gives `BRAND_ASSET_NOT_FOUND`.

Rules:

| Part | Rule |
| --- | --- |
| Table | The Decisions of `README.md` (Asset bytes). `migrateSettingsDatabase` creates it on demand with `CREATE TABLE IF NOT EXISTS`, next to the table `design_systems`, and checks it with `SELECT id, media_type, bytes FROM brand_assets LIMIT 0` |
| `start` | `DESIGN_RULES_EMPTY` needs empty words, no read file and no kept file (FR-099.d). It calls `put` for each kept file. A kept file with `use: 'logo'` gives an asset with `kind: 'logo'` and `role: null`. Another use gives `kind: 'font'` and the use as `role` |
| Proposal | When the model gives a valid reading, the Host calls `withBrandAssets(from, reading, uses)`. The proposal has the result `reading` and `brandAssets: result.brandAssets` |
| Not used | `UNREAD_REASON` becomes `You did not choose a use for this file.` It applies to each `ready` file of kind `image` or `font` with `use: null` |
| `save` | The payload has `brandAssets: proposal.brandAssets` in place of `[]` |

**STOP when:** Task protocol only.

**Forbidden:** Do not delete a row of `brand_assets`.

- [x] **Step 1: Write the failing tests**

In `e2e/design-system-reading.test.mjs`, change each expected reason `DeckAgent does not read or save logo and font files in this version.` to `You did not choose a use for this file.`, and make the test set `use: null` on those files first with `PUT /api/design-systems/setups/:setupId/files/:fileId/use`. In both e2e files, add `brandAssets: []` to each full expected proposal.

In `e2e/design-system-save.test.mjs`, add `readFile` to the import of `node:fs/promises`, add the import `import { createRequire } from 'node:module'`, and return `f` from `setup`. Add this test:

```js
const fontPath = createRequire(new URL('../apps/host/package.json', import.meta.url)).resolve(
  'pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf',
)

test('A saved design system keeps its fonts and logo, and the bytes stay after a delete', async t => {
  const { read, save, version, f } = await setup(t)
  const font = await readFile(fontPath)
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
  for (const [name, bytes] of [['Head.ttf', font], ['logo.png', png]]) {
    const body = new FormData()
    body.append('expectedRevision', '0')
    body.append('file', new Blob([bytes]), name)
    const response = await fetch(`${f.app.origin}/api/design-systems/setups/setup-a/files`, {
      method: 'POST',
      headers: { authorization: `Bearer ${f.app.token}` },
      body,
    })
    assert.equal(response.status, 201)
  }
  const proposed = await read('setup-a', empty)
  const assets = proposed.proposal.brandAssets
  assert.deepEqual(assets.map(item => [item.kind, item.name, item.mediaType, item.role]), [
    ['logo', 'logo.png', 'image/png', null],
    ['font', 'Head.ttf', 'font/ttf', 'font.heading'],
  ])
  const fontId = assets[1].id
  assert.match(fontId, /^ba-[0-9a-f]{64}$/)
  assert.equal(proposed.proposal.theme['font.heading'], `"da-${fontId.slice(3, 19)}", system-ui, sans-serif`)
  assert.equal(proposed.proposal.sources['font.heading'], 'file')
  assert.deepEqual(proposed.proposal.fileSources['font.heading'], { file: 'Head.ttf', location: 'font file' })

  const saved = await save({ requestId: proposed.requestId, name: 'Font Brand', expectedVersion: await version() })
  assert.equal(saved.status, 200)
  const listed = saved.data.list.designSystems.find(item => item.id === saved.data.saved.id)
  assert.deepEqual(listed.brandAssets, assets)

  const changed = await read('setup-b', empty, saved.data.saved, true)
  assert.deepEqual(changed.proposal.brandAssets, assets)

  const deleted = await f.call(`design-systems/${saved.data.saved.id}`, 'DELETE', {
    expectedVersion: await version(),
  })
  assert.equal(deleted.status, 200)
  const response = await fetch(`${f.app.origin}/api/design-systems/assets/${fontId}`, {
    headers: { authorization: `Bearer ${f.app.token}` },
  })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'font/ttf')
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), font)
  const missing = await fetch(`${f.app.origin}/api/design-systems/assets/ba-${'0'.repeat(64)}`, {
    headers: { authorization: `Bearer ${f.app.token}` },
  })
  assert.equal(missing.status, 404)
})
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-save.test.mjs`
Expected: FAIL. The new test fails at `proposed.proposal.brandAssets`. When the build fails only in `apps/web`, write it in the report, run `npx tsc -b apps/host && node scripts/build-workspace.mjs`, then the test.

- [x] **Step 3: Implement the changes**

Change the files by the Interfaces and the rules above. In `server.ts`, pass `assets: storage.brandAssets` and the store of the files to `DesignSystemProposals`, and pass `storage.brandAssets` to `createDesignSystemRoutes` as a fourth argument with the type `Pick<SqliteBrandAssetStore, 'read'>`.

- [x] **Step 4: Run the checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:design-systems`
Expected: `ℹ fail 0`. When the build fails only in `apps/web`, write it in the report and use the command of Step 2 for the build.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
