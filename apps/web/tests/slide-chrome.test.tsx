// Checks the chrome of a shown slide: the texts of the page number, the deck title and the section title, and
// their drawing over an HTML slide and over an image preview.
// Environment: Vitest with jsdom. No Host.
// Run: corepack pnpm@11.28.5 test:web slide-chrome
// Expected values source: docs/UCs/design-systems.md (FR-099.l) and the rules table of
// docs/build/feature/design-systems/plan/task-81-show-the-chrome-on-slides.md.
import '@testing-library/jest-dom/vitest'
import type { DeckSnapshot, SlidePreviewPayload } from '@deckagent/host-contracts'
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { type ChromeText, SlideFrame, slideChromeTexts } from '../src/components/slide-frame.tsx'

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

const design: DesignSnapshot = {
  format: 'html',
  designSystem: { id: 'ds-layout', version: 1 },
  template: { id: 'html-basic', version: 3 },
  theme,
  rules: [],
  brandAssets: [],
  viewport: { width: 1280, height: 720 },
  fingerprint: 'f'.repeat(64),
  slideLayout: {
    margin: 58,
    section: { background: '#1D262B', text: '#FFFFFF', align: 'center', frame: false },
    chrome: [
      { role: 'page-number', corner: 'bottom-right' },
      { role: 'deck-title', corner: 'top-right' },
      { role: 'section-title', corner: 'bottom-left' },
    ],
  },
}

const slide = (slideId: string, title: string, order: number, layout: string): DeckSlide => ({
  slideId,
  title,
  order,
  revision: 1,
  status: 'published',
  layout,
})

const slides = [
  slide('s1', 'Brand deck', 0, 'cover'),
  slide('s2', 'Agenda', 1, 'title-body'),
  slide('s3', 'Requirements', 2, 'section'),
  slide('s4', 'Actors', 3, 'title-body'),
]

it('gives no text on a cover, the page number after a move, and the last section title', () => {
  expect(slideChromeTexts(design, slides, 0, 'Smart Hub')).toEqual([])
  expect(slideChromeTexts(design, slides, 1, 'Smart Hub')).toEqual([
    { corner: 'bottom-right', text: '2' },
    { corner: 'top-right', text: 'Brand deck' },
  ])
  const moved = [slides[0], slides[2], slides[3], slides[1]]
  expect(slideChromeTexts(design, moved, 3, 'Smart Hub')).toEqual([
    { corner: 'bottom-right', text: '4' },
    { corner: 'top-right', text: 'Brand deck' },
    { corner: 'bottom-left', text: 'Requirements' },
  ])
  expect(slideChromeTexts(undefined, slides, 1, 'Smart Hub')).toEqual([])
})

it('names the deck with the title of the cover slide, else with the chat title', () => {
  const noCover = slides.slice(1)
  expect(slideChromeTexts(design, noCover, 0, 'Smart Hub')).toEqual([
    { corner: 'bottom-right', text: '1' },
    { corner: 'top-right', text: 'Smart Hub' },
  ])
})

it('draws the texts over an HTML slide with CSS', () => {
  const texts: readonly ChromeText[] = [{ corner: 'top-right', text: 'Say "hi"' }]
  const { container } = render(<SlideFrame html="<p>Slide</p>" chrome={{ texts, design, layout: 'title-body' }} />)
  const srcdoc = container.querySelector('iframe')?.getAttribute('srcdoc') ?? ''
  expect(srcdoc).toContain('html::before{content:"Say \\"hi\\""')
  expect(srcdoc).toContain('right:var(--slide-margin, calc(var(--space-unit)*4))')
  // The text is in the middle of the top margin. A stored slide without that margin has one margin on each side.
  expect(srcdoc).toContain(
    'top:calc((var(--slide-margin-top, var(--slide-margin, calc(var(--space-unit)*4))) - var(--type-caption)*1.35)/2)',
  )
  expect(srcdoc.indexOf('html::before')).toBeLessThan(srcdoc.indexOf('<p>Slide</p>'))
})

it('draws the texts over an image preview with the colour of the section style', () => {
  const preview: SlidePreviewPayload = {
    kind: 'image',
    mediaType: 'image/svg+xml',
    dataUrl: 'data:image/svg+xml;base64,AAAA',
  }
  const texts: readonly ChromeText[] = [{ corner: 'bottom-left', text: 'Phần 1 & 2' }]
  const { container } = render(<SlideFrame preview={preview} chrome={{ texts, design, layout: 'section' }} />)
  const src = container.querySelector('img')?.getAttribute('src') ?? ''
  expect(src.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true)
  const svg = decodeURIComponent(src.slice('data:image/svg+xml;charset=utf-8,'.length))
  expect(svg).toContain('<image href="data:image/svg+xml;base64,AAAA" width="1280" height="720"/>')
  expect(svg).toContain('x="58"')
  expect(svg).toContain('y="691"')
  expect(svg).toContain('fill="#FFFFFF"')
  expect(svg).toContain('Phần 1 &amp; 2')
})
