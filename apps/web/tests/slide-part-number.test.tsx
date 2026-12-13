// Checks the part number of a section slide: its value follows the current order of the slides, and the slide frame
// draws it on an HTML slide.
// Runs in Vitest and jsdom. No fake.
// Run: corepack pnpm@11.28.5 test:web
// Expected values source: docs/UCs/design-systems.md (FR-099.m) and the rules table of
// docs/build/feature/design-systems/plan/task-102-show-the-part-number.md.
import '@testing-library/jest-dom/vitest'
import type { DeckSnapshot } from '@deckagent/host-contracts'
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { SlideFrame, slidePartNumber } from '../src/components/slide-frame.tsx'

type DeckSlide = DeckSnapshot['slides'][number]
type DesignSnapshot = NonNullable<DeckSnapshot['design']>

afterEach(cleanup)

const theme = {
  'color.background': '#FFFFFF',
  'color.surface': '#F1F5F9',
  'color.text': '#0F172A',
  'color.muted': '#475569',
  'color.accent': '#2563EB',
  'color.accent2': '#0D9488',
  'color.accent3': '#D97706',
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

const section = { background: '#161616', text: '#FAFAF7', align: 'left', frame: false, numbered: true } as const

const design: DesignSnapshot = {
  format: 'html',
  designSystem: { id: 'deckagent-neutral', version: 1 },
  template: { id: 'html-basic', version: 4 },
  theme,
  rules: [],
  brandAssets: [],
  viewport: { width: 1280, height: 720 },
  fingerprint: 'f'.repeat(64),
  slideLayout: { section },
}

const slide = (slideId: string, order: number, layout: string): DeckSlide => ({
  slideId,
  title: slideId,
  order,
  revision: 1,
  status: 'published',
  layout,
})

const slides = [
  slide('cover', 0, 'cover'),
  slide('p1', 1, 'section'),
  slide('a', 2, 'title-body'),
  slide('p2', 3, 'section'),
]

it('numbers each section slide in the current order', () => {
  expect(slidePartNumber(design, slides, 1)).toBe('01')
  expect(slidePartNumber(design, slides, 3)).toBe('02')
  expect(slidePartNumber(design, slides, 2)).toBeUndefined()
  const moved = [slides[0], slides[3], slides[2], slides[1]]
  expect(slidePartNumber(design, moved, 1)).toBe('01')
  expect(slidePartNumber(design, moved, 3)).toBe('02')
})

it('does not number a section slide when the style is not numbered', () => {
  const plain = { ...design, slideLayout: { section: { ...section, numbered: false } } }
  expect(slidePartNumber(plain, slides, 1)).toBeUndefined()
  expect(slidePartNumber(undefined, slides, 1)).toBeUndefined()
})

it('draws the part number on an HTML slide', () => {
  const { container } = render(
    <SlideFrame html="<h1>Market</h1>" title="Market" chrome={{ texts: [], design, layout: 'section', part: '02' }} />,
  )
  const frame = container.querySelector('iframe')
  expect(frame?.getAttribute('srcdoc')).toContain('h1::before{content:"02";position:absolute;')
})
