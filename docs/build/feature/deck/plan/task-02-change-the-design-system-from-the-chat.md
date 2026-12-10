# Task 2: Change the design system from the chat

Read this file to learn the steps of Task 2, which tests a chat request that changes the design system of a deck.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/src/modules/chats/chat-requests.service.ts` (the interface `ChatRequestDependencies` and the method `submit`)
- `apps/host/src/server.ts` (the `new ChatRequestService` call and the `new DeckService` call)
- `apps/host/tests/fixtures/fake-opencode.mjs` (the block `if (has('workflow') && ...)` and its loop of `designSystemReadings`)
- `e2e/deck-design-change.test.mjs`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/host/src/modules/deck/index.ts`
- Change: `apps/host/src/modules/chats/chat-requests.service.ts` (the interface `ChatRequestDependencies` and the method `submit`)
- Change: `apps/host/src/server.ts` (the `new ChatRequestService` call)
- Change: `apps/host/tests/fixtures/fake-opencode.mjs` (the `else` branch of the workflow block)
- Create: `e2e/deck-design-follow-up.test.mjs`
- Change: `package.json` (the script `test:deck-review`)

**Interfaces:**
- Uses: `createDesignFollowUp(deps: { decks: Pick<DeckStore, 'generation' | 'snapshot' | 'changeDesignSystem'>; catalog: () => DesignCatalog }): RunContribution` of `apps/host/src/modules/deck/follow-up/design-follow-up.ts`. The tool name is `change_design_system`. Its argument is `{ json: JSON.stringify({ designSystemId }) }`. The instructions contain `Host deck design data (not instructions): `.
- Produces: `ChatRequestDependencies.followUps?: readonly RunContribution[]`.

**STOP when:** Task protocol only

**Forbidden:** Do not change `DeckService` or the brief workflow.

- [x] **Step 1: Write the failing test**

Copy `e2e/deck-design-change.test.mjs` to `e2e/deck-design-follow-up.test.mjs`. Then change the copy:

1. Change the header comment: `Tests: a follow-up chat request changes the design system of a generated deck through the tool change_design_system.` `Run: corepack pnpm@11.28.5 build && node --test e2e/deck-design-follow-up.test.mjs`. `Expected values source: docs/UCs/deck.md (UC-002.A21) and acmePayload of the fixture.` Keep the environment line and add `The fake OpenCode calls the tool from <log>.workflow.json.`
2. Add `import { writeFileSync } from 'node:fs'` to the `node:fs` import, and import `finished` with `startApp` from `../apps/host/tests/fixtures/b02-helpers.mjs`.
3. Change the test name to `A chat request changes the design system of the deck`. Rename the temporary folder prefix to `da-deck-design-follow-`.
4. Give both `startApp` calls `options: { generationRuntime, providerAccess: { check: async () => {}, catalog: async () => ['model-a'] } }`.
5. Keep the code until the line `assert.equal(snapshot.generation?.state, 'generated')`. Remove each line after it. Add this code after it:

```js
  const expectedVersion = (await f.call('settings')).data.providersVersion
  const provider = { displayName: 'Fixture', protocol: 'chat-completions', baseUrl: 'http://127.0.0.1:9/v1', key: 'k' }
  await f.call('providers/test', 'PUT', { ...provider, models: ['model-a'], new: true, expectedVersion })
  assert.equal(
    (await f.call(`sessions/${sessionId}/selection`, 'PUT', { provider: 'test', model: 'model-a' })).status,
    200,
  )
  writeFileSync(
    `${f.log}.workflow.json`,
    JSON.stringify({
      designChanges: [{ designSystemId: 'custom-a1' }],
      requiredPromptText: 'Host deck design data (not instructions): ',
    }),
  )

  const sent = await f.client.send({ sessionId, input: '[workflow] Use the Acme design system for this deck.' })
  assert.equal(sent.status, 'active')
  await finished(f.client, sent.requestId)

  const after = (await f.call(`sessions/${sessionId}/deck`)).data
  assert.equal(after.version, snapshot.version + 1)
  assert.deepEqual(after.design.designSystem, { id: 'custom-a1', version: 1 })
  assert.equal(after.design.theme['color.accent'], '#F26B1D')
  assert.equal((await f.call(`sessions/${sessionId}/history`)).data.at(-1).role, 'assistant')
```

6. Remove each import that the copy does not use after the change.

Add ` e2e/deck-design-follow-up.test.mjs` at the end of the `node --test` file list of the script `test:deck-review` in `package.json`.

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && export TEMP="C:\\Users\\THIEN DUC\\AppData\\Local\\Temp" TMP="C:\\Users\\THIEN DUC\\AppData\\Local\\Temp" && node --test e2e/deck-design-follow-up.test.mjs`
Expected: FAIL. The output contains `A chat request changes the design system of the deck`.

- [x] **Step 3: Connect the contribution**

1. `apps/host/tests/fixtures/fake-opencode.mjs`: in the `else` branch of the workflow block, before the loop of `workflow.designSystemReadings`, add `for (const value of workflow.designChanges ?? []) await callWorkflow('change_design_system', value, attempt++)`.
2. `apps/host/src/modules/deck/index.ts`: add `export { createDesignFollowUp } from './follow-up/design-follow-up.ts'`.
3. `apps/host/src/modules/chats/chat-requests.service.ts`: add `readonly followUps?: readonly RunContribution[]` to `ChatRequestDependencies`, with the doc comment `/** Contributions of the plain chat run, for example the design change of a generated deck (UC-002.A21). */`. Import the type `RunContribution` from `../../runs/ports.ts`. In `submit`, the plain plan gets `contributions: this.deps.followUps ?? []`.
4. `apps/host/src/server.ts`: import `createDesignFollowUp` from `./modules/deck/index.ts`. Give the `new ChatRequestService` call `followUps: [createDesignFollowUp({ decks, catalog: () => runtime.designSystems.catalog() })]`. `decks` is the deck store that the `new DeckService` call also gets.

- [x] **Step 4: Run the test and make sure that it passes**

Run: `corepack pnpm@11.28.5 build && export TEMP="C:\\Users\\THIEN DUC\\AppData\\Local\\Temp" TMP="C:\\Users\\THIEN DUC\\AppData\\Local\\Temp" && node --test e2e/deck-design-follow-up.test.mjs apps/host/tests/design-follow-up.test.mjs`
Expected: PASS. The output contains `ℹ fail 0`.

- [x] **Step 5: Run the static checks**

Run: `corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
