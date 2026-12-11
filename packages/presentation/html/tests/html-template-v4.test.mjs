/**
 * Tests: HTML slides on the template v4 draw agenda, cards, big-number and closing, and pass the layout check.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-template-v4.test.mjs
 * Expected values source: docs/UCs/deck.md (BR-018.V3) and the rules table of
 * docs/build/feature/design-systems/plan/task-91-draw-agenda-cards-big-number-and-closing-in-html.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, resolveDesign } from '@deckagent/design'
import { HtmlFormatAdapter } from '../lib/index.js'

const design = resolveDesign(
  { designSystem: { id: 'deckagent-neutral', version: 1 }, template: { id: 'html-basic', version: 4 } },
  builtInDesignCatalog,
)

const documents = {
  agenda: { title: 'Agenda', nodes: [{ id: 'b', kind: 'bullets', items: ['Problem', 'Solution', 'Ask'] }] },
  cards: {
    title: 'Why us',
    nodes: [
      {
        id: 'c',
        kind: 'columns',
        columns: [{ bullets: ['Fast', 'Ships in days'] }, { bullets: ['Safe', 'Local data'] }],
      },
    ],
  },
  'big-number': {
    title: 'Growth',
    nodes: [
      { id: 'm', kind: 'metrics', items: [{ value: '42%', label: 'More users each month' }] },
      { id: 'n', kind: 'source-note', text: 'Survey 2026' },
    ],
  },
  closing: { title: 'Thank you', nodes: [{ id: 's', kind: 'subtitle', text: 'Questions?' }] },
}

const context = layoutId => ({
  design,
  layoutId,
  document: {
    schemaVersion: 1,
    slideId: `slide-${layoutId}`,
    layoutIntent: layoutId,
    provenance: [],
    ...documents[layoutId],
  },
  assets: [],
})

const html = new HtmlFormatAdapter()

const build = async layoutId =>
  new TextDecoder().decode((await html.build(html.context(context(layoutId)).starter, context(layoutId))).bytes)

for (const layoutId of Object.keys(documents))
  test(`A ${layoutId} slide on v4 has its classes and the layout policy`, async () => {
    const page = await build(layoutId)
    assert.ok(page.includes(`class="da3-slide da3-${layoutId} da3-plan-${layoutId}"`))
    assert.ok(page.includes('<meta name="deckagent-layout-policy" content="html-layout-v3">'))
  })

test('Cards, big-number and closing have their CSS', async () => {
  assert.ok((await build('cards')).includes('.da3-cards li:first-child{'))
  assert.ok((await build('big-number')).includes('.da3-big-number .da3-metric strong{font-size:var(--type-display)}'))
  assert.ok(
    (await build('closing')).includes(
      '<div class="da3-words"><p class="da3-text" data-node-id="s">Questions?</p></div>',
    ),
  )
})
