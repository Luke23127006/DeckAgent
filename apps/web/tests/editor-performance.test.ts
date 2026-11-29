/**
 * Tests: Browser editor performance budgets (`applyLocalEdit` + `undoEdit` + `redoEdit` p95 <= 16 ms
 * and `hitTestRegion` over 50 regions p95 <= 2 ms).
 *
 * Environment: Vitest (pure TypeScript, no DOM or network).
 * Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/editor-performance.test.ts`
 * Expected values source: `docs/build/direct-edit/performance-budget.md`.
 */
import type { EditableRegion, SlideContent } from '@deckagent/host-contracts'
import { describe, expect, it } from 'vitest'
import { applyLocalEdit, createEditorState, hitTestRegion, redoEdit, undoEdit } from '../src/editor/index.ts'

function p95(samples: readonly number[]): number {
  const sorted = samples.toSorted((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)
  return sorted[index] ?? 0
}

const baseSlide: SlideContent = {
  sessionId: 'chat-perf',
  slideId: 's1',
  revision: 1,
  html: '<h1>Perf</h1>',
  document: {
    schemaVersion: 1,
    slideId: 's1',
    title: 'Performance Title',
    layoutIntent: 'title-body',
    nodes: [
      {
        id: 'b1',
        kind: 'bullets',
        items: ['Point 1', 'Point 2', 'Point 3', 'Point 4'],
      },
    ],
    provenance: [],
  },
  regions: [],
}

describe('editor performance budgets', () => {
  it('applies 100 sequential local edit, undo, and redo cycles within 16 ms p95', () => {
    let state = createEditorState(1, baseSlide)
    const durations: number[] = []

    for (let i = 0; i < 100; i++) {
      const start = performance.now()
      state = applyLocalEdit(state, { kind: 'update-title', title: `Title ${i}` })
      state = undoEdit(state)
      state = redoEdit(state)
      durations.push(performance.now() - start)
    }

    expect(state.draft?.title).toBe('Title 99')
    expect(p95(durations)).toBeLessThanOrEqual(16)
  })

  it('runs 1,000 hit-test queries over 50 normalized regions within 2 ms p95', () => {
    const regions: EditableRegion[] = Array.from({ length: 50 }, (_, index) => {
      const col = index % 5
      const row = Math.floor(index / 5)
      return {
        nodeId: `n${index}`,
        bounds: {
          x: 40 + col * 240,
          y: 40 + row * 64,
          width: 220,
          height: 52,
        },
      }
    })

    const durations: number[] = []
    let hits = 0
    for (let i = 0; i < 1000; i++) {
      const x = 50 + ((i * 37) % 1180)
      const y = 50 + ((i * 29) % 620)
      const start = performance.now()
      const hit = hitTestRegion(regions, x, y)
      durations.push(performance.now() - start)
      if (hit) hits++
    }

    expect(hits).toBeGreaterThan(0)
    expect(p95(durations)).toBeLessThanOrEqual(2)
  })
})
