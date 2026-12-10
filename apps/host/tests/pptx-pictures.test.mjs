/**
 * Tests: the Host reads the pictures of a sample PPTX as fractions of the slide size, with the hash of their bytes.
 * Environment: the built Host module in `lib/` and the sample PPTX of `fixtures/sample-pptx.mjs`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/pptx-pictures.test.mjs
 * Expected values source: the Decisions of docs/build/feature/design-systems/plan/README.md (Logo in a sample PPTX).
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { readPptxPictures } from '../lib/types/modules/design-systems/index.js'
import { samplePptx } from './fixtures/sample-pptx.mjs'

const logo = Uint8Array.from([1, 2, 3, 4])
const other = Uint8Array.from([5, 6, 7, 8])
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

test('The pictures of the masters and the slides have their hash and their box as fractions', async () => {
  const bytes = await samplePptx({
    logo,
    other,
    master: [['logo', 10972800, 228600, 914400, 381000]],
    slides: [[['other', 0, 0, 1219200, 685800]], [['logo', 609600, 6172200, 914400, 342900]]],
  })
  assert.deepEqual(await readPptxPictures(bytes), [
    {
      hash: hash(logo),
      part: 'master',
      index: 1,
      x: 10972800 / 12192000,
      y: 228600 / 6858000,
      width: 914400 / 12192000,
      height: 381000 / 6858000,
    },
    { hash: hash(other), part: 'slide', index: 1, x: 0, y: 0, width: 1219200 / 12192000, height: 685800 / 6858000 },
    {
      hash: hash(logo),
      part: 'slide',
      index: 2,
      x: 609600 / 12192000,
      y: 6172200 / 6858000,
      width: 914400 / 12192000,
      height: 342900 / 6858000,
    },
  ])
})

test('A file that is not a PPTX has no picture', async () => {
  assert.deepEqual(await readPptxPictures(Uint8Array.from([1, 2, 3])), [])
})
