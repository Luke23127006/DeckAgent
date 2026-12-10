# Task 61: Delete unused brand assets at the start

Read this file to learn how Task 61 deletes the unused asset bytes at each start of the Host (FR-098.d).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/src/modules/design-systems/brand-assets.store.ts` (the class `SqliteBrandAssetStore`)
- `packages/presentation/deck/src/deck-store.ts` (the class `DeckStore`, the field `db`)
- `apps/host/src/server.ts` (the function that opens the storage: the calls `store.runs.interruptActive()` and `presentation.reconcileGenerations`)
- `e2e/design-system-deck-start.test.mjs` (the function `makeDeck`, for the Brief draft)
- `packages/presentation/design/src/index.ts` (the function `createDesignCatalog`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Create: `e2e/design-system-asset-cleanup.test.mjs`
- Change: `apps/host/src/modules/design-systems/brand-assets.store.ts` (new method `deleteUnused`)
- Change: `packages/presentation/deck/src/deck-store.ts` (new method `brandAssetIds`)
- Change: `apps/host/src/server.ts` (the storage start)
- Change: `package.json` (the script `test:design-systems`)

**Interfaces:**
- Produces: `SqliteBrandAssetStore.deleteUnused(used: ReadonlySet<string>): number` (the count of deleted rows) and `DeckStore.brandAssetIds(): ReadonlySet<string>`.

**STOP when:** Task protocol only

**Forbidden:** Delete a row of a table other than `brand_assets`.

- [x] **Step 1: Write the failing test**

Create `e2e/design-system-asset-cleanup.test.mjs`:

```js
/**
 * Tests: at each start the Host deletes the bytes of brand assets that no design system and no deck uses.
 * Environment: the Host of startApp with the fake OpenCode and a temporary data folder, started two times. The fake
 * calls the tool propose_design_system with the reading of `<log>.workflow.json`. A Brief of a deck is written with
 * DeckStore.
 * Run: corepack pnpm@11.28.5 build && node --test e2e/design-system-asset-cleanup.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-098.d, FR-106) and the Decisions of
 * docs/build/feature/design-systems/plan/README.md (Unused asset bytes).
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { DeckStore } from '@deckagent/deck'
import { createDesignCatalog } from '@deckagent/design'
import { MemoryCredentials, startApp, waitFor } from '../apps/host/tests/fixtures/b02-helpers.mjs'
import { brief } from '../packages/presentation/deck/tests/fixtures/brief.mjs'
import { encodePng } from '../scripts/lib/png.mjs'

const empty = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {}, ruleSources: [] }
const fontPath = createRequire(new URL('../apps/host/package.json', import.meta.url)).resolve(
  'pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf',
)
const png = value => encodePng({ width: 2, height: 2, data: Buffer.alloc(16, value) })
const assetId = bytes => `ba-${createHash('sha256').update(bytes).digest('hex')}`

test('The Host deletes unused asset bytes at the start and keeps the bytes of a deck', { timeout: 120000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'design-system-asset-cleanup-'))
  const options = { providerAccess: { check: async () => {}, catalog: async () => ['model-a'] } }
  const credentials = new MemoryCredentials()
  let f = await startApp(dir, { options, credentials })
  t.after(async () => {
    await f.app.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  })
  await f.call('providers/test', 'PUT', {
    displayName: 'Fixture',
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:9/v1',
    key: 'fixture',
    models: ['model-a'],
    new: true,
    expectedVersion: (await f.call('settings')).data.providersVersion,
  })
  const upload = async (setupId, name, bytes) => {
    const body = new FormData()
    body.append('expectedRevision', '0')
    body.append('file', new Blob([bytes]), name)
    const response = await fetch(`${f.app.origin}/api/design-systems/setups/${setupId}/files`, {
      method: 'POST',
      headers: { authorization: `Bearer ${f.app.token}` },
      body,
    })
    assert.equal(response.status, 201)
  }
  const read = async setupId => {
    await writeFile(`${f.log}.workflow.json`, JSON.stringify({ designSystemReadings: [empty] }))
    const started = await f.call('design-systems/proposals', 'POST', {
      setupId,
      selection: { provider: 'test', model: 'model-a' },
      words: 'Brand rules. [workflow]',
      from: { id: 'deckagent-neutral', version: 1 },
      change: false,
    })
    return waitFor(async () => {
      const value = (await f.call(`design-systems/proposals/${started.data.requestId}`)).data
      return value.status === 'proposed' && value
    }, 30000)
  }
  const save = async (setupId, name) => {
    const proposed = await read(setupId)
    const response = await f.call('design-systems', 'POST', {
      requestId: proposed.requestId,
      name,
      expectedVersion: (await f.call('design-systems')).data.version,
      logoPlacement: { corner: 'top-left', size: 'small' },
    })
    assert.equal(response.status, 200)
    return response.data.saved
  }
  const status = async id =>
    (await fetch(`${f.app.origin}/api/design-systems/assets/${id}`, { headers: { authorization: `Bearer ${f.app.token}` } }))
      .status

  const font = await readFile(fontPath)
  await upload('setup-deck', 'Head.ttf', font)
  await upload('setup-deck', 'deck-logo.png', png(10))
  const deckSystem = await save('setup-deck', 'Deck Brand')
  await upload('setup-kept', 'kept-logo.png', png(20))
  await save('setup-kept', 'Kept Brand')
  await upload('setup-unsaved', 'unsaved-logo.png', png(30))
  await read('setup-unsaved')

  const sessionId = (await f.call('sessions', 'POST', {})).data.sessionId
  // The Brief keeps the design snapshot with the asset IDs only when the catalog has the custom design system.
  const custom = (await f.call('design-systems')).data.designSystems.filter(item => item.origin === 'custom')
  const catalog = createDesignCatalog(
    custom.map(({ id, version, name, theme, rules, brandAssets }) => ({ id, version, name, theme, rules, brandAssets })),
  )
  const decks = new DeckStore(join(dir, 'data', 'db', 'decks.sqlite'), { designCatalog: () => catalog })
  try {
    const draft = brief()
    draft.template = { id: 'html-basic', version: 3 }
    draft.designSystem = { id: deckSystem.id, version: deckSystem.version }
    assert.deepEqual(
      decks.saveBrief(sessionId, { expectedVersion: 0, draft }).design.brandAssets.map(item => item.id),
      [assetId(png(10)), assetId(font)],
    )
  } finally {
    decks.close()
  }
  const deleted = await f.call(`design-systems/${deckSystem.id}`, 'DELETE', {
    expectedVersion: (await f.call('design-systems')).data.version,
  })
  assert.equal(deleted.status, 200)
  assert.equal(await status(assetId(png(30))), 200)

  await f.app.close()
  f = await startApp(dir, { options, credentials })
  assert.equal(await status(assetId(font)), 200)
  assert.equal(await status(assetId(png(10))), 200)
  assert.equal(await status(assetId(png(20))), 200)
  assert.equal(await status(assetId(png(30))), 404)
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-asset-cleanup.test.mjs`
Expected: FAIL. The last assertion shows `200` and `404`.

- [x] **Step 3: Implement the deletion**

- `DeckStore.brandAssetIds()`: read the names of the tables from `sqlite_master` (`type = 'table'`), and the columns of each table with `PRAGMA table_info`. For each column of type `TEXT`, find each match of `/ba-[0-9a-f]{64}/g` in each value. Return the set of matches.
- `SqliteBrandAssetStore.deleteUnused(used)`: delete each row of `brand_assets` whose `id` is not in `used`. Return the count.
- `server.ts`: after `presentation.reconcileGenerations(...)`, call `brandAssets.deleteUnused(used)`. `used` has the ID of each asset of each design system of `designSystems.catalog().designSystems`, and each ID of `presentation.brandAssetIds()`.

- [x] **Step 4: Add the test to the script and run the checks**

In `package.json`, add ` e2e/design-system-asset-cleanup.test.mjs` to the end of the file list of the script `test:design-systems`.

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-asset-cleanup.test.mjs e2e/design-system-save.test.mjs`
Expected: PASS. The output contains `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 test:local-foundation`
Expected: the fail count of `test:local-foundation` in the report of Task 56.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
