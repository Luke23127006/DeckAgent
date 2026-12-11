/**
 * Tests: the outline workflow context names the preferred layouts of a design system, and the instructions ask for them.
 * Environment: the built Host module in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/outline-preferred-layouts.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-099.n) and the rules table of
 * docs/build/feature/design-systems/plan/task-100-use-the-preferred-layouts-in-the-outline.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog } from '@deckagent/design'
import { brief } from '../../../packages/presentation/deck/tests/fixtures/brief.mjs'
import { buildDeckInstructions, buildDeckWorkflowContext } from '../lib/types/modules/deck/brief/brief-prompts.js'

const neutral = builtInDesignCatalog.designSystems[0]
const command = { action: 'collect', expectedBriefVersion: 0, expectedOutline: null }

const review = {
  staged: undefined,
  outline: undefined,
  previousReviews: undefined,
  resumeImages: false,
  imageReview: undefined,
}

const catalog = createDesignCatalog([
  {
    id: 'ds-p',
    version: 1,
    name: 'P',
    theme: neutral.theme,
    rules: [],
    brandAssets: [],
    deckKind: 'pitch',
    preferredLayouts: ['big-number', 'timeline'],
  },
])

test('A design system entry names its preferred layouts', () => {
  const context = buildDeckWorkflowContext(command, brief(), undefined, review, null, catalog)
  assert.deepEqual(
    context.catalog.designSystems.find(entry => entry.id === 'ds-p'),
    {
      id: 'ds-p',
      version: 1,
      name: 'P',
      deckKind: 'pitch',
      preferredLayouts: ['big-number', 'timeline'],
    },
  )
})

test('The instructions ask for the preferred layouts', () => {
  assert.ok(
    buildDeckInstructions({}).includes(
      'When the designSystem of the Brief has preferredLayouts in catalog.designSystems, use a preferred layout for each slide whose content fits that layout.',
    ),
  )
})
