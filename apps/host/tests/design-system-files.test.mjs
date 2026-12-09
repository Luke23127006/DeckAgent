/**
 * Tests: the in-memory store of the brand files of a design system setup (`BrandFileStore`).
 * Environment: the built lib and a fake parser. No file system, no HTTP.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/design-system-files.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V3, BR-017.V4, BR-017.V5, FR-099.e) and the Decisions of
 * docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { BrandFileStore } from '../lib/types/modules/design-systems/index.js'

const text = (value, location) => ({ type: 'text', text: value, location })

const parsers = {
  'a\nb.md': () => ({ parts: [text('Accent.', { kind: 'lines', start: 1, end: 1 })] }),
  'scan.pdf': () => ({ parts: [{ type: 'image', data: '', mimeType: 'image/png', location: { kind: 'image' } }] }),
  'broken.docx': () => {
    throw new Error('broken')
  },
  'huge.zip': () => {
    throw { code: 'PARSING_LIMIT_EXCEEDED' }
  },
  'labels.pptx': () => ({
    parts: [
      text('one', { kind: 'page', page: 3 }),
      text('two', { kind: 'slide', slide: 2 }),
      text('three', { kind: 'lines', start: 4, end: 6 }),
      text('four', { kind: 'lines', start: 1, end: 2, entry: 'notes.md' }),
    ],
  }),
}

const fake = { parse: async ({ name }) => (parsers[name] ?? (() => ({ parts: [text('x', { kind: 'lines' })] })))() }

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

async function* body(size = 3) {
  yield new Uint8Array(size)
}

async function* bytesOf(values) {
  yield Uint8Array.from(values)
}

const upload = (store, setupId, name) =>
  store.upload({
    sessionId: setupId,
    name,
    expectedRevision: 0,
    bytes: name.endsWith('.png') ? bytesOf(PNG) : body(),
    signal: new AbortController().signal,
  })

test('A setup keeps at most 10 files, refuses a type and shows a rejected file', async () => {
  const store = new BrandFileStore(fake)
  const first = await upload(store, 'setup-1', 'a\nb.md')
  const image = await upload(store, 'setup-1', 'b.png')
  const refused = await upload(store, 'setup-1', 'c.exe')
  assert.equal(first.name, 'a_b.md')
  assert.deepEqual([first.state, first.read, first.rejectionCode], ['ready', true, null])
  assert.deepEqual([image.state, image.read, image.rejectionCode], ['ready', false, null])
  assert.deepEqual(
    [refused.state, refused.read, refused.rejectionCode],
    ['rejected', false, 'ATTACHMENT_TYPE_UNSUPPORTED'],
  )
  for (let i = 0; i < 7; i += 1) await upload(store, 'setup-1', `more-${i}.txt`)
  await assert.rejects(upload(store, 'setup-1', 'eleventh.txt'), error => error.code === 'BRAND_FILE_COUNT_EXCEEDED')
  assert.equal(store.list('setup-1').files.length, 10)
})

test('A readable file with no text and a file that the parser cannot read are rejected', async () => {
  const store = new BrandFileStore(fake)
  const codes = []
  for (const name of ['scan.pdf', 'broken.docx', 'huge.zip'])
    codes.push((await upload(store, 'setup-1', name)).rejectionCode)
  assert.deepEqual(codes, ['ATTACHMENT_UNREADABLE', 'ATTACHMENT_UNREADABLE', 'PARSING_LIMIT_EXCEEDED'])
  assert.deepEqual(store.readFiles('setup-1'), [])
})

test('A remove deletes one file, a clear deletes the setup and the ninth setup replaces the oldest', async () => {
  const store = new BrandFileStore(fake)
  const one = await upload(store, 'setup-1', 'one.txt')
  await upload(store, 'setup-1', 'two.txt')
  assert.deepEqual(
    store.remove('setup-1', one.fileId).files.map(file => file.name),
    ['two.txt'],
  )
  assert.throws(
    () => store.remove('setup-1', one.fileId),
    error => error.code === 'BRAND_FILE_NOT_FOUND',
  )
  assert.deepEqual(store.clear('setup-1'), { setupId: 'setup-1', files: [] })
  assert.deepEqual(store.list('setup-1').files, [])
  for (let i = 1; i <= 9; i += 1) await upload(store, `setup-${i}`, 'a.txt')
  assert.equal(store.list('setup-1').files.length, 0)
  assert.equal(store.list('setup-2').files.length, 1)
  assert.equal(store.list('setup-9').files.length, 1)
})

test('The text of a read file has a label for each part', async () => {
  const store = new BrandFileStore(fake)
  await upload(store, 'setup-1', 'labels.pptx')
  const [file] = store.readFiles('setup-1')
  assert.equal(file.name, 'labels.pptx')
  assert.deepEqual(
    file.parts.map(part => part.label),
    ['p. 3', 'slide 2', 'lines 4-6', 'lines 1-2 (notes.md)'],
  )
})
