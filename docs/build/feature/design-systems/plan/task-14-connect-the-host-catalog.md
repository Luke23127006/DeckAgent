# Task 14: Connect the Host catalog

Read this file to learn the steps of Task 14, which gives the live catalog to the deck brief path of the Host.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `apps/host/src/server.ts` (the interface `StorageLayer`, the function `openStorageLayer`, the function `createHostOptions`)
- `apps/host/src/modules/deck/deck-store.ts` (the function `createDeckStore`, the interface `DeckStoreDependencies`)
- `apps/host/src/modules/deck/brief/brief-prompts.ts` (the functions `buildDeckWorkflowContext` and `buildDeckInstructions`)
- `apps/host/src/modules/deck/brief/brief-workflow.ts` (the methods `interview` and `catalog`)
- `apps/host/src/modules/deck/brief/deck-run-plan.ts` (the function `createDeckRunPlan`)
- `apps/host/src/modules/deck/brief/deck-run-tools.ts`
- `apps/host/tests/fixtures/fake-opencode.mjs` (the block that reads `${logFile}.workflow.json`)
- `e2e/interview-workflow.test.mjs` (the test `Create deck collects known answers`)

**Files:**
- Change: `apps/host/src/server.ts`
- Change: `apps/host/src/modules/deck/deck-store.ts`
- Change: `apps/host/src/modules/deck/brief/brief-prompts.ts`
- Change: `apps/host/src/modules/deck/brief/brief-workflow.ts` (`interview`)
- Change: `apps/host/src/modules/deck/brief/deck-run-plan.ts`
- Change: `apps/host/src/modules/deck/brief/deck-run-tools.ts`
- Change: `apps/host/tests/fixtures/fake-opencode.mjs`
- Change: `package.json` (the script `test:design-systems`)
- Create: `e2e/design-systems-brief.test.mjs`

**Interfaces:**
- Uses, from `@deckagent/deck`: `decodeBriefDraft(value)`, `interviewState(input, unavailableSources, catalog)`, `skipInterview(input, catalog)`, `DeckOptions.designCatalog`, `DeckStore.designCatalog()`.
- Uses, from `@deckagent/design`: `DesignCatalog`, `listDesignSystems(catalog)`.
- Uses, in the Host: `BriefWorkflow.catalog(): DesignCatalog`, `DesignSystemService.catalog(): DesignCatalog`.
- Produces:
  - `StorageLayer.designSystems: DesignSystemService`, which replaces `StorageLayer.designSystemStore`
  - `DeckStoreDependencies.designCatalog: () => DesignCatalog`, required
  - the prompt version `b04-interview-v5`
  - `buildDeckWorkflowContext(command, initial, previousOutline, review, expectedProposal, catalog: DesignCatalog)`

**STOP when:** Task protocol only.

**Forbidden:** Do not change the order in which `openStorageLayer` opens the databases.

- [x] **Step 1: Write the failing test**

In `apps/host/tests/fixtures/fake-opencode.mjs`, directly after the check of `workflow.expectedImageChoice`, add:

```js
  if (workflow.forbiddenPromptText && config.agent.deckagent.prompt.includes(workflow.forbiddenPromptText))
    throw new Error('Host workflow context contains forbidden text')
```

Create `e2e/design-systems-brief.test.mjs`:

```js
// Sources: docs/UCs/deck.md (FR-021.g, FR-021.k), docs/UCs/design-systems.md (FR-106).
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startApp, finished, MemoryCredentials } from '../apps/host/tests/fixtures/b02-helpers.mjs'
import { acmePayload, insertDesignSystemRow } from '../apps/host/tests/fixtures/design-system-rows.mjs'
import { brief } from '../packages/presentation/deck/tests/fixtures/brief.mjs'

test('A deleted design system keeps the Brief readable and the interview asks again', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'design-systems-brief-'))
  const options = { providerAccess: { check: async () => {}, catalog: async () => ['model-a'] } }
  const credentials = new MemoryCredentials()
  await (await startApp(dir, { options, credentials })).app.close()
  const web = join(dir, 'data', 'db', 'web.sqlite')
  insertDesignSystemRow(web, { id: 'custom-a1', version: 2, name: 'Acme', payload: acmePayload })
  insertDesignSystemRow(web, { id: 'custom-b2', version: 1, name: 'Garden', payload: acmePayload })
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
  const id = (await f.call('sessions', 'POST', { selection: { provider: 'test', model: 'model-a' } })).data.sessionId
  const draft = { ...brief(), designSystem: { id: 'custom-a1', version: 2 } }
  const saved = await f.call(`sessions/${id}/brief`, 'PUT', { expectedVersion: 0, draft })
  assert.equal(saved.status, 200)
  assert.equal(saved.data.current.design.theme['color.accent'], '#F26B1D')
  const listVersion = (await f.call('design-systems')).data.version
  assert.equal((await f.call('design-systems/custom-a1', 'DELETE', { expectedVersion: listVersion })).status, 200)
  const kept = await f.call(`sessions/${id}/brief`)
  assert.equal(kept.status, 200)
  assert.deepEqual(kept.data.current.draft.designSystem, { id: 'custom-a1', version: 2 })
  assert.equal((await f.call(`sessions/${id}/interview`)).status, 200)
  const next = { ...brief() }
  delete next.designSystem
  await writeFile(`${f.log}.workflow.json`, JSON.stringify({ brief: next, forbiddenPromptText: 'custom-a1' }))
  const request = await f.call('requests', 'POST', {
    sessionId: id,
    input: 'Make the deck [workflow]',
    deck: { action: 'collect', expectedBriefVersion: 1, expectedOutline: null },
  })
  assert.equal(request.status, 202)
  assert.equal((await finished(f.client, request.data.requestId)).at(-1).status, 'completed')
  const view = (await f.call(`sessions/${id}/interview`)).data
  assert.equal(view.brief.version, 2)
  assert.deepEqual(
    view.state.questions.find(q => q.topic === 'design-system').suggestions,
    ['DeckAgent Neutral', 'Garden'],
  )
})
```

In `package.json`, add `e2e/design-systems-brief.test.mjs` to the end of the script `test:design-systems`.

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build; node --test e2e/design-systems-brief.test.mjs`
Expected: FAIL. The exit code is not 0.

- [x] **Step 3: Connect the catalog**

- `server.ts`: replace `StorageLayer.designSystemStore` with `designSystems: DesignSystemService`. In `openStorageLayer`, declare `let designSystems: DesignSystemService | undefined` before the call of `createDeckStore`. Give `createDeckStore` the dependency `designCatalog: () => { if (!designSystems) throw new StorageError('STORAGE_CORRUPT'); return designSystems.catalog() }`. Where the code now creates `SqliteDesignSystemStore`, set `designSystems = new DesignSystemService(new SqliteDesignSystemStore(...))` with the same arguments. `createHostOptions` uses `storage.designSystems` and does not create a second `DesignSystemService`.
- `deck-store.ts`: add `readonly designCatalog: () => DesignCatalog` to `DeckStoreDependencies`, and give `designCatalog: deps.designCatalog` to `new DeckStore`.
- `brief-prompts.ts`: add the last argument `catalog: DesignCatalog` to `buildDeckWorkflowContext`. The context field `catalog.designSystems` is `listDesignSystems(catalog).map(({ id, version, name }) => ({ id, version, name }))`. The field `interview` is `interviewState(staged ?? initial, false, catalog)`. Change `b04-interview-v4` to `b04-interview-v5` in the context and in the first line of `buildDeckInstructions`. Add this sentence to the instructions: `When the words of the user name or describe a design system of catalog.designSystems, set designSystemMatch to that design system and copy the exact words into quote; keep designSystem unset. When selectedAnswers has the topic design-system, set designSystem to the catalog entry whose name equals the answer, and omit designSystemMatch.`
- `brief-workflow.ts`: `interview` gives `this.catalog()` as the third argument of `interviewState`.
- `deck-run-plan.ts`: read `const catalog = deps.briefs.catalog()` once at the start of `createDeckRunPlan`. A reference is live when one item of `listDesignSystems(catalog)` has the same `id` and `version`. Before `initial`, when `snapshot.locked` is false and `restored` is `undefined`, remove `designSystem` from `base` when it is present and not live. In the same condition, remove `designSystemMatch` from `base` when its `designSystem` is not live. Give `catalog` to `buildDeckWorkflowContext`, and to each call of `interviewState` and `skipInterview` in the file.
- `deck-run-tools.ts`: give `briefs.catalog()` to each call of `interviewState` and `skipInterview` in the file. Use the `BriefWorkflow` value that the function has.

Run: `git grep -n -A3 -E "interviewState\(|skipInterview\(" -- apps/host/src`
Expected: each call has a catalog argument in its lines: `catalog`, `this.catalog()` or `briefs.catalog()`.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-systems-brief.test.mjs`
Expected: PASS. Exit code 0 and `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:brief-foundation`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 test:local-foundation`
Expected: `ℹ fail 4`.

Run: `corepack pnpm@11.28.5 test:local-web`
Expected: `ℹ fail 1`.

Run: `corepack pnpm@11.28.5 test:deck-review`
Expected: `ℹ fail 9`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
