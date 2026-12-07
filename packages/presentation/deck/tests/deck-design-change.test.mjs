/**
 * Tests: `DeckStore.changeDesignSystem` gives a generated deck another design system, or a newer version of its
 * design system. It keeps each slide document, names the replaced theme values and checks each slide again.
 *
 * Environment: pure Node.js (`node:test`) with a temp SQLite database and artifact directory. The render check is a fake.
 * Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/deck-design-change.test.mjs`
 * Expected values source: `docs/UCs/deck.md` (FR-093.c to FR-093.g) and the theme values of this file.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createDesignCatalog } from '@deckagent/design'
import { HtmlFormatAdapter } from '@deckagent/html-format'
import { DeckStore } from '../lib/index.js'
import { brief } from './fixtures/brief.mjs'

const neutral = {
  'color.background': '#FFFFFF',
  'color.surface': '#F1F5F9',
  'color.text': '#0F172A',
  'color.muted': '#475569',
  'color.accent': '#2563EB',
  'color.onAccent': '#FFFFFF',
  'color.border': '#CBD5E1',
  'font.heading': 'system-ui, sans-serif',
  'font.body': 'system-ui, sans-serif',
  'type.display': 48,
  'type.heading': 36,
  'type.body': 24,
  'type.caption': 16,
  'space.unit': 8,
  'type.lineHeight': 1.35,
}

const garden = (version, accent) => ({
  id: 'custom-garden',
  version,
  name: 'Garden Editorial',
  theme: { ...neutral, 'color.background': '#FBFAF5', 'color.accent': accent },
  rules: ['Use generous white space.'],
  brandAssets: [],
})

async function setupPublishedDeck(t, { warnings = [], finish = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'da-deck-design-'))
  let renderCalls = 0
  const renderModes = []
  const notices = []
  const catalog = { current: createDesignCatalog([garden(1, '#2F6F4F')]) }
  const store = new DeckStore(join(dir, 'decks.sqlite'), {
    formats: [new HtmlFormatAdapter()],
    activeRequest: () => true,
    artifactRoot: join(dir, 'artifacts'),
    designCatalog: () => catalog.current,
    onDeckChanged: (id, version) => notices.push({ id, version }),
    renderCheck: async (_html, _text, _signal, mode) => {
      renderCalls++
      renderModes.push(mode ?? 'strict')
      return {
        regions: [{ nodeId: '__title', bounds: { x: 64, y: 48, width: 1152, height: 72 } }],
        warnings: mode === 'user-edit' ? warnings : [],
      }
    },
  })
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })

  const draft = brief()
  draft.template = { id: 'html-basic', version: 3 }
  draft.sources.modelKnowledge = true
  draft.proposedSlideCount = 2
  draft.purpose = 'Explain'
  draft.answers = [{ topic: 'images', value: 'None' }]
  draft.themeOverrides = { 'color.accent': '#D9480F' }
  const b = store.saveBrief('chat-1', { expectedVersion: 0, draft })
  const p = store.proposeBoundOutline('chat-1', {
    requestId: 'review',
    responseIndex: 1,
    expectedOutline: null,
    expectedBrief: { briefId: b.briefId, version: 1 },
    draft: {
      overview: 'Plan',
      revisionSuggestions: [],
      slides: [
        {
          title: 'Intro',
          content: 'Opening summary',
          blocks: [{ kind: 'bullets', items: ['Opening summary'] }],
          sources: [],
        },
        {
          title: 'Details',
          content: 'Supporting points',
          blocks: [{ kind: 'bullets', items: ['Supporting points'] }],
          sources: [],
        },
      ],
    },
  })
  const receipt = store.confirmGeneration(
    'chat-1',
    { confirmationId: 'confirm', outlineId: p.outlineId, outlineVersion: 1, briefId: b.briefId, briefVersion: 1 },
    { provider: 'test', model: 'model' },
  )
  store.admitGeneration('chat-1', receipt.intentId, receipt.requestId)
  const grant = store.startGeneration('chat-1', receipt.intentId, receipt.requestId)
  const cap = store.generationCapability(grant, new AbortController().signal)

  const published = finish ? p.slides : p.slides.slice(0, 1)
  for (const [index, slide] of published.entries()) {
    const stage = cap.begin(slide.slideId, 'title-body')
    cap.provenance(stage.stageId, [
      { text: slide.title, kind: 'wording', origin: 'general-knowledge' },
      { text: slide.content, kind: 'wording', origin: 'general-knowledge' },
    ])
    cap.append(stage.stageId, { sequence: 0, text: stage.starter, final: true })
    await cap.publish({
      stageId: stage.stageId,
      slideId: slide.slideId,
      expectedRevision: 0,
      publicationId: `pub-${index + 1}`,
    })
  }
  if (finish) store.finishGeneration('chat-1', receipt.intentId, receipt.requestId, 'completed')

  return {
    store,
    slides: p.slides,
    notices,
    catalog,
    get renderCalls() {
      return renderCalls
    },
    renderModes,
  }
}

test('A deck changes to another design system, keeps content and slide styles, names the replaced theme values and checks each slide again', async t => {
  const ctx = await setupPublishedDeck(t)
  const [first, second] = ctx.slides.map(slide => slide.slideId)
  const styled = await ctx.store.editSlide('chat-1', first, {
    editId: 'style-1',
    expectedVersion: ctx.store.snapshot('chat-1').version,
    expectedRevision: 1,
    operations: [{ kind: 'update-node-style', nodeId: '__title', styleOverrides: { color: '#123456' } }],
  })
  const calls = ctx.renderCalls
  const input = {
    changeId: 'change-1',
    expectedVersion: styled.version,
    designSystem: { id: 'custom-garden', version: 1 },
  }
  const result = await ctx.store.changeDesignSystem('chat-1', input)
  assert.equal(result.deck.version, styled.version + 1)
  assert.deepEqual(result.deck.design?.designSystem, { id: 'custom-garden', version: 1 })
  assert.equal(result.deck.design?.theme['color.accent'], '#2F6F4F')
  assert.deepEqual(result.deck.generation?.design.designSystem, { id: 'deckagent-neutral', version: 1 })
  assert.deepEqual(result.replaced, [{ role: 'color.accent', from: '#D9480F', to: '#2F6F4F' }])
  assert.deepEqual(result.checked, { slides: 2, warnings: [] })
  assert.equal(ctx.renderCalls, calls + 2)
  const changed = ctx.store.content('chat-1', first, 3)
  assert.equal(changed.document?.title, 'Intro')
  assert.equal(changed.document?.titleStyleOverrides?.color, '#123456')
  assert.match(changed.html, /#2F6F4F/i)
  assert.doesNotMatch(changed.html, /#D9480F/i)
  assert.equal(ctx.store.content('chat-1', second, 2).document?.title, 'Details')
  assert.match(ctx.store.content('chat-1', first, 2).html, /#D9480F/i)
  const retry = await ctx.store.changeDesignSystem('chat-1', input)
  assert.equal(retry.deck.version, result.deck.version)
  assert.deepEqual(retry.replaced, result.replaced)
  assert.deepEqual(retry.checked, result.checked)
  assert.equal(ctx.renderCalls, calls + 2)
})

test('A design change is refused before the deck is generated, for a stale version, for the same version and outside the catalog', async t => {
  const gardenRef = { id: 'custom-garden', version: 1 }
  const open = await setupPublishedDeck(t, { finish: false })
  const openInput = {
    changeId: 'change-1',
    expectedVersion: open.store.snapshot('chat-1').version,
    designSystem: gardenRef,
  }
  await assert.rejects(
    () => open.store.changeDesignSystem('chat-1', openInput),
    e => e?.code === 'DESIGN_CHANGE_UNAVAILABLE',
  )
  const ctx = await setupPublishedDeck(t)
  const version = ctx.store.snapshot('chat-1').version
  const calls = ctx.renderCalls
  const change = (changeId, expectedVersion, designSystem) =>
    ctx.store.changeDesignSystem('chat-1', { changeId, expectedVersion, designSystem })
  const failsWith = (promise, code) =>
    assert.rejects(
      () => promise,
      e => e?.code === code,
    )
  await failsWith(change('change-2', version - 1, gardenRef), 'DECK_STALE')
  await failsWith(change('change-3', version, { id: 'deckagent-neutral', version: 1 }), 'DESIGN_SYSTEM_UNCHANGED')
  await failsWith(change('change-4', version, { id: 'custom-missing', version: 1 }), 'DESIGN_SYSTEM_NOT_FOUND')
  await failsWith(change('change 5', version, gardenRef), 'EDIT_INVALID')
  assert.equal(ctx.store.snapshot('chat-1').version, version)
  assert.deepEqual(ctx.store.snapshot('chat-1').design?.designSystem, { id: 'deckagent-neutral', version: 1 })
  assert.equal(ctx.renderCalls, calls)
})

test('A newer version of the same design system applies, a second change names no replaced value, and a new slide uses the deck design', async t => {
  const overflow = { code: 'ARTIFACT_OVERFLOW', path: 'document.__title', message: 'Title overflows container.' }
  const ctx = await setupPublishedDeck(t, { warnings: [overflow] })
  const [first, second] = ctx.slides.map(slide => slide.slideId)
  const once = await ctx.store.changeDesignSystem('chat-1', {
    changeId: 'change-1',
    expectedVersion: ctx.store.snapshot('chat-1').version,
    designSystem: { id: 'custom-garden', version: 1 },
  })
  assert.deepEqual(once.checked, {
    slides: 2,
    warnings: [
      { slideId: first, codes: ['ARTIFACT_OVERFLOW'] },
      { slideId: second, codes: ['ARTIFACT_OVERFLOW'] },
    ],
  })
  ctx.catalog.current = createDesignCatalog([garden(2, '#1F5F3F')])
  const twice = await ctx.store.changeDesignSystem('chat-1', {
    changeId: 'change-2',
    expectedVersion: once.deck.version,
    designSystem: { id: 'custom-garden', version: 2 },
  })
  assert.deepEqual(twice.deck.design?.designSystem, { id: 'custom-garden', version: 2 })
  assert.deepEqual(twice.replaced, [])
  const inserted = await ctx.store.editDeck('chat-1', {
    editId: 'insert-1',
    expectedVersion: twice.deck.version,
    operations: [{ kind: 'insert-slide', slideId: 's-new', title: 'Summary', layoutIntent: 'title-body', index: 2 }],
  })
  assert.equal(inserted.deck.slides.length, 3)
  assert.match(ctx.store.content('chat-1', 's-new', 1).html, /#1F5F3F/i)
})
