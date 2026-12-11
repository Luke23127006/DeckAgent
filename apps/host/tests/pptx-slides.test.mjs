/**
 * Tests: the Host reads the background, the full pictures and the text boxes of each slide of a sample PPTX.
 * Environment: the built Host module in `lib/` and the sample PPTX of `fixtures/sample-pptx.mjs`.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/pptx-slides.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-099.k) and the rules table of
 * docs/build/feature/design-systems/plan/task-75-read-the-slides-of-a-sample-pptx.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { readPptxStyle } from '../lib/types/modules/design-systems/index.js'
import { samplePptx } from './fixtures/sample-pptx.mjs'

const bytes = Uint8Array.from([137, 80, 78, 71])
const run = (text, size, color, align) => ({ text, font: 'Metropolis', size, color, ...(align ? { align } : {}) })

test('Each slide gives its background, its full picture and its text boxes', async () => {
  const style = await readPptxStyle(
    await samplePptx({
      logo: bytes,
      other: bytes,
      slides: [[['other', 0, 0, 12192000, 6858000]], []],
      backgrounds: ['1d262b', null],
      slideShapes: [
        [['rect', 548640, 1371600, 5486400, 1714500, null, run('Smart Hub', 4000, 'FFFFFF', 'ctr')]],
        [
          ['rect', 548640, 457200, 10241280, 822960, null, run('Agenda', 3400, '111A1F')],
          ['rect', 10911840, 6400800, 731520, 274320, null, run('2', 1000, '33414A', 'r')],
        ],
      ],
    }),
  )
  assert.deepEqual(style.slides, [
    {
      background: '#1D262B',
      picture: true,
      texts: [
        {
          text: 'Smart Hub',
          x: 0.045,
          y: 0.2,
          width: 0.45,
          height: 0.25,
          size: 53,
          align: 'center',
          colour: '#FFFFFF',
        },
      ],
    },
    {
      background: null,
      picture: false,
      texts: [
        {
          text: 'Agenda',
          x: 0.045,
          y: 0.06666666666666667,
          width: 0.84,
          height: 0.12,
          size: 45,
          align: 'left',
          colour: '#111A1F',
        },
        {
          text: '2',
          x: 0.895,
          y: 0.9333333333333333,
          width: 0.06,
          height: 0.04,
          size: 13,
          align: 'right',
          colour: '#33414A',
        },
      ],
    },
  ])
})

test('A file that is not a PPTX gives no slides', async () => {
  assert.deepEqual((await readPptxStyle(Uint8Array.from([9, 9, 9]))).slides, [])
})
