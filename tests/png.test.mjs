/**
 * Tests: scripts/lib/png.mjs, which decodes the PNG screenshots of Chrome, encodes the diff image and compares pixels
 * for the visual test of apps/web (e2e/ui-visual.test.mjs).
 * Environment: PNG bytes built in memory with node:zlib. No browser and no files.
 * Run: node --test --test-reporter=tap tests/png.test.mjs
 * Expected values source: the filter rules of the PNG specification (W3C PNG, 3rd edition, section 9). The filtered
 * rows below were calculated by hand from the decoded rows. Row 4 uses the up and the upper-left predictor of Paeth,
 * and row 5 uses the left predictor.
 * Break-once: with the Paeth function changed to always return the left value, the filter test failed.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crc32, deflateSync } from 'node:zlib'
import { comparePixels, decodePng, encodePng } from '../scripts/lib/png.mjs'

const chunk = (type, body) => {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(body.length, 0)
  head.write(type, 4, 'latin1')
  const tail = Buffer.alloc(4)
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0)
  return Buffer.concat([head, body, tail])
}

const png = ({ width, height, colorType, bitDepth = 8, interlace = 0, rows }) => {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = bitDepth
  header[9] = colorType
  header[12] = interlace
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from(rows.flat()))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

test('decodes an RGB image with each of the five row filters', () => {
  const bytes = png({
    width: 2,
    height: 6,
    colorType: 2,
    rows: [
      [0, 10, 20, 30, 40, 50, 60],
      [1, 15, 25, 35, 30, 30, 30],
      [2, 85, 231, 220, 211, 200, 35],
      [3, 150, 100, 179, 181, 91, 187],
      [4, 181, 25, 75, 225, 239, 202],
      [4, 130, 130, 130, 1, 11, 21],
    ],
  })
  const image = decodePng(bytes)
  assert.equal(image.width, 2)
  assert.equal(image.height, 6)
  assert.deepEqual(
    [...image.data],
    [
      [10, 20, 30, 255, 40, 50, 60, 255],
      [15, 25, 35, 255, 45, 55, 65, 255],
      [100, 0, 255, 255, 0, 255, 100, 255],
      [200, 100, 50, 255, 25, 12, 6, 255],
      [125, 125, 125, 255, 250, 251, 252, 255],
      [255, 255, 255, 255, 0, 10, 20, 255],
    ].flat(),
  )
})

test('an encoded RGBA image decodes to the same pixels', () => {
  const image = { width: 2, height: 2, data: Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 250, 251, 252, 0]) }
  const decoded = decodePng(encodePng(image))
  assert.deepEqual({ ...decoded, data: [...decoded.data] }, { width: 2, height: 2, data: [...image.data] })
})

test('refuses a 16-bit or an interlaced PNG', () => {
  const rows = [[0, 0, 0, 0, 0, 0, 0]]
  assert.throws(() => decodePng(png({ width: 1, height: 1, colorType: 2, bitDepth: 16, rows })), /8-bit/)
  assert.throws(() => decodePng(png({ width: 1, height: 1, colorType: 2, interlace: 1, rows })), /interlace/)
  assert.throws(() => decodePng(Buffer.from('GIF89a')), /not a PNG/)
})

test('counts a pixel as different only when a channel moves by more than the tolerance', () => {
  const expected = { width: 3, height: 1, data: Buffer.from([100, 100, 100, 255, 100, 100, 100, 255, 0, 0, 0, 255]) }
  const actual = { width: 3, height: 1, data: Buffer.from([108, 100, 100, 255, 100, 109, 100, 255, 0, 0, 0, 246]) }
  const result = comparePixels(expected, actual, { tolerance: 8 })
  assert.equal(result.sameSize, true)
  assert.equal(result.different, 2)
  assert.deepEqual([...result.image.data.subarray(4, 12)], [255, 0, 0, 255, 255, 0, 0, 255])
})

test('reports images of different sizes', () => {
  const one = { width: 1, height: 1, data: Buffer.alloc(4) }
  const two = { width: 2, height: 1, data: Buffer.alloc(8) }
  assert.deepEqual(comparePixels(one, two, { tolerance: 0 }), { sameSize: false, different: 1, image: undefined })
})
