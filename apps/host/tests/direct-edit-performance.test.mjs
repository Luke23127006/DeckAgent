/**
 * Tests: Host direct edit performance budgets (metadata-only `update-notes` commit p95 <= 50 ms
 * and warm CDP `update-title` visual commit p95 <= 600 ms).
 *
 * Environment: real local SQLite `DeckStore` + real warm headless Chromium CDP `ArtifactRenderer`.
 * Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/direct-edit-performance.test.mjs`
 * Expected values source: `docs/build/direct-edit/performance-budget.md`.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import test from 'node:test'
import { DeckStore } from '@deckagent/deck'
import { HtmlFormatAdapter } from '@deckagent/html-format'
import { brief } from '../../../packages/presentation/deck/tests/fixtures/brief.mjs'
import { artifactRenderer } from '../lib/types/modules/deck/rendering/index.js'

function p95(samples) {
  const sorted = samples.toSorted((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)
  return sorted[index] ?? 0
}

test('meets metadata-only (<= 50 ms) and warm CDP visual commit (<= 600 ms) p95 budgets', {
  timeout: 60000,
}, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'da-edit-perf-'))
  const renderer = artifactRenderer(join(dir, 'renderer'), { idleMs: 30000 })
  const store = new DeckStore(join(dir, 'decks.sqlite'), {
    formats: [new HtmlFormatAdapter()],
    activeRequest: () => true,
    artifactRoot: join(dir, 'artifacts'),
    renderCheck: (html, requiredText, signal, mode) => renderer.render(html, requiredText, signal, mode),
  })

  try {
    const draft = brief()
    draft.template = { id: 'html-basic', version: 3 }
    draft.sources.material = false
    draft.sources.modelKnowledge = true
    draft.proposedSlideCount = 1
    draft.purpose = 'Benchmark'
    draft.answers = [{ topic: 'images', value: 'None' }]

    const b = store.saveBrief('chat-perf', { expectedVersion: 0, draft })
    const p = store.proposeBoundOutline('chat-perf', {
      requestId: 'review',
      responseIndex: 1,
      expectedOutline: null,
      expectedBrief: { briefId: b.briefId, version: 1 },
      draft: {
        overview: 'Benchmark Plan',
        revisionSuggestions: [],
        slides: [
          {
            title: 'Initial Title',
            content: 'Benchmark content line',
            blocks: [{ kind: 'bullets', items: ['Benchmark content line'] }],
            sources: [],
          },
        ],
      },
    })

    const receipt = store.confirmGeneration(
      'chat-perf',
      {
        confirmationId: 'confirm-perf',
        outlineId: p.outlineId,
        outlineVersion: 1,
        briefId: b.briefId,
        briefVersion: 1,
      },
      { provider: 'fixture', model: 'model' },
    )
    store.admitGeneration('chat-perf', receipt.intentId, receipt.requestId)
    const grant = store.startGeneration('chat-perf', receipt.intentId, receipt.requestId)
    const cap = store.generationCapability(grant, AbortSignal.timeout(30000))
    const slideId = p.slides[0].slideId
    const stage = cap.begin(slideId, 'title-body')
    cap.provenance(stage.stageId, [
      { text: 'Initial Title', kind: 'wording', origin: 'general-knowledge' },
      { text: 'Benchmark content line', kind: 'wording', origin: 'general-knowledge' },
    ])
    cap.append(stage.stageId, { sequence: 0, text: stage.starter, final: true })
    await cap.publish({ stageId: stage.stageId, slideId, expectedRevision: 0, publicationId: 'warmup-pub' })
    store.finishGeneration('chat-perf', receipt.intentId, receipt.requestId, 'completed')

    let version = store.snapshot('chat-perf').version
    let revision = 1

    // 1. Metadata-only (update-notes): 5 commits, p95 <= 50 ms.
    const notesTimes = []
    for (let i = 0; i < 5; i++) {
      const start = performance.now()
      const res = await store.editSlide('chat-perf', slideId, {
        editId: `perf-notes-${i}`,
        expectedVersion: version,
        expectedRevision: revision,
        operations: [{ kind: 'update-notes', notes: `Speaker note iteration ${i}` }],
      })
      notesTimes.push(performance.now() - start)
      version = res.version
      revision = res.slide.revision
    }
    const notesP95 = p95(notesTimes)
    assert.ok(notesP95 <= 50, `Expected notes-only p95 <= 50 ms, got ${notesP95.toFixed(2)} ms`)

    // 2. Warm CDP visual commit (update-title): 5 commits, p95 <= 600 ms.
    const visualTimes = []
    for (let i = 0; i < 5; i++) {
      const start = performance.now()
      const res = await store.editSlide('chat-perf', slideId, {
        editId: `perf-visual-${i}`,
        expectedVersion: version,
        expectedRevision: revision,
        operations: [{ kind: 'update-title', title: `Updated Title ${i}` }],
      })
      visualTimes.push(performance.now() - start)
      version = res.version
      revision = res.slide.revision
    }
    const visualP95 = p95(visualTimes)
    assert.ok(visualP95 <= 600, `Expected warm CDP visual commit p95 <= 600 ms, got ${visualP95.toFixed(2)} ms`)
  } finally {
    store.close()
    await renderer.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
