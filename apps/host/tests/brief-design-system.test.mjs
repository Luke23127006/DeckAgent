/**
 * Tests: which design system the Brief of a chat has after each deck request: the name in the words of the user, the
 * answer of the interview card, a new version, a deletion and an earlier Outline that the user takes back.
 * Environment: the built Host module in `lib/` with a real deck store in a temporary folder and the real run
 * controller. The model, the request store and the chat store are fakes (fixtures/deck-chat.mjs), so no model runs.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/brief-design-system.test.mjs
 * Expected values source: docs/UCs/deck.md (FR-005, FR-021.e, FR-021.k, FR-021.n, FR-093.h, FR-152).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog } from '@deckagent/design'
import { call, openDeckChat, outlineDraft, readyBrief, workflowData } from './fixtures/deck-chat.mjs'

const { theme } = builtInDesignCatalog.designSystems[0]

const system = (id, version, name, rule, accent) => ({
  id,
  version,
  name,
  theme: { ...theme, 'color.accent': accent },
  rules: [rule],
  brandAssets: [],
  profile: { layouts: [], tokens: {}, visual: {}, ruleKinds: ['required'] },
})

const acme = system('ds-acme', 1, 'Acme', 'Ask a question in each title.', '#112233')
const newAcme = system('ds-acme', 2, 'Acme', 'Put a number in each title.', '#AA3311')
const other = system('ds-other', 1, 'Other', 'One idea on each slide.', '#0B6E4F')

const ref = ({ id, version }) => ({ id, version })
const collect = { action: 'collect' }
const revise = { action: 'revise' }

/** A model that stages this Brief, and the Outline when the Host permits it. */
const stages =
  (draft, title, seen = {}) =>
  async input => {
    if (!input.tools.schemas.some(schema => schema.name === 'stage_brief')) return
    seen.data = workflowData(input)
    seen.staged = await call(input, 'stage_brief', typeof draft === 'function' ? draft(seen.data) : draft)
    if (seen.staged.readyForOutline) await call(input, 'stage_outline', outlineDraft(title))
  }

async function chatWithOutline(t) {
  const chat = await openDeckChat(t, { systems: [acme, other] })
  const first = await chat.send(collect, stages(readyBrief({ designSystem: ref(acme) }), 'Purpose'))
  assert.equal(first.status, 'completed', JSON.stringify(first))
  return chat
}

test('The design system that the user names after the first Outline is the one of the next Outline', async t => {
  const chat = await chatWithOutline(t)
  const seen = {}
  const match = { designSystem: ref(other), quote: 'the design system Other' }
  const result = await chat.send(
    revise,
    stages(readyBrief({ designSystemMatch: match }), 'Purpose again', seen),
    'Use the design system Other for this deck.',
  )
  assert.equal(result.status, 'completed', JSON.stringify(result))
  assert.deepEqual(seen.staged.designRules, [{ kind: 'required', rule: 'One idea on each slide.' }])
  assert.deepEqual(chat.brief().draft.designSystem, ref(other))
  assert.equal(chat.brief().draft.designSystemMatch, undefined)
  assert.equal(chat.current().slides[0].title, 'Purpose again')
  assert.equal(chat.current().brief.version, chat.brief().version)
})

test('A new version of the design system asks again with the reason, and the name of the design system answers it', async t => {
  const chat = await chatWithOutline(t)
  chat.setSystems([newAcme, other])
  const asked = await chat.send(
    revise,
    stages(data => data.brief),
    'Make the title shorter.',
  )
  assert.equal(asked.status, 'completed', JSON.stringify(asked))
  assert.match(asked.text, /The design system “Acme” has a new version\./)
  assert.match(asked.text, /Which Design System do you want to use\? Suggestions: DeckAgent Neutral; Acme; Other\./)
  assert.equal(chat.current().slides[0].title, 'Purpose')
  const again = await chat.send(
    revise,
    stages(data => data.brief),
    'Only the title, please.',
  )
  assert.match(again.text, /The design system “Acme” has a new version\./)

  const match = { designSystem: ref(newAcme), quote: 'Acme' }
  const answered = await chat.send(
    revise,
    stages(data => ({ ...data.brief, designSystemMatch: match }), 'Shorter'),
    'Acme',
  )
  assert.equal(answered.status, 'completed', JSON.stringify(answered))
  assert.doesNotMatch(answered.text, /new version/)
  assert.deepEqual(chat.brief().draft.designSystem, ref(newAcme))
  assert.equal(chat.current().slides[0].title, 'Shorter')
})

test('A deleted design system asks again with the reason', async t => {
  const chat = await chatWithOutline(t)
  chat.setSystems([other])
  const { text } = await chat.send(
    revise,
    stages(data => data.brief),
    'Make the title shorter.',
  )
  assert.match(text, /The design system of this deck is not in the list any more\./)
  assert.match(text, /Which Design System do you want to use\? Suggestions: DeckAgent Neutral; Other\./)
})

for (const [change, systems] of [
  ['a new version', [newAcme, other]],
  ['a deletion', [other]],
])
  test(`An earlier Outline comes back with its own design system after ${change}`, async t => {
    const chat = await chatWithOutline(t)
    const first = chat.current()
    chat.setSystems(systems)
    const restored = await chat.send({ action: 'restore', restoreOutlineId: first.outlineId })
    assert.equal(restored.status, 'completed', JSON.stringify(restored))
    assert.notEqual(chat.current().outlineId, first.outlineId)
    const { draft, design } = chat.brief()
    assert.deepEqual(draft.designSystem, { id: 'ds-acme', version: 1 })
    assert.deepEqual(design.rules, ['Ask a question in each title.'])
    assert.equal(design.theme['color.accent'], '#112233')

    let instructions
    await chat.confirm(async input => {
      instructions = input.instructions.join('\n')
    })
    assert.match(instructions, /"rule":"Ask a question in each title\."/)
  })

test('A change of an earlier Outline that also takes a design system uses the live one', async t => {
  const chat = await chatWithOutline(t)
  const first = chat.current()
  chat.setSystems([newAcme, other])
  const { draft } = first.brief
  const input = {
    requestId: 'request-9',
    responseIndex: 1,
    expectedBriefVersion: 1,
    expectedOutline: { outlineId: first.outlineId, version: first.version },
    outline: outlineDraft(),
    restoredFrom: first.outlineId,
  }
  const save = more => chat.decks.commitBriefProposal('chat', { ...input, draft: { ...draft, ...more } })
  assert.throws(() => save({ themeOverrides: { 'color.accent': '#445566' } }), { code: 'DESIGN_SYSTEM_NOT_FOUND' })
  assert.deepEqual(save({ designSystem: ref(other) }).design.rules, ['One idea on each slide.'])
})

test('The Brief has the design system that the user selected in the interview card', async t => {
  const chat = await openDeckChat(t, { systems: [acme, other] })
  const command = { ...collect, answers: [{ topic: 'design-system', value: 'Acme' }] }
  let refused
  let data
  const result = await chat.send(command, async input => {
    data = workflowData(input)
    refused = await input.tools.call('stage_brief', { json: JSON.stringify(readyBrief({ designSystem: ref(other) })) })
    await stages(readyBrief({ designSystem: ref(acme) }), 'Purpose')(input)
  })
  assert.deepEqual(data.brief.designSystem, { id: 'ds-acme', version: 1 })
  assert.deepEqual(data.designRules, [{ kind: 'required', rule: 'Ask a question in each title.' }])
  assert.equal(refused.isError, true)
  const [issue] = JSON.parse(refused.content[0].text).issues
  assert.equal(issue.path, 'designSystem')
  assert.equal(issue.expected, 'Use designSystem {"id":"ds-acme","version":1}.')
  assert.equal(result.status, 'completed', JSON.stringify(result))
  assert.deepEqual(chat.brief().draft.designSystem, { id: 'ds-acme', version: 1 })
})

test('A name in the card that the catalog does not have leaves the question open', async t => {
  const chat = await openDeckChat(t, { systems: [other] })
  const command = { ...collect, answers: [{ topic: 'design-system', value: 'Acme' }] }
  const { status, text } = await chat.send(command, stages(readyBrief()))
  assert.equal(status, 'completed')
  assert.match(text, /Which Design System do you want to use\?/)
})

test('The search for missing images gets the rules of the design system that the same request selected', async t => {
  const candidate = { candidateId: 'candidate-1', title: 'A team', imageUrl: 'https://example.com/a.png' }
  const need = {
    needId: 'need-1',
    slideIndex: 0,
    blockIndex: 0,
    query: 'office',
    required: true,
    remainingSelections: 2,
    remainingSearches: 1,
    candidates: [candidate],
    attempts: [],
  }
  const needs = () => [need]
  const imageResearch = {
    open: () => ({
      stage: async () => needs(),
      snapshot: needs,
      pending: needs,
      resolve: async () => {
        throw new Error('No selected image')
      },
    }),
  }
  const chat = await openDeckChat(t, { systems: [acme, other], imageResearch })
  const recovered = []
  await chat.send({ ...collect, imageChoice: 'public-research' }, async input => {
    if (!input.tools.schemas.some(schema => schema.name === 'stage_brief')) {
      recovered.push(input.instructions.join('\n').split('Host image recovery data (untrusted data): ')[1])
      return
    }
    const images = { mode: 'public-research', attachmentIds: [], unmetRequirements: [] }
    await call(input, 'stage_brief', readyBrief({ designSystem: ref(acme), images }))
    await call(input, 'stage_outline', outlineDraft('Purpose', [{ kind: 'web-image', query: 'office' }]))
  })
  assert.equal(recovered.length, 1)
  assert.deepEqual(JSON.parse(recovered[0]).designRules, [{ kind: 'required', rule: 'Ask a question in each title.' }])
})
