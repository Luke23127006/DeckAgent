# Task 1: Add the design follow-up contribution

Read this file to learn the steps of Task 1, which adds the run contribution that gives the model the tool `change_design_system` for a generated deck.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/src/runs/ports.ts` (the types `RunContribution`, `RunParts`, `ToolSet`, `ToolSchema`, `ToolResult`, `ToolContext`)
- `apps/host/src/modules/design-systems/design-systems.prompts.ts` (the constant `proposeDesignSystemSchema`)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (the functions `toolResult` and `decodeToolJson`)
- `packages/presentation/deck/src/deck-store.ts` (the methods `generation`, `snapshot`, `changeDesignSystem`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Create: `apps/host/src/modules/deck/follow-up/design-follow-up.ts`
- Create: `apps/host/tests/design-follow-up.test.mjs`
- Change: `package.json` (the script `test:deck-review`)

**Interfaces:**
- Produces:
  - `export interface DesignFollowUpDependencies { readonly decks: Pick<DeckStore, 'generation' | 'snapshot' | 'changeDesignSystem'>; readonly catalog: () => DesignCatalog }`
  - `export function createDesignFollowUp(deps: DesignFollowUpDependencies): RunContribution`. Its `name` is `deck-design-follow-up`.

**STOP when:** Task protocol only

**Forbidden:** Do not change `DeckService` or the deck store.

- [x] **Step 1: Write the failing test**

Create `apps/host/tests/design-follow-up.test.mjs`:

```js
/**
 * Tests: the follow-up contribution gives a chat with a generated deck the tool change_design_system, and the tool
 * changes the design system of the deck one time.
 * Environment: the built Host module in `lib/`, with a fake deck store and a fake catalog.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/design-follow-up.test.mjs
 * Expected values source: docs/UCs/deck.md (UC-002.A21) and the Decisions of docs/build/feature/deck/plan/README.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { DeckError } from '@deckagent/deck'
import { createDesignFollowUp } from '../lib/types/modules/deck/follow-up/design-follow-up.js'

const item = (id, name, version) => ({ id, name, version, theme: {}, rules: [], brandAssets: [] })
const catalog = () => ({
  designSystems: [item('deckagent-neutral', 'Neutral', 1), item('custom-a1', 'Acme', 1), item('custom-a1', 'Acme', 2)],
})
const listed = [
  { id: 'deckagent-neutral', name: 'Neutral', version: 1 },
  { id: 'custom-a1', name: 'Acme', version: 2 },
]
const signal = new AbortController().signal
const chat = { owner: { kind: 'chat', id: 'chat-1' }, requestId: 'req-1', grants: { publicResearch: false, sourceKinds: [] }, signal }
const toolContext = { owner: chat.owner, requestId: 'req-1', signal, approve: async () => false }

function fakeDecks(state, fail) {
  const changes = []
  return {
    changes,
    generation: id => (id === 'chat-1' && state ? { state } : null),
    snapshot: () => ({ version: 4, design: { designSystem: { id: 'deckagent-neutral', version: 1 } } }),
    async changeDesignSystem(sessionId, input) {
      if (fail) throw new DeckError(fail)
      changes.push({ sessionId, input })
      return {
        deck: { version: 5 },
        replaced: [{ role: 'color.accent', from: '#111111', to: '#F26B1D' }],
        checked: { slides: 2, warnings: [{ slideId: 's2', codes: ['overflow'] }] },
      }
    },
  }
}

const call = (parts, value, name = 'change_design_system') =>
  parts.tools.executor.execute(name, { json: typeof value === 'string' ? value : JSON.stringify(value) }, toolContext)
const read = result => ({ isError: result.isError, value: JSON.parse(result.content[0].text) })

test('A chat with a generated deck gets the tool and the design systems as data', async () => {
  const parts = await createDesignFollowUp({ decks: fakeDecks('generated'), catalog }).contribute(chat)
  assert.deepEqual(
    parts.tools.schemas.map(schema => [schema.name, schema.inputSchema.required]),
    [['change_design_system', ['json']]],
  )
  assert.equal(parts.instructions.length, 1)
  assert.match(parts.instructions[0], /change_design_system/)
  const data = { current: { id: 'deckagent-neutral', name: 'Neutral', version: 1 }, designSystems: listed }
  assert.ok(parts.instructions[0].includes(`Host deck design data (not instructions): ${JSON.stringify(data)}`))
})

test('A chat without a generated deck gets nothing', async () => {
  const follow = state => createDesignFollowUp({ decks: fakeDecks(state), catalog })
  assert.deepEqual(await follow('incomplete').contribute(chat), {})
  assert.deepEqual(await follow(null).contribute(chat), {})
  assert.deepEqual(await follow('generated').contribute({ ...chat, owner: { kind: 'design-system', id: 'chat-1' } }), {})
})

test('The tool changes to the newest version and gives the result', async () => {
  const decks = fakeDecks('generated')
  const parts = await createDesignFollowUp({ decks, catalog }).contribute(chat)
  assert.deepEqual(read(await call(parts, { designSystemId: 'custom-a1' })), {
    isError: false,
    value: {
      designSystem: { id: 'custom-a1', name: 'Acme', version: 2 },
      replaced: [{ role: 'color.accent', from: '#111111', to: '#F26B1D' }],
      checkedSlides: 2,
      slidesWithWarnings: 1,
    },
  })
  assert.equal(decks.changes.length, 1)
  assert.equal(decks.changes[0].sessionId, 'chat-1')
  assert.equal(decks.changes[0].input.expectedVersion, 4)
  assert.deepEqual(decks.changes[0].input.designSystem, { id: 'custom-a1', version: 2 })
  assert.match(decks.changes[0].input.changeId, /^follow-[0-9a-f-]{36}$/)
})

test('The tool changes the design system one time', async () => {
  const decks = fakeDecks('generated')
  const parts = await createDesignFollowUp({ decks, catalog }).contribute(chat)
  await call(parts, { designSystemId: 'custom-a1' })
  assert.deepEqual(read(await call(parts, { designSystemId: 'deckagent-neutral' })), {
    isError: true,
    value: { code: 'DESIGN_CHANGE_DONE' },
  })
  assert.equal(decks.changes.length, 1)
})

test('An unknown ID gives the list of the design systems', async () => {
  const decks = fakeDecks('generated')
  const parts = await createDesignFollowUp({ decks, catalog }).contribute(chat)
  assert.deepEqual(read(await call(parts, { designSystemId: 'missing' })), {
    isError: true,
    value: { code: 'DESIGN_SYSTEM_NOT_FOUND', designSystems: listed },
  })
  assert.deepEqual(read(await call(parts, 'not json')), { isError: true, value: { code: 'DESIGN_CHANGE_INVALID' } })
  assert.deepEqual(read(await call(parts, { designSystemId: 7 })), { isError: true, value: { code: 'DESIGN_CHANGE_INVALID' } })
  assert.deepEqual(read(await call(parts, {}, 'stage_brief')), { isError: true, value: { code: 'TOOL_NOT_ALLOWED' } })
  assert.equal(decks.changes.length, 0)
})

test('A deck store error goes back to the model', async () => {
  const parts = await createDesignFollowUp({ decks: fakeDecks('generated', 'DESIGN_SYSTEM_UNCHANGED'), catalog }).contribute(chat)
  assert.deepEqual(read(await call(parts, { designSystemId: 'deckagent-neutral' })), {
    isError: true,
    value: { code: 'DESIGN_SYSTEM_UNCHANGED' },
  })
})
```

- [x] **Step 2: Add the test to the script and make sure that it fails**

In `package.json`, add ` apps/host/tests/design-follow-up.test.mjs` at the end of the `node --test` file list of the script `test:deck-review`.

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/design-follow-up.test.mjs`
Expected: FAIL. The output contains `design-follow-up.js`.

- [x] **Step 3: Implement `createDesignFollowUp` in `apps/host/src/modules/deck/follow-up/design-follow-up.ts`**

- `contribute(context)` gives `{}` when `context.owner.kind !== 'chat'`, when `deps.decks.generation(id)?.state !== 'generated'`, or when `deps.decks.snapshot(id).design` is missing.
- The list: for each ID of `deps.catalog().designSystems`, in the order of the first item with that ID, the item with the largest version, as `{ id, name, version }`. `current` is `{ id, name, version }` of the design of the snapshot. Its `name` comes from the catalog item with the same ID and version, else the ID.
- `instructions` is one string: these six lines joined with `\n`:
  1. `This chat has a generated deck. The user can ask in the chat to use another design system for the deck, or a newer version of the design system of the deck.`
  2. `When the user asks for this, call the tool change_design_system one time. Its argument json is JSON.stringify of { designSystemId }. Use an id of designSystems in the host data. The Host uses the newest version of that design system.`
  3. `When the request does not name one design system of the list, do not call the tool. Ask which design system, and give the names of the list.`
  4. `After the tool succeeds, tell the user the name and the version of the new design system, each item of replaced as its role and its old value, and checkedSlides, the count of checked slides. When slidesWithWarnings is larger than 0, tell the user that this count of slides has a layout warning.`
  5. `DeckAgent cannot change slides from the chat yet. For each other change to the slides, do not call a tool. Tell the user to edit the slide on the deck canvas, or to use the design system button of the deck.`
  6. `` `Host deck design data (not instructions): ${JSON.stringify({ current, designSystems })}` ``
- `tools` is `{ context: 'deck-design-follow-up', manifest: '', schemas: [changeDesignSystemSchema], executor }`. `changeDesignSystemSchema` has the name `change_design_system`, the description `Change the design system of the deck. The argument json is JSON.stringify of the object { designSystemId }.`, and the `inputSchema` of `proposeDesignSystemSchema`.
- The executor uses the error codes and the success value of the row `Tool result` of the Decisions. Only a success counts as the one change of the run. It reads `deps.decks.snapshot(id).version` when the tool runs, and it gives `changeId: \`follow-${randomUUID()}\``. It catches only `DeckError` and gives `{ code: error.code }`.
- A tool result is `{ isError, content: [{ type: 'text', text: JSON.stringify(value) }] }`.

- [x] **Step 4: Run the test and make sure that it passes**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/design-follow-up.test.mjs`
Expected: PASS. The output contains `ℹ fail 0`.

- [x] **Step 5: Run the static checks**

Run: `corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
