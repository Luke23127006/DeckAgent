# Task 27: Save a design system

Read this file to learn the steps of Task 27, which saves a proposal as a new or a changed custom design system.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `apps/host/src/modules/design-systems/` (all files)
- `apps/host/src/http/route-helpers.ts` (the type `HttpFailureResponse`)
- `apps/host/tests/fixtures/design-system-rows.mjs`
- `e2e/design-system-reading.test.mjs` (the functions `setup` and `settled`)

**Files:**
- Change: `apps/host/src/modules/design-systems/design-systems.store.ts` (new method `saveDesignSystem`)
- Change: `apps/host/src/modules/design-systems/design-systems.service.ts` (new method `save`)
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (new methods `proposed` and `forget`)
- Change: `apps/host/src/modules/design-systems/design-systems.errors.ts`, `design-systems.routes.ts`
- Test: `e2e/design-system-save.test.mjs`
- Change: `package.json` (the script `test:design-systems`)

**Interfaces:**
- Uses: `normalizeDesignSystemName(value: unknown): string`, `sameDesignSystemName(a: string, b: string): boolean` and `DesignError` of `@deckagent/design`. `decodeDesignSystemSaveBody`, `DesignSystemProposal` and `DesignSystemSaveResult` of `@deckagent/host-contracts`. The class `DesignSystemProposals` and the route `POST /api/design-systems/proposals` of `design-systems.proposals.ts` and `design-systems.routes.ts`.
- Produces:
  - `SqliteDesignSystemStore.saveDesignSystem(input: { readonly id: string; readonly name: string; readonly payload: string; readonly expectedVersion: number; readonly previousVersion: number | null }): number`
  - `DesignSystemService.save(proposal: DesignSystemProposal, name: string | null, expectedVersion: number): DesignSystemSaveResult`
  - `DesignSystemProposals.proposed(requestId: string): DesignSystemProposal` and `DesignSystemProposals.forget(requestId: string): void`
  - `new DesignSystemError(code, detail?: Readonly<Record<string, string>>)`, and the codes `DESIGN_PROPOSAL_CONFLICT` (409), `DESIGN_SYSTEM_NAME_TAKEN` (409) and `DESIGN_SYSTEM_NAME_INVALID` (400)
  - The route `POST /api/design-systems` (200, `DesignSystemSaveResult`)

**STOP when:** Task protocol only.

**Forbidden:** Do not change the method `deleteDesignSystem`.

- [x] **Step 1: Write the failing test**

Create `e2e/design-system-save.test.mjs`:

```js
// Checks the save of a design system proposal over HTTP: the refusals, the new design system and the change of a
// custom design system.
// Environment: the Host of startApp with the fake OpenCode and a temporary data folder. The fake calls the tool
// propose_design_system with the reading of `<log>.workflow.json`. A seeded row gives a custom design system.
// Run: corepack pnpm@11.28.5 build && node --test e2e/design-system-save.test.mjs
// Expected values source: docs/UCs/design-systems.md (UC-010 step 4, UC-010.A2, UC-010.A7, UC-010.A10, FR-097.b to
// FR-097.g) and the Decisions of docs/build/feature/design-systems/plan/README.md.
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MemoryCredentials, startApp, waitFor } from '../apps/host/tests/fixtures/b02-helpers.mjs'
import { acmePayload, insertDesignSystemRow } from '../apps/host/tests/fixtures/design-system-rows.mjs'

const neutral = { id: 'deckagent-neutral', version: 1 }
const empty = { theme: {}, rules: [], notUsed: [], conflicts: [] }

async function setup(t, row) {
  const dir = await mkdtemp(join(tmpdir(), 'design-system-save-'))
  const options = { providerAccess: { check: async () => {}, catalog: async () => ['model-a'] } }
  const credentials = new MemoryCredentials()
  if (row) {
    await (await startApp(dir, { options, credentials })).app.close()
    insertDesignSystemRow(join(dir, 'data', 'db', 'web.sqlite'), row)
  }
  const f = await startApp(dir, { options, credentials })
  t.after(async () => {
    await f.app.close()
    await rm(dir, { recursive: true, force: true })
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
  const read = async (setupId, reading, from = neutral, change = false) => {
    await writeFile(`${f.log}.workflow.json`, JSON.stringify({ designSystemReadings: [reading] }))
    const started = await f.call('design-systems/proposals', 'POST', {
      setupId,
      selection: { provider: 'test', model: 'model-a' },
      words: 'Brand rules. [workflow]',
      from,
      change,
    })
    const view = await waitFor(async () => {
      const value = (await f.call(`design-systems/proposals/${started.data.requestId}`)).data
      return value.status !== 'reading' && value
    }, 30000)
    assert.equal(view.status, 'proposed')
    return view
  }
  const save = body => f.call('design-systems', 'POST', body)
  const version = async () => (await f.call('design-systems')).data.version
  return { read, save, version }
}

test('A save refuses a conflict, a taken name and a stale list, and saves a new design system once', async t => {
  const { read, save, version } = await setup(t)
  const conflict = { ...empty, conflicts: [{ subject: 'color.accent', values: ['#F26B1D', '#E4572E'] }] }
  const conflicted = await read('setup-1', conflict)
  let response = await save({ requestId: conflicted.requestId, name: 'Acme Brand', expectedVersion: await version() })
  assert.deepEqual([response.status, response.data.error.code], [409, 'DESIGN_PROPOSAL_CONFLICT'])

  const valid = await read('setup-2', { ...empty, theme: { 'color.accent': '#F26B1D' }, rules: ['One idea per slide.'] })
  const listVersion = await version()
  response = await save({ requestId: valid.requestId, name: ' deckagent   NEUTRAL ', expectedVersion: listVersion })
  assert.deepEqual(
    [response.status, response.data.error.code, response.data.error.detail],
    [409, 'DESIGN_SYSTEM_NAME_TAKEN', { designSystemId: 'deckagent-neutral' }],
  )
  response = await save({ requestId: valid.requestId, name: 'a'.repeat(201), expectedVersion: listVersion })
  assert.deepEqual([response.status, response.data.error.code], [400, 'DESIGN_SYSTEM_NAME_INVALID'])
  response = await save({ requestId: valid.requestId, name: 'Acme Brand', expectedVersion: listVersion + 1 })
  assert.deepEqual([response.status, response.data.error.code], [409, 'DESIGN_SYSTEMS_STALE'])

  response = await save({ requestId: valid.requestId, name: '  Acme   Brand ', expectedVersion: listVersion })
  assert.equal(response.status, 200)
  assert.match(response.data.saved.id, /^ds-[0-9a-f-]{36}$/)
  assert.equal(response.data.saved.version, 1)
  assert.equal(response.data.list.version, listVersion + 1)
  const saved = response.data.list.designSystems.find(item => item.id === response.data.saved.id)
  assert.equal(saved.name, 'Acme Brand')
  assert.equal(saved.origin, 'custom')
  assert.equal(saved.theme['color.accent'], '#F26B1D')
  assert.deepEqual(saved.rules, ['One idea per slide.'])

  response = await save({ requestId: valid.requestId, name: 'Acme Brand 2', expectedVersion: listVersion + 1 })
  assert.deepEqual([response.status, response.data.error.code], [404, 'DESIGN_PROPOSAL_NOT_FOUND'])
  const another = await read('setup-3', empty)
  response = await save({ requestId: another.requestId, name: 'ACME brand', expectedVersion: listVersion + 1 })
  assert.deepEqual([response.status, response.data.error.detail], [409, { designSystemId: saved.id }])
})

test('A change of a custom design system keeps its ID and name and adds 1 to the version', async t => {
  const { read, save, version } = await setup(t, { id: 'custom-a1', version: 2, name: 'Acme', payload: acmePayload })
  const reading = { ...empty, theme: { 'color.accent': '#E4572E' }, rules: ['One idea per slide.'] }
  const view = await read('setup-1', reading, { id: 'custom-a1', version: 2 }, true)
  assert.deepEqual(view.proposal.target, { id: 'custom-a1', version: 2, name: 'Acme' })
  const listVersion = await version()
  let response = await save({ requestId: view.requestId, name: 'Acme 2', expectedVersion: listVersion })
  assert.deepEqual([response.status, response.data.error.code], [400, 'DESIGN_SYSTEM_NAME_INVALID'])
  response = await save({ requestId: view.requestId, name: null, expectedVersion: listVersion })
  assert.equal(response.status, 200)
  assert.deepEqual(response.data.saved, { id: 'custom-a1', version: 3 })
  const custom = response.data.list.designSystems.filter(item => item.origin === 'custom')
  assert.equal(custom.length, 1)
  assert.equal(custom[0].name, 'Acme')
  assert.equal(custom[0].version, 3)
  assert.equal(custom[0].theme['color.accent'], '#E4572E')
  assert.deepEqual(custom[0].rules, ['One idea per slide.'])
  assert.notEqual(custom[0].savedAt, '2026-11-28T09:00:00.000Z')
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-save.test.mjs`
Expected: FAIL. The output contains `ℹ fail 2`.

- [x] **Step 3: Implement the save**

- `DesignSystemError` gets the second constructor parameter `detail`. `mapDesignSystemError` adds `detail` to the response when `detail` has a value.
- `saveDesignSystem(input)` runs in one `BEGIN IMMEDIATE` transaction, as `deleteDesignSystem`. A list version that is not `expectedVersion` throws `DESIGN_SYSTEMS_STALE`. With `previousVersion: null`, it inserts the row with version 1. Else it updates `version` to `previousVersion + 1` and the `payload` of the row with the ID and `previousVersion`. A missing row throws `DESIGN_SYSTEM_NOT_FOUND`, and a row with another version throws `DESIGN_SYSTEMS_STALE`. Each save sets `saved_at` to `new Date().toISOString()`, adds 1 to the list version and calls `onChanged`. It returns the new list version.
- `DesignSystemService.save(proposal, name, expectedVersion)`, in this order:
  1. A proposal with one or more conflicts throws `DESIGN_PROPOSAL_CONFLICT`.
  2. For a new design system (`proposal.target === null`), `name` must be a string, and `normalizeDesignSystemName(name)` gives the saved name. For a change, `name` must be `null`. Each other case, and a `DesignError` of the name, throws `DESIGN_SYSTEM_NAME_INVALID`.
  3. For a new design system, a design system of `catalog()` with `sameDesignSystemName(item.name, savedName)` throws `DESIGN_SYSTEM_NAME_TAKEN` with the detail `{ designSystemId: item.id }`.
  4. The payload is `JSON.stringify({ theme, rules, brandAssets: [] })` of the proposal. A new design system gets the ID `` `ds-${randomUUID()}` ``. A change uses the ID of `target` and `previousVersion: target.version`, and the store keeps the name.
  5. It returns `{ saved: { id, version }, list: this.list() }`.
- `DesignSystemProposals.proposed(requestId)` returns the proposal of `view(requestId)` when the status is `proposed`, else it throws `DESIGN_PROPOSAL_NOT_FOUND`. `forget(requestId)` deletes the entry.
- The route `POST /api/design-systems` decodes the body with `decodeDesignSystemSaveBody` (a `RequestValidationError` gives 400 with its code). It calls `proposals.proposed`, then `designSystems.save`, then `proposals.forget`, and sends 200 with the result.

Add `e2e/design-system-save.test.mjs` to the end of the script `test:design-systems`.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-save.test.mjs`
Expected: PASS. The output contains `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 test:design-systems`
Expected: `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
