/**
 * Tests: the outline workflow context names the slide kinds of a design system, and the instructions ask for them.
 * Environment: the built Host module in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/outline-slide-kinds.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-099.l) and the rules table of
 * docs/build/feature/design-systems/plan/task-79-ask-for-cover-and-section-slides.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog } from '@deckagent/design'
import { brief } from '../../../packages/presentation/deck/tests/fixtures/brief.mjs'
import { buildDeckInstructions, buildDeckWorkflowContext } from '../lib/types/modules/deck/brief/brief-prompts.js'

const neutral = builtInDesignCatalog.designSystems[0]
const style = { background: '#1D262B', text: '#FFFFFF', align: 'center', frame: false }

const system = (id, slideLayout) => ({
  id,
  version: 1,
  name: id,
  theme: neutral.theme,
  rules: [],
  brandAssets: [],
  ...(slideLayout ? { slideLayout } : {}),
})

const catalog = createDesignCatalog([
  system('ds-both', { section: style, cover: style }),
  system('ds-section', { section: style }),
  system('ds-margin', { margin: 58 }),
])

const command = { action: 'collect', expectedBriefVersion: 0, expectedOutline: null }

const review = {
  staged: undefined,
  outline: undefined,
  previousReviews: undefined,
  resumeImages: false,
  imageReview: undefined,
}

test('Each design system entry names the slide kinds that it styles', () => {
  const context = buildDeckWorkflowContext(command, brief(), undefined, review, null, catalog)
  const builtIns = context.catalog.designSystems.slice(0, builtInDesignCatalog.designSystems.length)
  assert.deepEqual(
    builtIns.map(entry => entry.id),
    builtInDesignCatalog.designSystems.map(item => item.id),
  )
  assert.deepEqual(context.catalog.designSystems.slice(builtIns.length - 1), [
    {
      id: 'business-green',
      version: 1,
      name: 'Business Green',
      deckKind: 'business',
      slideKinds: ['cover', 'section'],
    },
    { id: 'ds-both', version: 1, name: 'ds-both', slideKinds: ['cover', 'section'] },
    { id: 'ds-section', version: 1, name: 'ds-section', slideKinds: ['section'] },
    { id: 'ds-margin', version: 1, name: 'ds-margin' },
  ])
})

test('The instructions ask for cover and section slides', () => {
  assert.ok(
    buildDeckInstructions({}).includes(
      'When the designSystem of the Brief has slideKinds in catalog.designSystems, plan the outline with them: with cover, slide 1 is a cover slide with one subtitle block; with section, a deck of 6 or more slides opens each main part with a section slide with one lead block.',
    ),
  )
})
