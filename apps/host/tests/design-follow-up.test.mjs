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

const chat = {
  owner: { kind: 'chat', id: 'chat-1' },
  requestId: 'req-1',
  grants: { publicResearch: false, sourceKinds: [] },
  signal,
}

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
  assert.deepEqual(
    await follow('generated').contribute({ ...chat, owner: { kind: 'design-system', id: 'chat-1' } }),
    {},
  )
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
  assert.deepEqual(read(await call(parts, { designSystemId: 7 })), {
    isError: true,
    value: { code: 'DESIGN_CHANGE_INVALID' },
  })
  assert.deepEqual(read(await call(parts, {}, 'stage_brief')), { isError: true, value: { code: 'TOOL_NOT_ALLOWED' } })
  assert.equal(decks.changes.length, 0)
})

test('A deck store error goes back to the model', async () => {
  const parts = await createDesignFollowUp({
    decks: fakeDecks('generated', 'DESIGN_SYSTEM_UNCHANGED'),
    catalog,
  }).contribute(chat)
  assert.deepEqual(read(await call(parts, { designSystemId: 'deckagent-neutral' })), {
    isError: true,
    value: { code: 'DESIGN_SYSTEM_UNCHANGED' },
  })
})
