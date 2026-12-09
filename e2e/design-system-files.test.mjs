// Checks the brand file routes of a design system setup over HTTP: upload, list, delete and the limits.
// Environment: startApp with the real parser worker. No model runs.
// Run: corepack pnpm@11.28.5 build && node --test e2e/design-system-files.test.mjs
// Expected values source: docs/UCs/design-systems.md (BR-017.V3, BR-017.V4, BR-017.V5, FR-099.e) and the Decisions of
// docs/build/feature/design-systems/plan/README.md.
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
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
