# Task 81: Show the chrome on slides

Read this file to learn the steps of Task 81, which shows the page number, the deck title and the section title on slides.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/web/src/components/slide-frame.tsx`
- `apps/web/src/components/published-deck.tsx` (the function `PublishedDeck`, the thumbnail button with `SlideFrame`, the stage `SlideFrame`)
- `apps/web/src/hooks/use-chats.ts` (the function `useChats`)
- `apps/web/tests/non-html-preview.test.tsx`
- `docs/build/refactor/web-react/web-rules.md`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/web/src/components/slide-frame.tsx`, `apps/web/src/components/published-deck.tsx`
- Test: `apps/web/tests/slide-chrome.test.tsx`

**Interfaces:**
- Uses: `DesignSnapshot.slideLayout` (with `chrome`, `cover`, `section`, `margin`), `DeckSlide.layout?: string` and the type `LogoCorner` of `@deckagent/host-contracts`.
- Produces in `slide-frame.tsx`: `ChromeText = { corner: LogoCorner; text: string }`. `slideChromeTexts(design: DesignSnapshot | undefined, slides: readonly DeckSlide[], index: number, deckTitle: string): readonly ChromeText[]`. The prop `chrome?: { readonly texts: readonly ChromeText[]; readonly design: DesignSnapshot; readonly layout: string | undefined }` of `SlideFrame`.

**STOP when:** Task protocol only

**Forbidden:** Add CSS to `apps/web/src/styles/`. Change the slide files that the Host stores.

## Rules

| Item | Rule |
| --- | --- |
| Texts | One text for each item of `design.slideLayout.chrome`, in its order. `page-number`: `String(index + 1)`. `deck-title`: `deckTitle`. `section-title`: the title of the last slide at or before `index` with `layout: 'section'`. When there is no such slide, there is no text. A slide with `layout: 'cover'` has no texts |
| HTML slide | `SlideFrame` adds `<style>` with one rule for each text after the font CSS in `srcdoc`. The selectors are `html::before`, `html::after` and `body::before`, in the order of the texts. Each rule: `content:"<text>"` (with `\` and `"` escaped by `\`), `position:absolute`, the vertical side `top` or `bottom` at `calc((var(--slide-margin, calc(var(--space-unit)*4)) - var(--type-caption)*1.35)/2)`, the side `left` or `right` at `var(--slide-margin, calc(var(--space-unit)*4))`, `font-family:var(--font-body)`, `font-size:var(--type-caption)`, `line-height:1.35`, `color:var(--color-muted)`, `white-space:nowrap`, `pointer-events:none` |
| Image preview | `SlideFrame` shows `data:image/svg+xml;charset=utf-8,` and the URI-encoded SVG `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"><image href="<the preview data URL>" width="1280" height="720"/>` and one `<text>` for each text, then `</svg>`. A text has `x` = margin or `1280 - margin`, `text-anchor` `start` or `end`, `y` = `margin / 2` or `720 - margin / 2`, `dominant-baseline="middle"`, `font-family`, `font-size` = `type.caption`, and `fill`. Margin = `slideLayout.margin`, else `space.unit × 4`. `fill` = the `text` of the style of the slide layout when the slide is `cover` or `section` and the style exists, else `color.muted`. The text is XML-escaped |
| No texts | `SlideFrame` does not change `srcdoc` or the image |
| Callers | `PublishedDeck` gives `chrome` to the stage `SlideFrame` and to each thumbnail `SlideFrame` when `snapshot.design` exists. `deckTitle` is the `title` of the chat in `useChats().data` with the `sessionId` of the deck, else `text.untitledDeck` |

- [ ] **Step 1: Write the failing test**

```tsx
// Checks the chrome of a shown slide: the texts of the page number, the deck title and the section title, and
// their drawing over an HTML slide and over an image preview.
// Environment: Vitest with jsdom. No Host.
// Run: corepack pnpm@11.28.5 test:web slide-chrome
// Expected values source: docs/UCs/design-systems.md (FR-099.l) and the rules table of
// docs/build/feature/design-systems/plan/task-81-show-the-chrome-on-slides.md.
import '@testing-library/jest-dom/vitest'
import type { DeckSlide, DesignSnapshot, SlidePreviewPayload } from '@deckagent/host-contracts'
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { type ChromeText, SlideFrame, slideChromeTexts } from '../src/components/slide-frame.tsx'

afterEach(cleanup)

const theme = {
  'color.background': '#FFFFFF', 'color.surface': '#F1F5F9', 'color.text': '#0F172A', 'color.muted': '#475569',
  'color.accent': '#2563EB', 'color.onAccent': '#FFFFFF', 'color.border': '#CBD5E1',
  'font.heading': 'system-ui, sans-serif', 'font.body': 'system-ui, sans-serif',
  'type.display': 48, 'type.heading': 36, 'type.body': 24, 'type.caption': 16, 'space.unit': 8, 'type.lineHeight': 1.35,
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
  slideId, title, order, revision: 1, status: 'published', layout,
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
    { corner: 'top-right', text: 'Smart Hub' },
  ])
  const moved = [slides[0], slides[2], slides[3], slides[1]]
  expect(slideChromeTexts(design, moved, 3, 'Smart Hub')).toEqual([
    { corner: 'bottom-right', text: '4' },
    { corner: 'top-right', text: 'Smart Hub' },
    { corner: 'bottom-left', text: 'Requirements' },
  ])
  expect(slideChromeTexts(undefined, slides, 1, 'Smart Hub')).toEqual([])
})

it('draws the texts over an HTML slide with CSS', () => {
  const texts: readonly ChromeText[] = [{ corner: 'top-right', text: 'Say "hi"' }]
  const { container } = render(
    <SlideFrame html="<p>Slide</p>" chrome={{ texts, design, layout: 'title-body' }} />,
  )
  const srcdoc = container.querySelector('iframe')?.getAttribute('srcdoc') ?? ''
  expect(srcdoc).toContain('html::before{content:"Say \\"hi\\""')
  expect(srcdoc).toContain('right:var(--slide-margin, calc(var(--space-unit)*4))')
  expect(srcdoc.indexOf('html::before')).toBeLessThan(srcdoc.indexOf('<p>Slide</p>'))
})

it('draws the texts over an image preview with the colour of the section style', () => {
  const preview: SlidePreviewPayload = { kind: 'image', mediaType: 'image/svg+xml', dataUrl: 'data:image/svg+xml;base64,AAAA' }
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
```

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 test:web slide-chrome`
Expected: FAIL.

- [ ] **Step 3: Implement the rules table of this task**

- [ ] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000 && corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. Each command exits with code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
