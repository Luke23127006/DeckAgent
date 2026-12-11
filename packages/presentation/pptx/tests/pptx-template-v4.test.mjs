/**
 * Tests: PPTX slides draw the 7 layouts of the template v4.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-template-v4.test.mjs
 * Expected values source: docs/UCs/deck.md (BR-018.V3) and the rules table of
 * docs/build/feature/design-systems/plan/task-93-draw-the-v4-layouts-in-pptx.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, resolveDesign } from '@deckagent/design'
import { inspectPptx, PptxFormatAdapter } from '../lib/index.js'

const design = resolveDesign(
  { designSystem: { id: 'deckagent-neutral', version: 1 }, template: { id: 'html-basic', version: 4 } },
  builtInDesignCatalog,
)

const metric = (value, label) => ({ value, label })

const documents = {
  agenda: [{ id: 'b', kind: 'bullets', items: ['Problem', 'Solution', 'Ask'] }],
  cards: [
    {
      id: 'c',
      kind: 'columns',
      columns: [{ bullets: ['Fast', 'Ships in days'] }, { bullets: ['Safe', 'Local data'] }],
    },
  ],
  'big-number': [{ id: 'm', kind: 'metrics', items: [metric('42%', 'More users')] }],
  timeline: [
    { id: 'm', kind: 'metrics', items: [metric('2024', 'Idea'), metric('2025', 'Pilot'), metric('2026', 'Launch')] },
  ],
  quote: [
    { id: 'l', kind: 'lead', text: 'It saves me an hour each day.' },
    { id: 'n', kind: 'source-note', text: 'A teacher' },
  ],
  table: [
    { id: 'c', kind: 'columns', columns: [{ bullets: ['Plan', 'Free', 'Pro'] }, { bullets: ['Price', '0', '9 USD'] }] },
  ],
  closing: [{ id: 's', kind: 'subtitle', text: 'Questions?' }],
}

const context = layoutId => ({
  design,
  layoutId,
  document: {
    schemaVersion: 1,
    slideId: `slide-${layoutId}`,
    title: 'Deck title',
    layoutIntent: layoutId,
    nodes: documents[layoutId],
    provenance: [],
  },
  assets: [],
})

const adapter = new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })
const build = async layoutId => adapter.build(adapter.context(context(layoutId)).starter, context(layoutId))

for (const layoutId of Object.keys(documents))
  test(`A ${layoutId} slide builds with its title`, async () => {
    const [xml] = (await inspectPptx((await build(layoutId)).bytes)).slideXml
    assert.ok(xml.includes('Deck title'))
  })

test('A closing slide has the title size of a cover slide', async () => {
  const firstSize = xml => xml.match(/sz="(\d+)"/)[1]
  const [closing] = (await inspectPptx((await build('closing')).bytes)).slideXml
  const cover = {
    ...context('closing'),
    layoutId: 'cover',
    document: { ...context('closing').document, layoutIntent: 'cover' },
  }
  const [coverXml] = (await inspectPptx((await adapter.build(adapter.context(cover).starter, cover)).bytes)).slideXml
  assert.equal(firstSize(closing), firstSize(coverXml))
})

test('A big-number slide has a value at the display size', async () => {
  const [xml] = (await inspectPptx((await build('big-number')).bytes)).slideXml
  assert.ok(xml.includes(`sz="${Math.round(design.theme['type.display'] * 0.75 * 100)}"`))
})
