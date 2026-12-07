# Task 18: Add the Host route of the deck design

Read this file to learn the steps of Task 18, which adds the contract and the Host route `PUT /api/sessions/:sessionId/deck/design-system`.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `packages/contracts/src/deck.ts` (`DeckSnapshot`, `DeckEditRequest`, `DeckEditResult`)
- `packages/contracts/src/deck-validation.ts` (`decodeDeckSnapshot`, and how it decodes `generation.design`)
- `packages/contracts/src/direct-edit-validation.ts` (`decodeDeckEditRequest`, `decodeDeckEditResult`)
- `apps/host/src/modules/deck/deck.routes.ts` (the route `PATCH /api/sessions/:sessionId/deck`)
- `apps/host/src/modules/deck/deck.service.ts` (`editDeck`)
- `apps/host/src/modules/deck/deck.errors.ts` (`mapDeckError`)
- `apps/host/tests/direct-edit-http.test.mjs` (the test `rejects edits during active run ...`, the lines that make a generated deck)
- `e2e/design-systems-brief.test.mjs` (how it seeds a custom design system)

**Files:**
- Create: `packages/contracts/src/deck-design-validation.ts`
- Change: `packages/contracts/src/deck.ts`
- Change: `packages/contracts/src/deck-validation.ts` (`decodeDeckSnapshot` only)
- Change: `packages/contracts/src/index.ts`
- Change: `apps/host/src/modules/deck/deck.routes.ts`
- Change: `apps/host/src/modules/deck/deck.service.ts`
- Change: `apps/host/src/modules/deck/deck.errors.ts`
- Change: `package.json` (the script `test:design-systems`)
- Test: `packages/contracts/tests/validation.test.mjs`
- Test: `e2e/deck-design-change.test.mjs`

**Interfaces:**
- Produces, in `packages/contracts/src/deck.ts`: `DeckSnapshot.design?: DesignSnapshot`, `DesignChangeRequest` and `DesignChangeResult` with the shapes of `DesignChangeInput` and `DesignChangeResult` of Task 17.
- Produces: `decodeDesignChangeRequest(value: unknown): DesignChangeRequest` for the Host, and `decodeDesignChangeResult(value: unknown, sessionId: string): DesignChangeResult` for the Browser.
- Produces: `DeckService.changeDesignSystem(sessionId: string, body: unknown, signal?: AbortSignal): Promise<DesignChangeResult>`.

**STOP when:** Task protocol only.

**Forbidden:** Do not change `decodeDeckEditRequest` or the route `PATCH /api/sessions/:sessionId/deck`.

- [x] **Step 1: Write the failing contract test**

Add this test to the end of `packages/contracts/tests/validation.test.mjs`. Add `docs/UCs/deck.md (FR-093.d, FR-093.g)` to the expected values in the comment at the top of the file. Import `decodeDesignChangeRequest` and `decodeDesignChangeResult` with the other imports:

```js
test('A design change request names one design system, and its result names the replaced values and the checked slides', () => {
  const body = { changeId: 'change-1', expectedVersion: 4, designSystem: { id: 'custom-garden', version: 2 } }
  assert.deepEqual(decodeDesignChangeRequest(body), body)
  assert.throws(() => decodeDesignChangeRequest({ ...body, designSystem: { id: 'Custom Garden', version: 2 } }))
  assert.throws(() => decodeDesignChangeRequest({ ...body, expectedVersion: 0 }))
  assert.throws(() => decodeDesignChangeRequest({ ...body, extra: true }))
  const deck = { sessionId: 'chat-1', deckId: 'chat-1', outlineId: null, version: 5, slides: [] }
  const result = {
    deck,
    replaced: [{ role: 'color.accent', from: '#D9480F', to: '#2F6F4F' }],
    checked: { slides: 2, warnings: [{ slideId: 's1', codes: ['ARTIFACT_OVERFLOW'] }] },
  }
  assert.deepEqual(decodeDesignChangeResult(result, 'chat-1'), result)
  assert.throws(() => decodeDesignChangeResult({ ...result, replaced: [{ role: 'color.logo', from: '#000000', to: '#FFFFFF' }] }, 'chat-1'))
  assert.throws(() => decodeDesignChangeResult(result, 'chat-2'))
})
```

- [x] **Step 2: Write the failing Host test**

Create `e2e/deck-design-change.test.mjs` with the comment:

```js
/**
 * Tests: `PUT /api/sessions/:sessionId/deck/design-system` changes the design system of a generated deck. It checks the
 * body, the idempotent retry, the same version and a design system outside the catalog.
 *
 * Environment: a real Host from `startApp` with a fake generation runtime and the real CDP renderer, on a temporary
 * data folder. `insertDesignSystemRow` seeds a custom design system while the Host is closed.
 * Run: `corepack pnpm@11.28.5 build && node --test e2e/deck-design-change.test.mjs`
 * Expected values source: `docs/UCs/deck.md` (FR-093.c, FR-093.f, FR-093.g) and `acmePayload` of the fixture.
 */
```

Write one test `A generated deck changes to a custom design system over HTTP` with `{ timeout: 60000 }`:

1. Copy the object `generationRuntime` of the direct edit test, without `signalPublished` and `runGate`.
2. Start the app with `startApp(dir, { options: { generationRuntime } })` and close it. Seed `{ id: 'custom-a1', version: 1, name: 'Acme', payload: acmePayload }`. Start the app again with the same options.
3. Make the Brief, the Outline and the confirmation as the direct edit test does, with the two slides `Intro` and `Next`.
4. Read `GET /api/sessions/:sessionId/deck` each 200 ms until `generation.state` is `generated`, for at most 20 seconds.
5. Send `PUT /api/sessions/:sessionId/deck/design-system` with `{ changeId: 'change-1', expectedVersion: <the snapshot version>, designSystem: { id: 'custom-a1', version: 1 } }`. Expected: status 200, `deck.version` is the snapshot version + 1, `deck.design.designSystem` is `{ id: 'custom-a1', version: 1 }`, `deck.design.theme['color.accent']` is `'#F26B1D'`, `replaced` is `[]`, `checked.slides` is 2.
6. Send the same body again. Expected: status 200 and the same body.
7. Send the body with `changeId: 'change-2'` and the new version. Expected: status 409 and `code` `DESIGN_SYSTEM_UNCHANGED`.
8. Send the body with `changeId: 'change-3'`, the new version and `{ id: 'custom-missing', version: 1 }`. Expected: status 404 and `code` `DESIGN_SYSTEM_NOT_FOUND`.
9. Send `{ changeId: 'change-4' }`. Expected: status 400 and `code` `EDIT_INVALID`.
10. Read `GET /api/sessions/:sessionId/deck/slides/<first slide>/revisions/2`. Expected: status 200, and the body text contains `F26B1D` with any case.

Add the new file to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 3: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build && node --test packages/contracts/tests/validation.test.mjs e2e/deck-design-change.test.mjs`
Expected: FAIL. The contract test fails because the decoders are not exported. The Host test fails at step 5 with status 404.

- [x] **Step 4: Add the contract**

- `deck.ts`: add the types of the Interfaces block. Use the types `DesignSnapshot`, `CatalogRef` and `ThemeValues` that `brief.ts` already exports.
- `deck-design-validation.ts`: the request schema is a strict object. `changeId` uses `entityId` of `validation-primitives.ts`. `expectedVersion` and `designSystem.version` use `positiveInt`. `designSystem.id` matches `^[a-z0-9-]{1,100}$`. The result decoder uses `decodeDeckSnapshot(value.deck, sessionId)`. Each `role` of `replaced` is one of the 15 theme roles of BR-017.V1. `from` and `to` are a string or a number. `checked.slides` is an integer of 0 or more. Each warning has an ID `slideId` and 1 or more non-empty `codes`. A failed decode of the result uses the same invalid response as `decodeDeckSnapshot`.
- `decodeDeckSnapshot`: decode `design` with the decoder that `generation.design` uses, when `design` is present.
- `index.ts`: export the two decoders and the two types.

- [x] **Step 5: Add the route**

- `deck.errors.ts`: in `mapDeckError`, `DESIGN_CHANGE_UNAVAILABLE` and `DESIGN_SYSTEM_UNCHANGED` give 409, and `DESIGN_SYSTEM_NOT_FOUND` gives 404.
- `deck.service.ts`: `changeDesignSystem` calls `this.decks.changeDesignSystem` of Task 17. It does the same checks as `editDeck`: `SESSION_BUSY` when a run is active, `decodeDesignChangeRequest`, and `EDIT_INVALID` when the decode fails.
- `deck.routes.ts`: add `router.put('/api/sessions/:sessionId/deck/design-system', ...)` after the route `PATCH /api/sessions/:sessionId/deck`. It has the same parts: `session`, the `AbortController` that stops on `close`, `readJson`, and `json(res, 200, ...)`.

- [x] **Step 6: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test packages/contracts/tests/validation.test.mjs e2e/deck-design-change.test.mjs`
Expected: PASS. `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:direct-edit`
Expected: `test:design-systems` gives `ℹ fail 0`. `test:direct-edit` gives the fail count of the report of Task 16.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 7: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
