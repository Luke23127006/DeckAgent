/**
 * Tests: HTML slides on the template v4 draw timeline, quote and table, and pass the layout check.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-template-v4-more.test.mjs
 * Expected values source: docs/UCs/deck.md (BR-018.V3) and the rules table of
 * docs/build/feature/design-systems/plan/task-92-draw-timeline-quote-and-table-in-html.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, resolveDesign } from '@deckagent/design'
import { HtmlFormatAdapter } from '../lib/index.js'

const ref = version => ({
  designSystem: { id: 'deckagent-neutral', version: 1 },
  template: { id: 'html-basic', version },
})

const table = {
  id: 'c',
  kind: 'columns',
  columns: [{ bullets: ['Plan', 'Free', 'Pro'] }, { bullets: ['Price', '0', '9 USD'] }],
}

const documents = {
  timeline: {
    title: 'Roadmap',
    nodes: [
      {
        id: 'm',
        kind: 'metrics',
        items: [
          { value: '2024', label: 'Idea' },
          { value: '2025', label: 'Pilot' },
          { value: '2026', label: 'Launch' },
        ],
      },
    ],
  },
  quote: {
    title: 'What users say',
    nodes: [
      { id: 'l', kind: 'lead', text: 'It saves me an hour each day.' },
      { id: 'n', kind: 'source-note', text: 'A teacher' },
    ],
  },
  table: { title: 'Plans', nodes: [table] },
}

const context = layoutId => ({
  design: resolveDesign(ref(4), builtInDesignCatalog),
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
  test(`A ${layoutId} slide on v4 has its classes`, async () => {
    assert.ok((await build(layoutId)).includes(`class="da3-slide da3-${layoutId} da3-plan-${layoutId}"`))
  })

test('A table has the row class of its columns', async () => {
  const page = await build('table')
  assert.ok(page.includes('<div class="da3-column-grid da3-rows-3" data-node-id="c">'))
  assert.ok(page.includes('.da3-table li:first-child{font-weight:700;'))
})

test('A quote and a timeline have their CSS', async () => {
  assert.ok((await build('quote')).includes('.da3-quote .da3-lead{'))
  assert.ok((await build('timeline')).includes('.da3-timeline .da3-metric{'))
})
