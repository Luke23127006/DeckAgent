# Task 43: Keep logo and font files in the setup

Read this file to keep the logo and font files of a setup and to set their use (Task 43).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `apps/host/src/modules/design-systems/brand-files.store.ts`
- `apps/host/src/modules/design-systems/design-systems.routes.ts`
- `apps/host/src/modules/design-systems/design-systems.errors.ts`
- `e2e/design-system-files.test.mjs`
- `apps/host/tests/design-system-files.test.mjs` (the function `body` and the test `A setup keeps at most 10 files, refuses a type and shows a rejected file`)

**Files:**
- Change: `apps/host/src/modules/design-systems/brand-files.store.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.routes.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.errors.ts`
- Test: `e2e/design-system-files.test.mjs`
- Test: `apps/host/tests/design-system-files.test.mjs`

**Interfaces:**
- Uses from `@deckagent/host-contracts` (Task 41): `BrandFileUse`, `BrandFileKind`, `BrandFileView` with `kind` and `use`, `decodeBrandFileUseBody(value: unknown): { use: BrandFileUse | null }`.
- Produces in `brand-files.store.ts`:
  - `export interface BrandKeptFile { readonly name: string; readonly use: BrandFileUse; readonly mediaType: 'image/png' | 'image/jpeg' | 'image/svg+xml' | 'font/ttf' | 'font/otf' | 'font/woff2'; readonly bytes: Uint8Array }`
  - `BrandFileStore.setUse(setupId: string, fileId: string, use: BrandFileUse | null): BrandFileList`
  - `BrandFileStore.keptFiles(setupId: string): readonly BrandKeptFile[]`. It gives each `ready` file with a use that is not `null`, in the upload order.
- Produces in `design-systems.errors.ts`: the code `BRAND_FILE_USE_INVALID` with the status 400.
- Produces in `design-systems.routes.ts`: `PUT /api/design-systems/setups/:setupId/files/:fileId/use`. It reads the body with `decodeBrandFileUseBody` and answers 200 with the list of `setUse`. Add `setUse` to the interface `BrandFileOperations`.

Rules:

| Part | Rule |
| --- | --- |
| Kind | `.txt .md .pdf .docx .pptx .zip`: `text`. `.png .jpg .jpeg .svg`: `image`. `.ttf .otf .woff2`: `font`. Another type: `null` |
| Kept file check | In this order: the size is more than 2,097,152 bytes gives `rejected` with `BRAND_ASSET_TOO_LARGE`. The first bytes of the Decisions of `README.md` (First bytes) do not match gives `rejected` with `ATTACHMENT_UNREADABLE` |
| Media type | `.png`: `image/png`. `.jpg` and `.jpeg`: `image/jpeg`. `.svg`: `image/svg+xml`. `.ttf`: `font/ttf`. `.otf`: `font/otf`. `.woff2`: `font/woff2` |
| Use at the upload | The rules of the Decisions of `README.md` (Use of a file). A rejected file has `use: null` |
| `setUse` | An unknown setup or file gives `BRAND_FILE_NOT_FOUND`. A use that the kind of the file does not allow, or a use on a rejected file, gives `BRAND_FILE_USE_INVALID`. Another file with the same use gets `use: null` |
| Bytes | The store keeps the bytes of a `ready` file of kind `image` or `font` until `remove` or `clear` deletes the file. A new setup can also take the place of the setup |

**STOP when:** Task protocol only.

**Forbidden:** Do not change the class `AttachmentParser`.

- [x] **Step 1: Write the failing test**

In `e2e/design-system-files.test.mjs`, add `kind` and `use` to the expectations of the existing test only when an expectation compares a full file view. Add these imports and this test:

```js
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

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
```

In `apps/host/tests/design-system-files.test.mjs`, the upload of `b.png` sends 3 zero bytes, which the new first-byte check rejects. Change the function `upload` so that a name that ends with `.png` sends the bytes `[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]`. Do not change an expected value of that file.

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-files.test.mjs`
Expected: FAIL. The new test fails at the assertion of `heading.data.kind`. When the build fails because of Task 41 or Task 42 in another folder, write it in the report. Then run `npx tsc -b apps/host && node scripts/build-workspace.mjs` and the test.

- [x] **Step 3: Implement the changes**

Change the files by the Interfaces and the rules above.

- [x] **Step 4: Run the checks**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-files.test.mjs apps/host/tests/design-system-files.test.mjs`
Expected: `ℹ fail 0`. The build can still fail in `apps/web`. Write it in the report.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
