# Task 102: Show the part number

Read this file to learn the steps of Task 102, which shows the number of the part on each numbered section slide.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/web/src/components/slide-frame.tsx` (the interface `SlideChrome`, the functions `slideChromeTexts`, `chromeCss`, `chromeImage`, `SlideFrame`)
- `apps/web/src/components/published-deck.tsx` (the function `chromeOf`)
- `apps/web/tests/slide-chrome.test.tsx`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/web/src/components/slide-frame.tsx`, `apps/web/src/components/published-deck.tsx`
- Test: `apps/web/tests/slide-part-number.test.tsx`

**Interfaces:**
- Uses: `slideLayout.section.numbered?: boolean` of the deck design snapshot.
- Produces: `export function slidePartNumber(design: DesignSnapshot | undefined, slides: readonly DeckSlide[], index: number): string | undefined` in `slide-frame.tsx`. `SlideChrome.part?: string`.

**STOP when:** Task protocol only

**Forbidden:** Change the place or the look of the page number, the deck title, the section title or the logo.

## Rules

| Item | Rule |
| --- | --- |
| Value | When the slide at `index` has the layout `section` and `design.slideLayout.section.numbered` is `true`, the value is the count of `section` slides from index 0 to `index`, with two digits (`01`, `02`, … `10`). Else `undefined` |
| `chromeOf` | It adds `part: slidePartNumber(snapshot.design, slides, index)` when the value is not `undefined` |
| Chrome on | `SlideFrame` uses the chrome when it has texts or a part |
| HTML slide | The logo uses `body::after` and the chrome texts use `html::before`, `html::after`, `body::before`. `chromeCss` adds `h1::before{content:"<part>";position:absolute;top:var(--slide-margin, calc(var(--space-unit)*4));left:var(--slide-margin, calc(var(--space-unit)*4));font-family:var(--font-heading);font-size:var(--type-display);font-weight:700;line-height:1;color:var(--color-text);pointer-events:none}` |
| PPTX preview | `chromeImage` adds `<text x="<margin>" y="<margin>" text-anchor="start" dominant-baseline="hanging" font-family="<font.heading>" font-size="<type.display>" font-weight="700" fill="<section text>"><part></text>` |

- [ ] **Step 1: Write the failing test**

```tsx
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
  designSystem: { id: 'pitch-minimal', version: 1 },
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
const slides = [slide('cover', 0, 'cover'), slide('p1', 1, 'section'), slide('a', 2, 'title-body'), slide('p2', 3, 'section')]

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
```

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000 apps/web/tests/slide-part-number.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement the rules table of this task**

- [ ] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000 && corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:ui-visual`
Expected: PASS. The fail counts are the counts of the report of Task 85. Each other command exits with code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
