/**
 * Tests: the slide layout of a sample deck: cover and section styles, margin, title alignment and chrome corners.
 * Environment: the built design package in `lib/`. No fake. The slide facts are literals.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/slide-layout.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V10, FR-099.k) and the rules table of
 * docs/build/feature/design-systems/plan/task-74-find-the-slide-layout.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { slideLayoutFromSlides } from '@deckagent/design'

const text = (value, x, y, size, align, colour = '#111A1F', width = 0.3, height = 0.04) => ({
  text: value,
  x,
  y,
  width,
  height,
  size,
  align,
  colour,
})

const sections = { 4: 'Requirements', 8: 'Use Cases' }

const deck = (sectionColour = '#FFFFFF') =>
  Array.from({ length: 10 }, (_, index) => {
    const k = index + 1
    if (k === 1)
      return {
        background: '#1D262B',
        picture: false,
        texts: [text('Smart Hub', 0.045, 0.2, 53, 'left', '#FFFFFF', 0.46, 0.25)],
      }
    const last = Object.keys(sections)
      .map(Number)
      .filter(s => s <= k)
      .at(-1)
    const band = [
      text('Smart Hub', 0.655, 0.043, 15, 'right'),
      text(String(k), 0.895, 0.933, 13, 'right', '#33414A', 0.06),
    ]
    if (last) band.push(text(`${last === 4 ? 1 : 2}. ${sections[last]}`, 0.045, 0.933, 13, 'left', '#33414A', 0.45))
    if (sections[k])
      return {
        background: '#1D262B',
        picture: k === 4,
        texts: [...band, text(sections[k], 0.075, 0.34, 61, 'center', sectionColour, 0.85, 0.17)],
      }
    return {
      background: '#FFFFFF',
      picture: false,
      texts: [text(`Title ${k}`, 0.045, 0.067, 45, 'left', '#111A1F', 0.84, 0.12), ...band],
    }
  })

test('A deck gives the cover and section styles, the margin, the title alignment and the chrome', () => {
  assert.deepEqual(slideLayoutFromSlides('brand.pptx', deck()), {
    slideLayout: {
      margin: 58,
      titleAlign: 'left',
      cover: { background: '#1D262B', text: '#FFFFFF', align: 'left', frame: false },
      section: { background: '#1D262B', text: '#FFFFFF', align: 'center', frame: false },
      chrome: [
        { role: 'page-number', corner: 'bottom-right' },
        { role: 'deck-title', corner: 'top-right' },
        { role: 'section-title', corner: 'bottom-left' },
      ],
    },
    from: { file: 'brand.pptx', location: 'slides' },
    lowContrast: 0,
    pictures: 1,
    sharedCorners: 0,
  })
})

test('A section style with low contrast is not kept, and a short deck gives no slide layout', () => {
  const reading = slideLayoutFromSlides('brand.pptx', deck('#1F2A30'))
  assert.equal(Object.hasOwn(reading.slideLayout, 'section'), false)
  assert.equal(reading.lowContrast, 1)
  assert.equal(reading.pictures, 0)
  assert.equal(slideLayoutFromSlides('brand.pptx', deck().slice(0, 2)), null)
})

test('Two roles at one corner keep the first role', () => {
  const slides = deck().map((slide, index) =>
    index === 0 ? slide : { ...slide, texts: slide.texts.map(t => (t.text === 'Smart Hub' ? { ...t, y: 0.933 } : t)) },
  )
  const reading = slideLayoutFromSlides('brand.pptx', slides)
  assert.deepEqual(reading.slideLayout.chrome, [
    { role: 'page-number', corner: 'bottom-right' },
    { role: 'section-title', corner: 'bottom-left' },
  ])
  assert.equal(reading.sharedCorners, 1)
})
