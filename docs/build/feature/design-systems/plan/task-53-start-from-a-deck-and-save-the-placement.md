# Task 53: Start from a deck and save the placement

Read this file to add the deck start, the logo placement and the logo limit to the Host (Task 53).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `apps/host/src/modules/design-systems/design-systems.proposals.ts`
- `apps/host/src/modules/design-systems/design-systems.prompts.ts` (the function `designSystemReadingInstructions` and the constant `proposeDesignSystemSchema`)
- `apps/host/src/modules/design-systems/design-systems.service.ts` (the method `save`)
- `apps/host/src/modules/design-systems/design-systems.routes.ts`
- `apps/host/src/modules/design-systems/design-systems.errors.ts`
- `apps/host/src/modules/design-systems/brand-files.store.ts` (the limit of a kept file)
- `apps/host/src/server.ts` (the creation of `designSystems`, of the proposals, of `chats` and of `deck`)
- `e2e/design-system-save.test.mjs` (the function `setup` and the test `A saved design system keeps its fonts and logo, and the bytes stay after a delete`)
- `e2e/deck-design-change.test.mjs` (the constant `generationRuntime` and the first test)

**Files:**
- Create: `apps/host/src/modules/design-systems/deck-starts.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.prompts.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.service.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.routes.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.errors.ts`
- Change: `apps/host/src/modules/design-systems/brand-files.store.ts`
- Change: `apps/host/src/server.ts`
- Change: `e2e/design-system-save.test.mjs` (the save of the test `A saved design system keeps its fonts and logo, and the bytes stay after a delete` only: add `logoPlacement: { corner: 'top-right', size: 'medium' }`, and add that `placement` to the expected logo)
- Create: `e2e/design-system-deck-start.test.mjs`
- Change: `package.json` (the script `test:design-systems`: add the new test file at the end)

**Interfaces:**
- Uses: `DeckStartView`, `DeckStartList`, `LogoPlacement`, `DesignSystemProposalStart.deck?`, `DesignSystemSaveBody.logoPlacement?` from `@deckagent/host-contracts`. `readLogoPlacement` and `withBrandAssets(from, reading, uses, logo)` from `@deckagent/design`.
- Produces in `deck-starts.ts`: `export async function deckStarts(chats: { list(): Promise<readonly { readonly sessionId: string; readonly title?: string; readonly hasSlides?: boolean; readonly workspaceId: string; readonly updatedAt: string }[]> }, decks: { snapshot(sessionId: string): { readonly design?: DesignSnapshot } }): Promise<DeckStartView[]>`. It does not import a module of `chats` or `deck`.
- `DesignSystemProposalsOptions` adds `readonly decks: () => Promise<readonly DeckStartView[]>`.
- `DesignSystemService.save(proposal, name, expectedVersion, logoPlacement: LogoPlacement | null)`.
- `GET /api/design-systems/decks` gives `200` and `{ decks: await deckStarts(...) }`.

Rules:

| Part | Rule |
| --- | --- |
| Deck list | A chat is in the list when `hasSlides` is `true` and `snapshot(sessionId).design` exists. `title` is the title of the chat, or `null`. Order: `updatedAt` descending, then `sessionId` ascending |
| Start from a deck | With `body.deck`, the Host finds the deck in `await options.decks()`. No deck gives `DESIGN_START_DECK_NOT_FOUND` (404). The start is `{ ...deck.designSystem, name: deck.title ?? 'Untitled chat', theme: deck.theme, rules: deck.rules, brandAssets: deck.brandAssets }`. The Host does not read `body.from`. With `body.deck`, empty words do not give `DESIGN_RULES_EMPTY` |
| Proposal | `deck` is `body.deck ?? null`. The executor calls `withBrandAssets(from, applyBrandReading(from, json, names), uses, readLogoPlacement(json, names))` with the same `json` |
| Prompt | The instructions and the tool schema allow the optional key `logo`: `null`, or `{ corner, size, from }` with the values of `LogoPlacement` and `from` as a file source or `null`. The instructions say: give `logo` only when the words or a file say where the logo goes on a slide |
| Save | After the conflict check: when `logoPlacement` is not `null`, the logo of the proposal gets it. Then a logo without `placement` gives `DESIGN_LOGO_PLACEMENT_MISSING` (400). The saved payload has the assets with the placement |
| Route of the save | Passes `body.logoPlacement ?? null` |
| Logo limit | A kept file of kind `image` over 262,144 bytes gives `BRAND_ASSET_TOO_LARGE`. A font keeps the limit 2,097,152 bytes |
| `server.ts` | `decks: () => deckStarts(chats, deck)`, read when the start runs. Use the same late binding that `server.ts` uses for `brandAssets` |

**STOP when:** Task protocol, and also: the chat list of `chats` has no `workspaceId` or no `updatedAt`. Or `deck.snapshot` fails for a chat of a workspace that is not open.

**Forbidden:** Do not change a test of `e2e/design-system-save.test.mjs` other than the one that the `Files` block names.

- [x] **Step 1: Write the failing test**

Create `e2e/design-system-deck-start.test.mjs`. Copy the constant `generationRuntime` and the steps that make a deck of two slides from `e2e/deck-design-change.test.mjs` into a function `makeDeck(f, dir, accent)`. In that function, before `saveBrief`, set `draft.themeOverrides = { 'color.accent': accent }`. The function waits until the state of the generation is `generated` and gives the session ID. Copy the function `setup` from `e2e/design-system-save.test.mjs`, and add `generationRuntime` to the options of `startApp`. Then add these tests:

```js
/**
 * Tests: the deck list, the start of a setup from the theme of a deck, the placement of the logo of a save and the
 * limit of a logo file.
 * Environment: the Host of startApp with the fake OpenCode, a fake generation runtime, the real CDP renderer and a
 * temporary data folder. The fake calls the tool propose_design_system with the reading of `<log>.workflow.json`.
 * Run: corepack pnpm@11.28.5 build && node --test e2e/design-system-deck-start.test.mjs
 * Expected values source: docs/UCs/design-systems.md (UC-010.A11, BR-017.V6, BR-017.V8, FR-097.h, FR-099.h) and the
 * Decisions of docs/build/feature/design-systems/plan/README.md.
 */

test('A setup starts from the theme of a deck', { timeout: 120000 }, async t => {
  const { f, dir, start } = await setup(t)
  const sessionId = await makeDeck(f, dir, '#123456')
  const list = (await f.call('design-systems/decks')).data.decks
  assert.deepEqual(
    list.map(item => [item.sessionId, item.theme['color.accent'], item.title]),
    [[sessionId, '#123456', null]],
  )
  const view = await start({ setupId: 'setup-deck', deck: sessionId }, empty)
  assert.equal(view.proposal.deck, sessionId)
  assert.equal(view.proposal.from.name, 'Untitled chat')
  assert.equal(view.proposal.theme['color.accent'], '#123456')
  assert.equal(view.proposal.sources['color.accent'], 'kept')
  const code = async body => {
    const response = await f.call('design-systems/proposals', 'POST', body)
    return [response.status, response.data.error?.code]
  }
  const body = {
    setupId: 'setup-x',
    selection: { provider: 'test', model: 'model-a' },
    words: 'x',
    from: neutral,
    change: false,
  }
  assert.deepEqual(await code({ ...body, deck: 'chat-missing' }), [404, 'DESIGN_START_DECK_NOT_FOUND'])
  assert.deepEqual(await code({ ...body, deck: sessionId, change: true }), [400, 'INVALID_REQUEST'])
})

test('A save needs a placement for the logo', { timeout: 60000 }, async t => {
  const { f, start, save, version, upload } = await setup(t)
  assert.equal((await upload('setup-logo', 'logo.png', png)).data.use, 'logo')
  const unplaced = await start({ setupId: 'setup-logo' }, empty)
  assert.equal(unplaced.proposal.logoPlacementFrom, null)
  const body = { requestId: unplaced.requestId, name: 'Logo Brand', expectedVersion: await version() }
  const missing = await save(body)
  assert.deepEqual([missing.status, missing.data.error.code], [400, 'DESIGN_LOGO_PLACEMENT_MISSING'])
  const placement = { corner: 'top-right', size: 'medium' }
  const saved = await save({ ...body, logoPlacement: placement })
  assert.equal(saved.status, 200)
  const system = saved.data.list.designSystems.find(item => item.name === 'Logo Brand')
  assert.deepEqual(system.brandAssets[0].placement, placement)
  assert.equal((await upload('setup-words', 'logo.png', png)).status, 201)
  const words = await start(
    { setupId: 'setup-words' },
    { ...empty, logo: { corner: 'bottom-left', size: 'small', from: null } },
  )
  assert.equal(words.proposal.logoPlacementFrom, 'words')
  assert.deepEqual(words.proposal.brandAssets[0].placement, { corner: 'bottom-left', size: 'small' })
})

test('A logo file over 256 KiB is refused, and a font file up to 2 MiB is kept', async t => {
  const { upload } = await setup(t)
  const sized = size => Buffer.concat([png.subarray(0, 8), Buffer.alloc(size - 8)])
  const big = await upload('setup-size', 'big.png', sized(262145))
  assert.deepEqual([big.data.state, big.data.rejectionCode], ['rejected', 'BRAND_ASSET_TOO_LARGE'])
  assert.equal((await upload('setup-size', 'edge.png', sized(262144))).data.state, 'ready')
  const font = Buffer.concat([Buffer.from('OTTO'), Buffer.alloc(300000)])
  assert.equal((await upload('setup-size', 'Brand.otf', font)).data.state, 'ready')
})
```

The function `setup` gives `{ f, dir, start, save, version, upload }`:
- `start(fields, reading)` writes `{ designSystemReadings: [reading] }` to `${f.log}.workflow.json`, posts `{ setupId, selection: { provider: 'test', model: 'model-a' }, words: 'Brand rules. [workflow]', from: neutral, change: false, ...fields }` to `design-systems/proposals`, waits until the status is not `reading`, asserts the status `proposed`, and gives the view.
- `upload(setupId, name, bytes)` posts a `FormData` with the field `file` to `design-systems/setups/${setupId}/files`. Copy the upload of `e2e/design-system-save.test.mjs`.
- The constants: `neutral = { id: 'deckagent-neutral', version: 1 }`, `empty = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {}, ruleSources: [] }` and `png = encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 255) })` from `scripts/lib/png.mjs`.

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-deck-start.test.mjs`
Expected: FAIL. The output contains `design-systems/decks` or `404` or `DESIGN_LOGO_PLACEMENT_MISSING`.

- [x] **Step 3: Implement the deck list, the start from a deck, the placement and the logo limit**

Use the rules table. Add `DESIGN_LOGO_PLACEMENT_MISSING` (400) and `DESIGN_START_DECK_NOT_FOUND` (404) to `design-systems.errors.ts`.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-deck-start.test.mjs e2e/design-system-save.test.mjs`
Expected: PASS. The output contains `ℹ fail 0`. On this machine, run it with `TEMP` and `TMP` set to the long path of the temporary folder when the renderer gives `ARTIFACT_RENDERER_UNAVAILABLE`.

Run: `corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:local-web`
Expected: the fail counts of the table `Fail counts before Revision 7` of the report of Task 48, or less.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
