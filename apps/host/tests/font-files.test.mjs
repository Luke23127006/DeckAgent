/**
 * Checks the table directory, the required tables and the Vietnamese letters of a font file.
 * Uses Node.js 22.19.0, the built Host in lib/, synthetic fonts and one font of pdfjs-dist.
 * Run corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/font-files.test.mjs
 * Expected values come from the OpenType specification (table directory, head and cmap) and the W3C Recommendation
 * WOFF File Format 2.0 (header, table directory and known tags). fontTools 4.61.1 gives the count for LiberationSans.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { VIETNAMESE_LETTERS, readFontFile } from '../lib/types/modules/design-systems/font-files.js'
import { syntheticSfnt, syntheticWoff2 } from './fixtures/synthetic-font.mjs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

test('the Vietnamese letters are 134 code points', () => {
  assert.equal(VIETNAMESE_LETTERS.length, 134)
  assert.equal(new Set(VIETNAMESE_LETTERS).size, 134)
  assert.ok(VIETNAMESE_LETTERS.includes(0x1ef9) && VIETNAMESE_LETTERS.includes(0x0111))
})

test('a TrueType and an OpenType file with all tables are valid', () => {
  assert.deepEqual(readFontFile('font/ttf', syntheticSfnt()), { vietnameseMissing: 134 })
  assert.deepEqual(readFontFile('font/otf', syntheticSfnt({ flavor: 'otf' })), { vietnameseMissing: 134 })
  const full = syntheticSfnt({ codePoints: [0x41, ...VIETNAMESE_LETTERS] })
  assert.deepEqual(readFontFile('font/ttf', full), { vietnameseMissing: 0 })
})

test('a font without a required table or with a short table directory is not valid', () => {
  assert.equal(readFontFile('font/ttf', syntheticSfnt({ drop: ['cmap'] })), null)
  assert.equal(readFontFile('font/otf', syntheticSfnt({ flavor: 'otf', drop: ['CFF '] })), null)
  assert.equal(readFontFile('font/ttf', syntheticSfnt().subarray(0, 40)), null)
  assert.equal(readFontFile('font/otf', Buffer.from('OTTO')), null)
})

test('a WOFF2 file gives its cmap after decompression', () => {
  assert.deepEqual(readFontFile('font/woff2', syntheticWoff2()), { vietnameseMissing: 134 })
  const full = syntheticWoff2({ codePoints: VIETNAMESE_LETTERS.slice(0, 100) })
  assert.deepEqual(readFontFile('font/woff2', full), { vietnameseMissing: 34 })
  assert.equal(readFontFile('font/woff2', syntheticWoff2({ drop: ['head'] })), null)
  assert.equal(readFontFile('font/woff2', syntheticWoff2().subarray(0, 60)), null)
  assert.equal(readFontFile('font/woff2', syntheticWoff2({ padding: 65 * 1024 * 1024 })), null)
})

test('a real TrueType font with format 4 gives its missing Vietnamese letters', async () => {
  const path = createRequire(import.meta.url).resolve('pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf')
  assert.deepEqual(readFontFile('font/ttf', await readFile(path)), { vietnameseMissing: 92 })
})
