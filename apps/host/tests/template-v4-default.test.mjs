/**
 * Tests: the template v4 is the default, the model learns how to fill its new layouts, and each new layout has a starter that fits it.
 * Environment: the built packages and Host module in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/template-v4-default.test.mjs
 * Expected values source: docs/UCs/deck.md (BR-018.V3) and the rules table of
 * docs/build/feature/design-systems/plan/task-94-use-the-new-layouts-in-generation-and-editing.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { findCompatibleLayouts, listTemplates } from '@deckagent/design'
import { starterNodesForLayout } from '../../../packages/presentation/deck/lib/types/deck-editing.js'
import { buildDeckInstructions } from '../lib/types/modules/deck/brief/brief-prompts.js'

const v4 = { id: 'html-basic', version: 4 }
const added = ['agenda', 'cards', 'big-number', 'timeline', 'quote', 'table', 'closing']

test('v4 is the first template of the catalog', () => {
  assert.deepEqual(
    listTemplates('html').map(t => t.version),
    [4, 3, 2, 1],
  )
  assert.deepEqual(
    findCompatibleLayouts({ title: 'T', blocks: [{ kind: 'subtitle', text: 'S' }] }).candidates.map(l => l.id),
    ['cover', 'closing'],
  )
})

test('The instructions tell how to fill the new layouts', () => {
  assert.ok(
    buildDeckInstructions({}).includes(
      'With template version 4: agenda lists 2 to 6 parts; in cards and table the first bullet of each column is the card title or the column heading, and in table all columns have the same count of bullets; big-number has one metric; timeline has 3 to 5 metrics with the date or step as value; quote has the quote as lead and the speaker as source-note; closing is the last slide with one subtitle block.',
    ),
  )
})

for (const layoutId of added)
  test(`The starter of ${layoutId} fits its layout`, () => {
    const nodes = starterNodesForLayout(layoutId, 'New slide')
    const blocks = nodes.map(({ id: _id, ...block }) => block)
    const ids = findCompatibleLayouts({ title: 'New slide', blocks }, v4).candidates.map(l => l.id)
    assert.ok(ids.includes(layoutId))
  })
