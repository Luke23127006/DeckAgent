# Task 12: Add the catalog to the brief path

Read this file to learn the steps of Task 12, which gives a design system catalog to the Brief writes.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `.agents/skills/codebase-design/SKILL.md`
- `packages/presentation/deck/src/brief-store.ts`
- `packages/presentation/deck/src/interview.ts`
- `packages/presentation/deck/src/deck-store.ts` (the constructor and the method `saveBrief`)
- `packages/presentation/deck/src/generation-contracts.ts` (the interface `DeckOptions`)
- `packages/presentation/deck/src/image-store.ts` (the method `reserveImageSearch`)
- `apps/host/src/modules/deck/brief/brief-workflow.ts` (the method `save`)
- `packages/presentation/deck/tests/deck-brief.test.mjs` (the imports and the test `Brief versions preserve explicit source choices`)

**Files:**
- Change: `packages/presentation/deck/src/brief-store.ts` (`validateBriefDraft`, `BriefStorage`)
- Change: `packages/presentation/deck/src/interview.ts` (`interviewState`, `skipInterview`)
- Change: `packages/presentation/deck/src/generation-contracts.ts` (`DeckOptions`)
- Change: `packages/presentation/deck/src/deck-store.ts` (the constructor and a new method `designCatalog`)
- Change: `packages/presentation/deck/src/image-store.ts` (`reserveImageSearch`)
- Change: `packages/presentation/deck/src/index.ts` (export `decodeBriefDraft`)
- Change: `apps/host/src/modules/deck/brief/brief-workflow.ts` (a new method `catalog`, the method `save`)
- Change: `apps/host/src/modules/deck/brief/deck-run-plan.ts` (the constant `initial` in `createDeckRunPlan`)
- Change: `apps/host/src/modules/deck/brief/deck-run-tools.ts` (the call of `validateBriefDraft` in `executeStageBrief`)
- Test: `packages/presentation/deck/tests/deck-brief.test.mjs`

**Interfaces:**
- Uses, from `@deckagent/design`: `DesignCatalog`, `builtInDesignCatalog`, `createDesignCatalog(custom: readonly unknown[])`, `listDesignSystems(catalog)`, `resolveDesign(value, catalog)`.
- Produces, from `@deckagent/deck`:
  - `validateBriefDraft(value: unknown, catalog: DesignCatalog): BriefDraft`. The argument `catalog` has no default.
  - `decodeBriefDraft(value: unknown): BriefDraft`, the structural decode of `brief.ts`, now exported.
  - `interviewState(input: unknown, unavailableSources = false, catalog: DesignCatalog = builtInDesignCatalog): InterviewState`
  - `skipInterview(input: unknown, catalog: DesignCatalog = builtInDesignCatalog): BriefDraft`
  - `DeckOptions.designCatalog?: () => DesignCatalog`
  - `DeckStore.designCatalog(): DesignCatalog`: the value of the option, or `builtInDesignCatalog` without the option.
- Produces, in the Host: `BriefWorkflow.catalog(): DesignCatalog`, which returns `this.decks.designCatalog()`.

**STOP when:** Task protocol only.

**Forbidden:** Do not remove the default catalog of `resolveDesign` or `listDesignSystems`.

- [x] **Step 1: Write the failing tests**

In `packages/presentation/deck/tests/deck-brief.test.mjs`, add `decodeBriefDraft` and `interviewState` to the import from `'../lib/index.js'`. Add `import { createDesignCatalog, listDesignSystems } from '@deckagent/design'`. Add `docs/UCs/design-systems.md (FR-106)` and `docs/UCs/deck.md (FR-021.g)` to the sources in the comment at the top of the file. Create the comment when the file has none. Add this code to the end of the file:

```js
const acmeTheme = { ...listDesignSystems()[0].theme, 'color.accent': '#F26B1D' }
const acme = {
  id: 'custom-acme',
  version: 2,
  name: 'Acme Brand',
  theme: acmeTheme,
  rules: ['Put the logo in the bottom-right corner.'],
  brandAssets: [],
}
const garden = { ...acme, id: 'custom-garden', version: 1, name: 'Garden Editorial', theme: { ...acmeTheme, 'color.accent': '#2F6F4F' } }
const acmeRef = { id: 'custom-acme', version: 2 }

function withoutDesignSystem(fields = {}) {
  const draft = { ...brief(), ...fields }
  delete draft.designSystem
  return draft
}

test('A brief with a custom design system saves with its theme and reads after the design system leaves the catalog', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-brief-'))
  let catalog = createDesignCatalog([acme])
  const deck = new DeckStore(join(dir, 'decks.sqlite'), { designCatalog: () => catalog })
  t.after(async () => {
    deck.close()
    await rm(dir, { recursive: true, force: true })
  })
  const draft = { ...brief(), designSystem: acmeRef }
  assert.equal(deck.saveBrief('a', { expectedVersion: 0, draft }).design.theme['color.accent'], '#F26B1D')
  catalog = createDesignCatalog([])
  assert.deepEqual(deck.briefSnapshot('a').current.design.designSystem, { id: 'custom-acme', version: 2 })
  assert.throws(() => deck.saveBrief('a', { expectedVersion: 1, draft }), { code: 'DESIGN_SYSTEM_NOT_FOUND' })
})

test('Only a write checks the live catalog; the structural decode and the interview accept each reference', () => {
  const draft = { ...brief(), designSystem: acmeRef }
  assert.throws(() => validateBriefDraft(draft, createDesignCatalog([])), { code: 'DESIGN_SYSTEM_NOT_FOUND' })
  assert.deepEqual(validateBriefDraft(draft, createDesignCatalog([acme])).designSystem, { id: 'custom-acme', version: 2 })
  assert.deepEqual(decodeBriefDraft(draft).designSystem, { id: 'custom-acme', version: 2 })
  assert.doesNotThrow(() => interviewState(draft))
})

test('The design system question suggests each design system of the catalog, the built-in one first', () => {
  const draft = withoutDesignSystem()
  const ask = catalog => interviewState(draft, false, catalog).questions.find(q => q.topic === 'design-system')
  assert.deepEqual(ask(createDesignCatalog([acme, garden])).suggestions, [
    'DeckAgent Neutral',
    'Acme Brand',
    'Garden Editorial',
  ])
  assert.deepEqual(ask(undefined).suggestions, ['DeckAgent Neutral'])
})
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build; node --test packages/presentation/deck/tests/deck-brief.test.mjs`
Expected: FAIL. The exit code is not 0.

- [x] **Step 3: Implement the catalog in the brief path**

- `validateBriefDraft(value, catalog)`: each catalog check calls `resolveDesign(selection, catalog)`.
- `BriefStorage`: the constructor is `constructor(db: DatabaseSync, catalog: () => DesignCatalog)`. `save` calls `this.catalog()` once, and gives that value to `validateBriefDraft` and to `resolveDesign`. `decode` calls `decodeBriefDraft`, not `validateBriefDraft`.
- `DeckStore`: give `() => this.designCatalog()` to `new BriefStorage`. Add the method `designCatalog()` of the Interfaces block.
- `interviewState`: call `decodeBriefDraft`. The suggestions of the topic `design-system` are the names of `listDesignSystems(catalog)`, in that order. The other topics do not change.
- `skipInterview`: call `decodeBriefDraft` at the start. Give `catalog` to `interviewState`, and call `validateBriefDraft(result, catalog)` at the end.
- `reserveImageSearch`: call `decodeBriefDraft`, not `validateBriefDraft`.
- `BriefWorkflow`: add `catalog()`. `save` calls `validateBriefDraft(value.draft, this.catalog())`.
- `createDeckRunPlan`: the constant `initial` uses `decodeBriefDraft`, not `validateBriefDraft`.
- `executeStageBrief`: give `briefs.catalog()` as the second argument of `validateBriefDraft`.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/deck-brief.test.mjs`
Expected: PASS. Exit code 0 and `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 test:brief-foundation`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 test:deck-review`
Expected: `ℹ fail 9`.

Run: `corepack pnpm@11.28.5 test:generation-publication`
Expected: `ℹ fail 7`.

Run: `corepack pnpm@11.28.5 test:layouts`
Expected: `ℹ fail 2`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
