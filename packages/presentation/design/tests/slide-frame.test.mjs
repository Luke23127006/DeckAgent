/**
 * Tests: the slide frame is the filled shapes that repeat on half of the slides of a sample PPTX, without text boxes
 * and without shapes that make the text hard to read.
 * Environment: the built package in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/slide-frame.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V9, FR-099.j) and the rules table of
 * docs/build/feature/design-systems/plan/task-65-find-the-slide-frame.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { slideFrameFromShapes } from '@deckagent/design'

const shape = (part, index, kind, x, y, width, height, fill, text = false) => ({
  part,
  index,
  kind,
  x,
  y,
  width,
  height,
  fill,
  text,
})

const band = shape('master', 1, 'rect', 0, 0, 1, 0.04, '#E6EFD6')
const circle = index => shape('slide', index, 'ellipse', index === 4 ? 0.834 : 0.83, -0.35, 0.33, 0.59, '#E8F6F8')
const dark = index => shape('slide', index, 'rect', 0.05, 0.05, 0.8, 0.07, '#0F6B57')
const label = index => shape('slide', index, 'rect', 0.65, 0.04, 0.3, 0.04, '#FFFFFF', true)
const once = shape('slide', 2, 'roundRect', 0.5, 0.5, 0.1, 0.1, '#F2C14E')

test('A dark shape behind the text and a repeated text box stay out of the frame', () => {
  const shapes = [band, ...[1, 2, 3, 4].flatMap(i => [dark(i), label(i)]), circle(1), circle(2), once, circle(4)]
  assert.deepEqual(slideFrameFromShapes([{ name: 'brand.pptx', slideCount: 4, shapes }], '#111A1F'), {
    frame: [
      { kind: 'rect', x: 0, y: 0, width: 1, height: 0.04, fill: '#E6EFD6' },
      { kind: 'ellipse', x: 0.83, y: -0.35, width: 0.33, height: 0.59, fill: '#E8F6F8' },
    ],
    from: { file: 'brand.pptx', location: 'slides' },
    textShapes: 1,
    lowContrast: 1,
    overLimit: 0,
  })
})

test('The frame comes from the first file that gives one', () => {
  const first = { name: 'a.pptx', slideCount: 4, shapes: [once, circle(1)] }
  const second = { name: 'b.pptx', slideCount: 2, shapes: [circle(1), circle(2)] }
  const reading = slideFrameFromShapes([first, second], '#111A1F')
  assert.deepEqual(reading.from, { file: 'b.pptx', location: 'slides' })
  assert.equal(reading.frame.length, 1)
})

test('A frame keeps 12 shapes and counts the others', () => {
  const shapes = Array.from({ length: 14 }, (_, n) =>
    [1, 2].map(i => shape('slide', i, 'rect', n / 20, 0.9, 0.04, 0.04, '#E8F6F8')),
  ).flat()
  const reading = slideFrameFromShapes([{ name: 'many.pptx', slideCount: 2, shapes }], '#111A1F')
  assert.equal(reading.frame.length, 12)
  assert.equal(reading.overLimit, 2)
})

test('No file, and a shape on one slide only, give no frame', () => {
  assert.equal(slideFrameFromShapes([], '#111A1F'), null)
  assert.equal(slideFrameFromShapes([{ name: 'one.pptx', slideCount: 1, shapes: [circle(1)] }], '#111A1F'), null)
})
