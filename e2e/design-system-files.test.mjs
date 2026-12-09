// Checks the brand file routes of a design system setup over HTTP: upload, list, delete and the limits.
// Environment: startApp with the real parser worker. No model runs.
// Run: corepack pnpm@11.28.5 build && node --test e2e/design-system-files.test.mjs
// Expected values source: docs/UCs/design-systems.md (BR-017.V3, BR-017.V4, BR-017.V5, BR-017.V6, FR-099.e) and the Decisions of
// docs/build/feature/design-systems/plan/README.md.
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startApp } from '../apps/host/tests/fixtures/b02-helpers.mjs'

test('The files routes upload, list and remove files, refuse the 11th file and a file over 20 MiB', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'design-system-files-'))
  const f = await startApp(dir)
  t.after(async () => {
    await f.app.close()
    await rm(dir, { recursive: true, force: true })
  })
  const base = `${f.app.origin}/api/design-systems/setups/setup-1`
  const headers = { authorization: `Bearer ${f.app.token}` }
  const send = async (url, method, body) => {
    const response = await fetch(url, { method, headers, ...(body ? { body } : {}) })
    return { status: response.status, data: await response.json() }
  }
  const upload = (name, content) => {
    const body = new FormData()
    body.append('expectedRevision', '0')
    body.append('file', new Blob([content]), name)
    return send(`${base}/files`, 'POST', body)
  }

  const brand = await upload('brand.md', 'Accent is #F26B1D.')
  assert.equal(brand.status, 201)
  assert.deepEqual([brand.data.state, brand.data.read], ['ready', true])
  const logo = await upload('logo.svg', '<svg/>')
  assert.equal(logo.status, 201)
  assert.equal(logo.data.read, false)
  const exe = await upload('run.exe', 'x')
  assert.equal(exe.status, 201)
  assert.equal(exe.data.state, 'rejected')

  const listed = await send(`${base}/files`, 'GET')
  assert.deepEqual(listed.data.files.map(file => file.name), ['brand.md', 'logo.svg', 'run.exe'])
  const removed = await send(`${base}/files/${logo.data.fileId}`, 'DELETE')
  assert.equal(removed.status, 200)
  assert.equal(removed.data.files.length, 2)
  const unknown = await send(`${base}/files/bf-unknown`, 'DELETE')
  assert.equal(unknown.status, 404)
  assert.equal(unknown.data.error.code, 'BRAND_FILE_NOT_FOUND')

  for (let i = 0; i < 8; i += 1) assert.equal((await upload(`more-${i}.md`, 'Text.')).status, 201)
  const eleventh = await upload('eleventh.md', 'Text.')
  assert.equal(eleventh.status, 409)
  assert.equal(eleventh.data.error.code, 'BRAND_FILE_COUNT_EXCEEDED')

  const cleared = await send(base, 'DELETE')
  assert.equal(cleared.status, 200)
  assert.deepEqual(cleared.data.files, [])
  const big = await upload('big.txt', new Uint8Array(20 * 1024 * 1024 + 1))
  assert.equal(big.status, 413)
  assert.equal(big.data.error.code, 'ATTACHMENT_TOO_LARGE')
})

const fontPath = createRequire(new URL('../apps/host/package.json', import.meta.url)).resolve(
  'pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf',
)

test('A setup keeps logo and font files, checks their first bytes and sets a use', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'design-system-kept-'))
  const f = await startApp(dir)
  t.after(async () => {
    await f.app.close()
    await rm(dir, { recursive: true, force: true })
  })
  const base = `${f.app.origin}/api/design-systems/setups/setup-1`
  const headers = { authorization: `Bearer ${f.app.token}` }
  const send = async (url, method, body, extra = {}) => {
    const response = await fetch(url, { method, headers: { ...headers, ...extra }, ...(body ? { body } : {}) })
    return { status: response.status, data: await response.json() }
  }
  const upload = (name, content) => {
    const body = new FormData()
    body.append('expectedRevision', '0')
    body.append('file', new Blob([content]), name)
    return send(`${base}/files`, 'POST', body)
  }
  const font = await readFile(fontPath)
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])

  const heading = await upload('Head.ttf', font)
  assert.deepEqual([heading.data.state, heading.data.kind, heading.data.use], ['ready', 'font', 'font.heading'])
  const body = await upload('Body.ttf', font)
  assert.equal(body.data.use, 'font.body')
  const third = await upload('Third.ttf', font)
  assert.equal(third.data.use, null)
  const logo = await upload('logo.png', png)
  assert.deepEqual([logo.data.kind, logo.data.use], ['image', 'logo'])
  const svg = await upload('mark.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>')
  assert.deepEqual([svg.data.state, svg.data.use], ['ready', null])
  const script = await upload('bad.svg', '<svg><script>alert(1)</script></svg>')
  assert.deepEqual([script.data.state, script.data.rejectionCode, script.data.use], ['rejected', 'ATTACHMENT_UNREADABLE', null])
  const fake = await upload('fake.woff2', 'not a font')
  assert.deepEqual([fake.data.state, fake.data.rejectionCode], ['rejected', 'ATTACHMENT_UNREADABLE'])
  const big = await upload('big.otf', new Uint8Array(2 * 1024 * 1024 + 1))
  assert.deepEqual([big.data.state, big.data.rejectionCode], ['rejected', 'BRAND_ASSET_TOO_LARGE'])
  const text = await upload('brand.md', 'Accent is #F26B1D.')
  assert.deepEqual([text.data.kind, text.data.use], ['text', null])

  const put = (fileId, use) =>
    send(`${base}/files/${fileId}/use`, 'PUT', JSON.stringify({ use }), { 'content-type': 'application/json' })
  let changed = await put(third.data.fileId, 'font.heading')
  assert.equal(changed.status, 200)
  const uses = Object.fromEntries(changed.data.files.map(file => [file.name, file.use]))
  assert.deepEqual([uses['Head.ttf'], uses['Third.ttf'], uses['Body.ttf']], [null, 'font.heading', 'font.body'])
  changed = await put(svg.data.fileId, 'logo')
  assert.equal(changed.data.files.find(file => file.name === 'logo.png').use, null)
  for (const [fileId, use] of [
    [svg.data.fileId, 'font.body'],
    [text.data.fileId, 'logo'],
    [script.data.fileId, 'logo'],
  ]) {
    const refused = await put(fileId, use)
    assert.deepEqual([refused.status, refused.data.error.code], [400, 'BRAND_FILE_USE_INVALID'])
  }
  const bad = await put(svg.data.fileId, 'icon')
  assert.equal(bad.status, 400)
  const unknown = await put('bf-unknown', 'logo')
  assert.deepEqual([unknown.status, unknown.data.error.code], [404, 'BRAND_FILE_NOT_FOUND'])
})
