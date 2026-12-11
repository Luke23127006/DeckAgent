/**
 * Tests: the template HTML Basic v4 has 7 more layouts, and each new layout takes only the content that fits it.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/template-v4.test.mjs
 * Expected values source: docs/UCs/deck.md (BR-018.V3) and the table `Layouts of v4` of
 * docs/build/feature/design-systems/plan/task-90-add-template-v4-to-the-design-package.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { findCompatibleLayouts } from '@deckagent/design'

const v3 = { id: 'html-basic', version: 3 }
const v4 = { id: 'html-basic', version: 4 }
const ids = (plan, ref = v4) => findCompatibleLayouts(plan, ref).candidates.map(layout => layout.id)
const fits = (plan, id) => ids(plan).includes(id)
const column = (...bullets) => ({ bullets })
const metric = (value, label) => ({ value, label })

test('v4 keeps the layouts of v3 first, and v4 is the default', () => {
  const plan = { title: 'Plan', blocks: [{ kind: 'bullets', items: ['Scope', 'Budget'] }] }
  assert.deepEqual(ids(plan), ['title-body', 'agenda'])
  assert.deepEqual(ids(plan, v3), ['title-body'])
  assert.deepEqual(ids(plan, undefined), ['title-body', 'agenda'])
})

test('agenda, cards and table check counts and lengths', () => {
  assert.equal(
    fits({ title: 'T', blocks: [{ kind: 'bullets', items: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] }] }, 'agenda'),
    false,
  )
  const cards = {
    kind: 'columns',
    columns: [column('Fast', 'Ships in days'), column('Safe', 'Local data'), column('Open', 'Plain files')],
  }
  assert.equal(fits({ title: 'T', blocks: [cards] }, 'cards'), true)
  const table = { kind: 'columns', columns: [column('Plan', 'Free', 'Pro'), column('Price', '0', '9 USD')] }
  assert.equal(fits({ title: 'T', blocks: [table] }, 'table'), true)
  const uneven = { kind: 'columns', columns: [column('Plan', 'Free', 'Pro'), column('Price', '0', '9 USD', '19 USD')] }
  assert.equal(fits({ title: 'T', blocks: [uneven] }, 'table'), false)
  const long = { kind: 'columns', columns: [column('Plan', 'Free', 'Pro'), column('Price', '0', 'x'.repeat(41))] }
  assert.equal(fits({ title: 'T', blocks: [long] }, 'table'), false)
})

test('big-number takes one metric and timeline takes 3 to 5', () => {
  const one = { kind: 'metrics', items: [metric('42%', 'More users')] }
  assert.equal(fits({ title: 'T', blocks: [one, { kind: 'source-note', text: 'Survey 2026' }] }, 'big-number'), true)
  assert.equal(fits({ title: 'T', blocks: [one] }, 'timeline'), false)
  const three = { kind: 'metrics', items: [metric('2024', 'Idea'), metric('2025', 'Pilot'), metric('2026', 'Launch')] }
  assert.equal(fits({ title: 'T', blocks: [three] }, 'timeline'), true)
  assert.equal(fits({ title: 'T', blocks: [three] }, 'big-number'), false)
})

test('quote and closing take their text kinds', () => {
  const quote = [
    { kind: 'lead', text: 'Make it simple.' },
    { kind: 'source-note', text: 'A teacher' },
  ]
  assert.equal(fits({ title: 'T', blocks: quote }, 'quote'), true)
  assert.equal(fits({ title: 'T', blocks: [{ kind: 'lead', text: 'x'.repeat(221) }] }, 'quote'), false)
  assert.equal(fits({ title: 'Thank you', blocks: [{ kind: 'subtitle', text: 'Questions?' }] }, 'closing'), true)
  assert.equal(fits({ title: 'Thank you', blocks: [] }, 'closing'), true)
})
