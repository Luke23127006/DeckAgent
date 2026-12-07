# Task 17: Change the deck design in DeckStore

Read this file to learn the steps of Task 17, which adds `DeckStore.changeDesignSystem` (FR-093.c to FR-093.g).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `packages/presentation/deck/src/deck-editing.ts` (`editDeck`, `loadSlideState`, `prepareRebuiltArtifact`, `loadDeckEditState`, `readDeckEditReceipt`)
- `packages/presentation/deck/src/deck-store.ts` (the constructor, `createEditingHost`, `editDeck`, `designCatalog`)
- `packages/presentation/deck/src/deck-reads.ts` and `schema.ts`
- `packages/presentation/deck/tests/deck-editing.test.mjs` (the function `setupPublishedDeck`)

**Files:**
- Create: `packages/presentation/deck/src/deck-design-change.ts`
- Change: `packages/presentation/deck/src/schema.ts`
- Change: `packages/presentation/deck/src/deck-contracts.ts`
- Change: `packages/presentation/deck/src/deck-editing.ts`
- Change: `packages/presentation/deck/src/deck-reads.ts`
- Change: `packages/presentation/deck/src/deck-store.ts`
- Change: `packages/presentation/deck/src/index.ts`
- Change: `package.json` (the script `test:design-systems`)
- Test: `packages/presentation/deck/tests/deck-design-change.test.mjs`

**Interfaces:**
- Produces, in `deck-contracts.ts`:
  - `DeckSnapshot.design?: DesignSnapshot`, with the comment `/** The design of the deck now. */`
  - `DesignChangeInput { changeId: string; expectedVersion: number; designSystem: CatalogRef }`
  - `ReplacedThemeValue { role: keyof ThemeValues; from: string | number; to: string | number }`
  - `DesignChangeResult { deck: DeckSnapshot; replaced: readonly ReplacedThemeValue[]; checked: { slides: number; warnings: readonly { slideId: string; codes: readonly string[] }[] } }`
- Produces: `DeckStore.changeDesignSystem(sessionId: string, input: DesignChangeInput, signal?: AbortSignal): Promise<DesignChangeResult>`.
- `index.ts` exports the three new types.

**STOP when:** Task protocol, and also: a test outside the new file checks `user_version` 10 of `decks.sqlite`.

**Forbidden:** Do not change the generation snapshot, its receipt or `generation-store.ts`. Do not change `editSlide`.

- [x] **Step 1: Write the failing tests**

Create `packages/presentation/deck/tests/deck-design-change.test.mjs`. Write its comment in the style of `deck-editing.test.mjs`. It tells the checked behavior, the environment (Node.js, temp SQLite, a fake render check), the command of Step 2 and the source `docs/UCs/deck.md (FR-093.c to FR-093.g)`. Copy the imports and the function `setupPublishedDeck` of `deck-editing.test.mjs`. Add `import { createDesignCatalog } from '@deckagent/design'`. Add the constant `neutral`: the 15 theme values of `deckagent-neutral` in `packages/presentation/design/src/index.ts`, as literals. Add:

```js
const garden = (version, accent) => ({
  id: 'custom-garden',
  version,
  name: 'Garden Editorial',
  theme: { ...neutral, 'color.background': '#FBFAF5', 'color.accent': accent },
  rules: ['Use generous white space.'],
  brandAssets: [],
})
```

Make these changes in the copy of `setupPublishedDeck`:
1. The second parameter is `{ warnings = [], finish = true } = {}`, not `options = {}`. Remove `...options`.
2. Before `new DeckStore`, add `const catalog = { current: createDesignCatalog([garden(1, '#2F6F4F')]) }`. Add the option `designCatalog: () => catalog.current`.
3. The fake `renderCheck` returns `warnings: mode === 'user-edit' ? warnings : []`.
4. After `draft.answers = ...`, add `draft.themeOverrides = { 'color.accent': '#D9480F' }`.
5. When `finish` is false, publish only the first slide, and do not call `finishGeneration`.
6. The returned object also has `catalog`.

Add these tests:

```js
test('A deck changes to another design system, keeps content and slide styles, names the replaced theme values and checks each slide again', async t => {
  const ctx = await setupPublishedDeck(t)
  const [first, second] = ctx.slides.map(slide => slide.slideId)
  const styled = await ctx.store.editSlide('chat-1', first, {
    editId: 'style-1',
    expectedVersion: ctx.store.snapshot('chat-1').version,
    expectedRevision: 1,
    operations: [{ kind: 'update-node-style', nodeId: '__title', styleOverrides: { color: '#123456' } }],
  })
  const calls = ctx.renderCalls
  const input = { changeId: 'change-1', expectedVersion: styled.version, designSystem: { id: 'custom-garden', version: 1 } }
  const result = await ctx.store.changeDesignSystem('chat-1', input)
  assert.equal(result.deck.version, styled.version + 1)
  assert.deepEqual(result.deck.design?.designSystem, { id: 'custom-garden', version: 1 })
  assert.equal(result.deck.design?.theme['color.accent'], '#2F6F4F')
  assert.deepEqual(result.deck.generation?.design.designSystem, { id: 'deckagent-neutral', version: 1 })
  assert.deepEqual(result.replaced, [{ role: 'color.accent', from: '#D9480F', to: '#2F6F4F' }])
  assert.deepEqual(result.checked, { slides: 2, warnings: [] })
  assert.equal(ctx.renderCalls, calls + 2)
  const changed = ctx.store.content('chat-1', first, 3)
  assert.equal(changed.document?.title, 'Intro')
  assert.equal(changed.document?.titleStyleOverrides?.color, '#123456')
  assert.match(changed.html, /#2F6F4F/i)
  assert.doesNotMatch(changed.html, /#D9480F/i)
  assert.equal(ctx.store.content('chat-1', second, 2).document?.title, 'Details')
  assert.match(ctx.store.content('chat-1', first, 2).html, /#D9480F/i)
  const retry = await ctx.store.changeDesignSystem('chat-1', input)
  assert.equal(retry.deck.version, result.deck.version)
  assert.deepEqual(retry.replaced, result.replaced)
  assert.deepEqual(retry.checked, result.checked)
  assert.equal(ctx.renderCalls, calls + 2)
})

test('A design change is refused before the deck is generated, for a stale version, for the same version and outside the catalog', async t => {
  const gardenRef = { id: 'custom-garden', version: 1 }
  const open = await setupPublishedDeck(t, { finish: false })
  const openInput = { changeId: 'change-1', expectedVersion: open.store.snapshot('chat-1').version, designSystem: gardenRef }
  await assert.rejects(() => open.store.changeDesignSystem('chat-1', openInput), e => e?.code === 'DESIGN_CHANGE_UNAVAILABLE')
  const ctx = await setupPublishedDeck(t)
  const version = ctx.store.snapshot('chat-1').version
  const calls = ctx.renderCalls
  const change = (changeId, expectedVersion, designSystem) =>
    ctx.store.changeDesignSystem('chat-1', { changeId, expectedVersion, designSystem })
  const failsWith = (promise, code) => assert.rejects(() => promise, e => e?.code === code)
  await failsWith(change('change-2', version - 1, gardenRef), 'DECK_STALE')
  await failsWith(change('change-3', version, { id: 'deckagent-neutral', version: 1 }), 'DESIGN_SYSTEM_UNCHANGED')
  await failsWith(change('change-4', version, { id: 'custom-missing', version: 1 }), 'DESIGN_SYSTEM_NOT_FOUND')
  await failsWith(change('change 5', version, gardenRef), 'EDIT_INVALID')
  assert.equal(ctx.store.snapshot('chat-1').version, version)
  assert.deepEqual(ctx.store.snapshot('chat-1').design?.designSystem, { id: 'deckagent-neutral', version: 1 })
  assert.equal(ctx.renderCalls, calls)
})

test('A newer version of the same design system applies, a second change names no replaced value, and a new slide uses the deck design', async t => {
  const overflow = { code: 'ARTIFACT_OVERFLOW', path: 'document.__title', message: 'Title overflows container.' }
  const ctx = await setupPublishedDeck(t, { warnings: [overflow] })
  const [first, second] = ctx.slides.map(slide => slide.slideId)
  const once = await ctx.store.changeDesignSystem('chat-1', {
    changeId: 'change-1',
    expectedVersion: ctx.store.snapshot('chat-1').version,
    designSystem: { id: 'custom-garden', version: 1 },
  })
  assert.deepEqual(once.checked, {
    slides: 2,
    warnings: [
      { slideId: first, codes: ['ARTIFACT_OVERFLOW'] },
      { slideId: second, codes: ['ARTIFACT_OVERFLOW'] },
    ],
  })
  ctx.catalog.current = createDesignCatalog([garden(2, '#1F5F3F')])
  const twice = await ctx.store.changeDesignSystem('chat-1', {
    changeId: 'change-2',
    expectedVersion: once.deck.version,
    designSystem: { id: 'custom-garden', version: 2 },
  })
  assert.deepEqual(twice.deck.design?.designSystem, { id: 'custom-garden', version: 2 })
  assert.deepEqual(twice.replaced, [])
  const inserted = await ctx.store.editDeck('chat-1', {
    editId: 'insert-1',
    expectedVersion: twice.deck.version,
    operations: [{ kind: 'insert-slide', slideId: 's-new', title: 'Summary', layoutIntent: 'title-body', index: 2 }],
  })
  assert.equal(inserted.deck.slides.length, 3)
  assert.match(ctx.store.content('chat-1', 's-new', 1).html, /#1F5F3F/i)
})
```

Add the new test file to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/deck-design-change.test.mjs`
Expected: FAIL. `ℹ fail 3`, because `changeDesignSystem` is not a function.

- [x] **Step 3: Add schema 11**

In `schema.ts`: accept `11` in the list of known versions. At the end of `applyMigrations`, add:

```ts
  if (version < 11)
    db.exec(`CREATE TABLE deck_designs(session_id TEXT PRIMARY KEY REFERENCES decks(session_id),design TEXT NOT NULL) STRICT;
      PRAGMA user_version=11;`)
```

In `verifySchema`, add `db.prepare('SELECT session_id,design FROM deck_designs LIMIT 0').all()`.

- [x] **Step 4: Share the slide rebuild in `deck-editing.ts`**

- Move the body of `loadSlideState` after the two checks of `input` into an exported function `loadSlideArtifact(host: EditingHost, sessionId: string, slideId: string, revision: number)`. `loadSlideState` calls it with `input.expectedRevision`.
- Move the body of `prepareRebuiltArtifact` into an exported function `rebuildSlideArtifact(host: EditingHost, loaded: ReturnType<typeof loadSlideArtifact>, nextDoc: SlideDocument, design: DesignSnapshot, signal: AbortSignal)`. It uses `design` in the `FormatContext`, and it writes `design` in the next manifest after `...manifestBase`. It returns also `layoutWarnings`. `prepareRebuiltArtifact` calls it with `loaded.design`.
- In `loadDeckEditState`, the first value of `design` is `currentDeckDesign(this.host.db, generation, sessionId)` of the new file.
- `index.ts` does not export these functions.

- [x] **Step 5: Implement the change**

In `deck-design-change.ts`:

- Export `currentDeckDesign(db: DatabaseSync, generation: GenerationSnapshot | null, sessionId: string): DesignSnapshot | undefined`. It reads `SELECT design FROM deck_designs WHERE session_id=?`. A row gives `decodeDesignSnapshot(JSON.parse(row.design))`, and an error in this decode gives `DeckError('DECK_CORRUPT')`. No row gives `generation?.design`.
- Export the class `DeckDesignChanges`, with `constructor(private readonly host: EditingHost, private readonly readBrief: (sessionId: string, briefId: string, version: number) => BriefRecord)` and the method `changeDesignSystem(sessionId, input, signal = new AbortController().signal)`. Inside `this.host.asyncAccess`, do these steps in order:

1. Check `sessionId`, `changeId` and `expectedVersion` as `validateDeckEditInput` does. `designSystem.id` matches `^[a-z0-9-]{1,100}$` and `designSystem.version` is a safe integer of 1 or more. Else `DeckError('EDIT_INVALID')`.
2. `fingerprint = sha256Hex(JSON.stringify(['design-change', input.expectedVersion, input.designSystem]))`. A row of `publications` with `publication_id = changeId` and the same fingerprint gives `{ deck: this.host.snapshot(sessionId), replaced, checked }` from its receipt JSON. A different fingerprint gives `DeckError('DECK_PUBLICATION_CONFLICT')`.
3. No row of `decks` gives `DECK_NOT_CONFIRMED`. A different version gives `DECK_STALE`. No generation, a state that is not `generated`, or a slide with `revision` 0 gives `DESIGN_CHANGE_UNAVAILABLE`.
4. `current = currentDeckDesign(...)`. The same `id` and `version` as `input.designSystem` gives `DESIGN_SYSTEM_UNCHANGED`.
5. `next = resolveDesign({ designSystem: input.designSystem, template: current.template }, this.host.options.designCatalog?.() ?? builtInDesignCatalog)`. A `DesignError` with the code `DESIGN_SYSTEM_NOT_FOUND` gives `DeckError('DESIGN_SYSTEM_NOT_FOUND')`. Another `DesignError` gives `DESIGN_CHANGE_UNAVAILABLE`.
6. `replaced`: when `deck_designs` has no row for the session, read `this.readBrief(sessionId, generation.receipt.briefId, generation.receipt.briefVersion).draft.themeOverrides`. For each role of `Object.keys(next.theme)` that the overrides have, and whose override value is not equal to `next.theme[role]`, add `{ role, from: override, to: next.theme[role] }`. Else `replaced` is `[]`.
7. For each slide in the order of `position`: `loadSlideArtifact` at its revision. A format that is not `html` gives `DESIGN_CHANGE_UNAVAILABLE`. Call `rebuildSlideArtifact` with `next` and the same document. Add `{ slideId, codes }` to the warnings when the slide has layout warnings. `codes` holds each code one time, in the first order.
8. In one `this.host.transaction`: check the receipt and the deck version again, as `editDeck` does. A slide whose revision changed gives `DECK_CONFLICT`. For each slide, insert `revisions` and `artifact_revisions` at revision + 1, and update `slides.revision`. Write the row of `deck_designs` with `INSERT ... ON CONFLICT(session_id) DO UPDATE SET design=excluded.design`. Add 1 to `decks.version`. Insert the receipt `JSON.stringify({ version, replaced, checked })` into `publications`.
9. After the commit, call `this.host.notify(sessionId, version)`. Return `{ deck: this.host.snapshot(sessionId), replaced, checked }`.

In `deck-store.ts`: create `DeckDesignChanges` with the editing host and a function that calls `this.briefs.version`. Add `changeDesignSystem`. In `deck-reads.ts`, `snapshot` calls `currentDeckDesign(host.db, generation, sessionId)` inside its read transaction, and adds `design` when it has a value. `ReadHost` does not change.

- [x] **Step 6: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/deck-design-change.test.mjs packages/presentation/deck/tests/deck-editing.test.mjs`
Expected: PASS. `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 test:direct-edit` and `corepack pnpm@11.28.5 test:generation-publication`
Expected: the counts of Task 16.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 7: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
