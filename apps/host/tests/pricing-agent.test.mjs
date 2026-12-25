/**
 * Checks that a pricing draft follows the saved layout and contains only the requested values.
 * Runs a real RunController and SQLite with a provider stub and a local AgentRuntime.
 * Fault check: omitting the tool call must fail the content assertion.
 * Run after build with node --test apps/host/tests/pricing-agent.test.mjs.
 * Expected results follow the owner's pricing example and FR-148, FR-149.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ChatDatabase, SqliteRunStore } from '../lib/types/db/index.js'
import { RunController } from '../lib/types/runs/index.js'
import { PricingDrafts } from '../lib/types/modules/design-systems/pricing-drafts.js'

test('the agent receives the active layout, repairs an invalid draft and cannot supply a layout override', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'pricing-runtime-'))
  const db = new ChatDatabase(join(dir, 'runs.sqlite'))
  const selection = { provider: 'fixture', model: 'sample' }
  const expected = {
    title: 'Launch',
    featured: 0,
    plans: [
      { label: 'Test', value: 0, unit: 'USD' },
      { label: 'Pro', value: 20, unit: 'USD' },
      { label: 'Org', value: 30, unit: 'USD' },
    ],
  }
  const seen = []
  const controller = new RunController({
    store: new SqliteRunStore(db),
    providers: {
      resolve: async () => ({ ...selection, protocol: 'chat-completions', baseUrl: 'http://127.0.0.1:9/v1' }),
    },
    runtime: {
      name: 'fixture',
      availability: async () => ({ available: true }),
      run: async input => {
        seen.push(
          input.instructions.join(' '),
          input.tools.schemas.map(tool => tool.name),
        )
        for (const payload of [{ ...expected, layout: 'cards' }, expected]) {
          const result = await input.tools.call('draft_pricing_slide', { json: JSON.stringify(payload) })
          seen.push(result.isError)
        }
        return { status: 'completed', usage: { modelCalls: 1 } }
      },
    },
  })
  t.after(async () => {
    await controller.close()
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  const agent = new PricingDrafts(controller, () => true)
  const draft = await agent.create({ selection, prompt: 'Draft launch prices' }, 'table', new AbortController().signal)
  assert.deepEqual(draft, expected)
  assert.match(seen[0], /table/)
  assert.deepEqual(seen.slice(1), [['draft_pricing_slide'], true, false])
})
