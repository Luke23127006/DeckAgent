# Task 7: Add the design systems routes

Read this file to learn the steps of Task 7, which adds the list and delete routes and connects the module in `server.ts`.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `apps/host/src/modules/research/research.routes.ts` (the route `DELETE /api/research`)
- `apps/host/src/modules/settings/index.ts`
- `apps/host/src/server.ts` (the interfaces `StorageLayer` and `RuntimeLayer`, the functions `openStorageLayer`, `createRuntimeLayer` and `createHostOptions`)
- `apps/host/src/modules/design-systems/index.ts`
- `e2e/local-web.test.mjs` (the first test)
- `e2e/fixtures/browser-driver/http.mjs` (the function `fetchAuthorized`)
- `apps/host/tests/fixtures/design-system-rows.mjs`

**Files:**
- Create: `apps/host/src/modules/design-systems/design-systems.routes.ts`
- Change: `apps/host/src/modules/design-systems/index.ts`
- Change: `apps/host/src/server.ts`
- Change: `package.json` (add the script `test:design-systems`)
- Test: `e2e/design-systems-http.test.mjs`

**Interfaces:**
- Uses: `class DesignSystemService { constructor(store: SqliteDesignSystemStore); version(): number; list(): DesignSystemList; deleteDesignSystem(id: string, expectedVersion: number): DesignSystemList }`.
- Uses: `class SqliteDesignSystemStore { constructor(db: DatabaseSync, onChanged?: (version: number) => void) }`.
- Uses: `mapDesignSystemError(error: unknown): HttpFailureResponse | undefined`, from `design-systems.errors.ts`.
- Uses, from `@deckagent/host-contracts`: `decodeDesignSystemDeleteBody(value: unknown): DesignSystemDeleteBody`, which throws `RequestValidationError`. The change topic `'design-systems'`.
- Produces: `function createDesignSystemRoutes(designSystems: DesignSystemService): Router` with:
  - `GET /api/design-systems` returns 200 and `service.list()`.
  - `DELETE /api/design-systems/:designSystemId`, with `params({ designSystemId: WORD_ID })`, reads the body with `decodeDesignSystemDeleteBody`, returns 400 `INVALID_REQUEST` for a `RequestValidationError`, and returns 200 and `service.deleteDesignSystem(id, body.expectedVersion)`.
- Produces: `index.ts` exports `SqliteDesignSystemStore`, `DesignSystemService`, `createDesignSystemRoutes` and `mapDesignSystemError`.

**STOP when:** `server.ts` does not have the interfaces `StorageLayer` and `RuntimeLayer`, or the functions `openStorageLayer`, `createRuntimeLayer` and `createHostOptions`.

**Forbidden:** Do not change the routes or the topics of other modules.

- [x] **Step 1: Write the failing test**

Create `e2e/design-systems-http.test.mjs`:

```js
/**
 * Tests: GET /api/design-systems and DELETE /api/design-systems/:designSystemId of the Local Web Host.
 * Environment: a real Host from `startLocalWeb` on a temporary data folder. `insertDesignSystemRow` seeds a custom
 * design system into `web.sqlite` while the Host is closed, because no route creates one in Revision 1.
 * Run: corepack pnpm@11.28.5 build && node --test e2e/design-systems-http.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-098, FR-112.c), docs/architecture/30-decisions.md (ADR-004),
 * and the Decisions of docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { startLocalWeb } from '@deckagent/host'
import { fetchAuthorized } from './fixtures/browser-driver/http.mjs'
import { acmePayload, insertDesignSystemRow } from '../apps/host/tests/fixtures/design-system-rows.mjs'

async function startSeededHost(t) {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-design-systems-http-'))
  const apps = []
  t.after(async () => {
    for (const app of apps) await app.close()
    await rm(dir, { recursive: true, force: true })
  })
  const dataDir = join(dir, 'data')
  await (await startLocalWeb({ dataDir })).close()
  insertDesignSystemRow(join(dataDir, 'db', 'web.sqlite'), {
    id: 'custom-a1',
    version: 2,
    name: 'Acme',
    payload: acmePayload,
  })
  const app = await startLocalWeb({ dataDir })
  apps.push(app)
  return (path, init) => fetchAuthorized(app.origin, app.token, path, init)
}

const remove = (call, id, body) =>
  call(`/api/design-systems/${id}`, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

const listOf = async call => (await call('/api/design-systems')).json()

test('GET /api/design-systems lists the built-in design system first, then the custom ones', async t => {
  const call = await startSeededHost(t)
  const response = await call('/api/design-systems')
  assert.equal(response.status, 200)
  const list = await response.json()
  assert.equal(list.version, 0)
  assert.deepEqual(
    list.designSystems.map(item => [item.id, item.version, item.origin]),
    [
      ['deckagent-neutral', 1, 'built-in'],
      ['custom-a1', 2, 'custom'],
    ],
  )
})

test('DELETE removes a custom design system and adds 1 to the list version', async t => {
  const call = await startSeededHost(t)
  const response = await remove(call, 'custom-a1', { expectedVersion: 0 })
  assert.equal(response.status, 200)
  assert.equal((await response.json()).version, 1)
  const list = await listOf(call)
  assert.equal(list.version, 1)
  assert.deepEqual(
    list.designSystems.map(item => item.id),
    ['deckagent-neutral'],
  )
})

test('A delete with an old version changes nothing', async t => {
  const call = await startSeededHost(t)
  const response = await remove(call, 'custom-a1', { expectedVersion: 4 })
  assert.equal(response.status, 409)
  assert.equal((await response.json()).error.code, 'DESIGN_SYSTEMS_STALE')
  const list = await listOf(call)
  assert.equal(list.version, 0)
  assert.equal(list.designSystems.length, 2)
})

test('The built-in design system, an unknown id and an invalid body are not deleted', async t => {
  const call = await startSeededHost(t)
  const builtIn = await remove(call, 'deckagent-neutral', { expectedVersion: 0 })
  assert.equal(builtIn.status, 409)
  assert.equal((await builtIn.json()).error.code, 'DESIGN_SYSTEM_BUILT_IN')
  const unknown = await remove(call, 'custom-missing', { expectedVersion: 0 })
  assert.equal(unknown.status, 404)
  assert.equal((await unknown.json()).error.code, 'DESIGN_SYSTEM_NOT_FOUND')
  const invalid = await remove(call, 'custom-a1', {})
  assert.equal(invalid.status, 400)
  assert.equal((await invalid.json()).error.code, 'INVALID_REQUEST')
  assert.equal((await listOf(call)).designSystems.length, 2)
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-systems-http.test.mjs`
Expected: FAIL. The exit code is not 0.

- [x] **Step 3: Implement the routes and the wiring**

- `design-systems.routes.ts`: `createDesignSystemRoutes` as in the Interfaces block. Use `Router({ caseSensitive: true, strict: true })`, `route`, `json`, `readJson`, `HttpError`, `params`, `param` and `WORD_ID` from `../../http/route-helpers.ts`.
- `server.ts`:
  - `StorageLayer`: add `readonly designSystemStore: SqliteDesignSystemStore`.
  - `openStorageLayer`: directly after the statement that makes `settingsStore`, make `designSystemStore = new SqliteDesignSystemStore(settingsDb.db, version => changeFeed.publish({ topic: 'design-systems', key: 'host', version }))`. Return it in the object that returns `settingsStore`.
  - `RuntimeLayer`: add `readonly designSystems: DesignSystemService`.
  - `createRuntimeLayer`: read `designSystemStore` from `storage`, make `const designSystems = new DesignSystemService(designSystemStore)` after the statement that makes `settings`, and return `designSystems` in the object that returns `settings`.
  - `createHostOptions`: add `mapDesignSystemError(error) ??` before `mapSettingsError(error)` in `mapApplicationFailure`. Add `createDesignSystemRoutes(runtime.designSystems)` after `createSettingsRoutes(runtime.settings)` in `routes`. Add `{ topic: 'design-systems', version: () => runtime.designSystems.version() }` after the topic `preferences` in `hostTopics`.
- `package.json`: add the script `"test:design-systems": "node --test apps/host/tests/design-systems.test.mjs e2e/design-systems-http.test.mjs"` after the script `test:layouts`.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:design-systems`
Expected: PASS. The output contains `# fail 0`.

Run: `corepack pnpm@11.28.5 test:local-web && corepack pnpm@11.28.5 test:tools-browser`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
