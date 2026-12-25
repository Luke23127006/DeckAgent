/**
 * Tests: the Host reads the filled shapes and a style summary of a sample PPTX, and the brand file store gives them.
 * Environment: the built Host module in `lib/`, the sample PPTX of `fixtures/sample-pptx.mjs` and a fake parser.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/pptx-styles.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-099.i, FR-099.j) and the rules table of
 * docs/build/feature/design-systems/plan/task-66-read-the-shapes-and-the-style-of-a-sample-pptx.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { BrandFileStore, readPptxStyle } from '../lib/types/modules/design-systems/index.js'
import { samplePptx } from './fixtures/sample-pptx.mjs'

const bytes = Uint8Array.from([1, 2, 3, 4])
const circle = ['ellipse', 10119360, -2400300, 4023360, 4046220, 'e8f6f8']
const title = { text: 'Title one', font: 'Metropolis Semi Bold', size: 3200, color: '111A1F' }
const body = { text: 'Body', font: 'Metropolis', size: 1600, color: '111A1F' }
const part = { text: 'PART 1', font: 'Metropolis Semi Bold', size: 4600, color: 'FFFFFF' }

const sample = () =>
  samplePptx({
    logo: bytes,
    other: bytes,
    slides: [[], [['other', 0, 0, 12192000, 6858000]]],
    masterShapes: [['rect', 0, 0, 12192000, 274320, 'E6EFD6']],
    slideShapes: [
      [
        circle,
        ['rect', 609600, 342900, 9753600, 480060, 'FFFFFF', title],
        ['rect', 609600, 1371600, 5000000, 1000000, null, body],
      ],
      [circle, ['rect', 609600, 2000000, 9753600, 900000, null, part]],
    ],
  })

test('The shapes have their box as fractions, and the summary counts fonts, text colours and fills', async () => {
  const style = await readPptxStyle(await sample())
  assert.equal(style.slideCount, 2)
  assert.deepEqual(style.shapes, [
    {
      part: 'master',
      index: 1,
      kind: 'rect',
      x: 0,
      y: 0,
      width: 1,
      height: 274320 / 6858000,
      fill: '#E6EFD6',
      text: false,
    },
    {
      part: 'slide',
      index: 1,
      kind: 'ellipse',
      x: 10119360 / 12192000,
      y: -2400300 / 6858000,
      width: 4023360 / 12192000,
      height: 4046220 / 6858000,
      fill: '#E8F6F8',
      text: false,
    },
    {
      part: 'slide',
      index: 1,
      kind: 'rect',
      x: 609600 / 12192000,
      y: 342900 / 6858000,
      width: 9753600 / 12192000,
      height: 480060 / 6858000,
      fill: '#FFFFFF',
      text: true,
    },
    {
      part: 'slide',
      index: 2,
      kind: 'ellipse',
      fill: '#E8F6F8',
      text: false,
      x: 10119360 / 12192000,
      y: -2400300 / 6858000,
      width: 4023360 / 12192000,
      height: 4046220 / 6858000,
    },
  ])
  assert.equal(
    style.summary,
    [
      'Fonts by size in px of a slide 1280 px wide, as the count of text runs: Metropolis Semi Bold 43 px: 1; Metropolis 21 px: 1; Metropolis Semi Bold 61 px: 1',
      'Text colours, as the count of text runs: #111A1F: 2',
      'Shape fill colours, as the count of shapes: #E8F6F8: 2; #FFFFFF: 1',
    ].join('\n'),
  )
})

test('A PPTX without styled runs and fills has no summary, and bytes that are not a PPTX give nothing', async () => {
  assert.deepEqual(await readPptxStyle(await samplePptx({ logo: bytes, other: bytes })), {
    slideCount: 1,
    aspectRatio: 16 / 9,
    shapes: [],
    summary: null,
    slides: [{ background: null, picture: false, texts: [] }],
  })
  assert.deepEqual(await readPptxStyle(Uint8Array.from([9, 9, 9])), {
    slideCount: 0,
    shapes: [],
    summary: null,
    slides: [],
  })
})

test('The store puts the summary first and gives the shapes of each ready PPTX', async () => {
  const parser = {
    parse: async () => ({ parts: [{ type: 'text', text: 'Slide text', location: { kind: 'slide', slide: 1 } }] }),
  }
  const store = new BrandFileStore(parser, async () => [], readPptxStyle)
  const file = await sample()
  await store.upload({
    sessionId: 'setup-s',
    name: 'brand.pptx',
    expectedRevision: 0,
    bytes: (async function* () {
      yield file
    })(),
    signal: new AbortController().signal,
  })
  const [read] = store.readFiles('setup-s')
  assert.deepEqual(
    read.parts.map(item => item.label),
    ['style summary', 'slide 1'],
  )
  const [shapes] = store.pptxShapes('setup-s')
  assert.equal(shapes.name, 'brand.pptx')
  assert.equal(shapes.slideCount, 2)
  assert.equal(shapes.shapes.length, 4)
})
