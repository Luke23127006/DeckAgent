# Task 168: Add the generation runner

Read this file to learn the steps of Task 168, which adds a script that runs one brand reading through the Host HTTP API.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/src/modules/design-systems/design-systems.routes.ts` (the routes of `setups/:setupId/files`, `files/:fileId/use`, `proposals` and `setups/:setupId`)
- `e2e/design-system-reading.test.mjs` (`setup`, `start`, `settled` and the first test)
- `e2e/design-system-asset-cleanup.test.mjs` (`upload`)
- `apps/host/tests/fixtures/b02-helpers.mjs` (`startApp`, `waitFor`)
- `docs/conventions/testware.md`
- `.agents/skills/tdd/SKILL.md` (Rules of the loop)

**Files:**
- Create: `scripts/design-benchmark/run-generation.mjs`
- Create: `e2e/design-benchmark-generation.test.mjs`
- Change: `package.json` (`test:design-systems`: add `e2e/design-benchmark-generation.test.mjs`)

**Interfaces:**

```js
export const VARIANTS = ['deck', 'visuals', 'words', 'conflict']
export async function runGeneration({ origin, token, setupId, brandDir, variant, selection, timeoutMs = 600000 })
// Resolves to { requestId, visuals, files, proposal }. Rejects with an Error that names the last status and code.
```

The command line: `node scripts/design-benchmark/run-generation.mjs --origin <url> --token <token> --brand <folder> --variant <id> --provider <id> --model <id> --out <file>`.

**STOP when:** Task protocol only.

**Forbidden:** read or write a file of a real brand in this task. Call a real model provider. Store a token in a file.

## Decisions of this task

Variants. The benchmark guide has these four variant IDs: `deck`, `visuals`, `words`, `conflict`. A variant that is not in `VARIANTS` rejects before the first request, with the message `Unknown variant: <id>`. `visuals` is `true` only for the variant `visuals`.

Brand folder layout:

| Path | Content |
| --- | --- |
| `<brand>/<variant>/files/` | The brand files. The runner uploads each file of this folder, not its subfolders, in the order of the names |
| `<brand>/<variant>/words.txt` | The words of the user. A missing file gives `''` |
| `<brand>/<variant>/uses.json` | Optional. An object from a file name to a use: `logo`, `reference`, `font.heading` or `font.body` |

Each request has the header `authorization: Bearer <token>`. A request with a JSON body also has `content-type: application/json`.

Run steps:

1. Upload each file with `POST /api/design-systems/setups/<setupId>/files`, a `FormData` with `expectedRevision` `0` and `file`, and the header `authorization: Bearer <token>`. A status other than 201 rejects. A body with `state` other than `ready` or with a `rejectionCode` rejects, with the file name and the code in the message. Then the runner does not make a proposal.
2. For each item of `uses.json`, find the file by name in the upload results. A name that is not in the results rejects. Call `PUT /api/design-systems/setups/<setupId>/files/<fileId>/use` with `{ use }`. A status other than 200 rejects, with the status and `error.code` of the body in the message.
3. Call `POST /api/design-systems/proposals` with `{ setupId, selection, words, from: { id: 'deckagent-neutral', version: 1 }, change: false, inspectVisuals: visuals }`. A status other than 202 rejects.
4. Every 1000 ms, call `GET /api/design-systems/proposals/<requestId>` while `status` is `reading`. A status other than 200 rejects. After `timeoutMs`, call `POST /api/design-systems/proposals/<requestId>/stop`, ignore an error of this call, and reject.
5. A final `status` other than `proposed` rejects with the status in the message.
6. Always call `DELETE /api/design-systems/setups/<setupId>` at the end, also after a rejection. Ignore an error of this call.

`files` is the list of `{ name, state, rejectionCode }` of the uploads. `proposal` is the `proposal` of the last view.

Output file of the command line: `{ brand, variant, run, selection, visuals, files, proposal }`. `brand` is the base name of `--brand`. `run` is the start time as an ISO 8601 text. `setupId` is `bench-` and 8 random hex digits.

- [ ] **Step 1: Write the failing test**

Create `e2e/design-benchmark-generation.test.mjs`:

```js
// Checks the benchmark generation runner over HTTP: uploads, uses, the proposal and the cleanup of the setup.
// Environment: startApp with the fake OpenCode, which calls propose_design_system with `<log>.workflow.json`.
// Run: corepack pnpm@11.28.5 build && node --test e2e/design-benchmark-generation.test.mjs
// Expected values source: docs/UCs/design-systems.md (UC-010 steps 1 to 3, FR-099.e) and
// docs/build/feature/design-systems/plan/task-168-add-the-generation-runner.md (Decisions).
import assert from 'node:assert/strict'
import test from 'node:test'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { startApp } from '../apps/host/tests/fixtures/b02-helpers.mjs'
import { runGeneration } from '../scripts/design-benchmark/run-generation.mjs'

test('the runner uploads the brand files, reads them and clears the setup', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'design-benchmark-'))
  const options = { providerAccess: { check: async () => {}, catalog: async () => ['model-a'] } }
  const f = await startApp(dir, { options })
  t.after(async () => {
    await f.app.close()
    await rm(dir, { recursive: true, force: true })
  })
  const provider = { displayName: 'Fixture', protocol: 'chat-completions', baseUrl: 'http://127.0.0.1:9/v1', key: 'k' }
  const expectedVersion = (await f.call('settings')).data.providersVersion
  await f.call('providers/test', 'PUT', { ...provider, models: ['model-a'], new: true, expectedVersion })
  const reading = {
    theme: { 'color.accent': '#F26B1D' },
    rules: ['One idea per slide.'],
    notUsed: [],
    conflicts: [],
    fileSources: {},
    ruleSources: [null],
  }
  await writeFile(`${f.log}.workflow.json`, JSON.stringify({ designSystemReadings: [reading, reading] }))
  const brand = join(dir, 'acme')
  const deck = join(brand, 'deck')
  await mkdir(join(deck, 'files'), { recursive: true })
  await writeFile(join(deck, 'files', 'b-rules.txt'), 'One idea per slide.')
  await writeFile(join(deck, 'files', 'a-logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>')
  await writeFile(join(deck, 'words.txt'), 'Accent is #F26B1D. [workflow]')
  await writeFile(join(deck, 'uses.json'), JSON.stringify({ 'a-logo.svg': 'logo' }))
  const result = await runGeneration({
    origin: f.app.origin,
    token: f.app.token,
    setupId: 'bench-0a1b2c3d',
    brandDir: brand,
    variant: 'deck',
    selection: { provider: 'test', model: 'model-a' },
    timeoutMs: 30000,
  })
  assert.deepEqual(result.files, [
    { name: 'a-logo.svg', state: 'ready', rejectionCode: null },
    { name: 'b-rules.txt', state: 'ready', rejectionCode: null },
  ])
  assert.equal(result.proposal.theme['color.accent'], '#F26B1D')
  assert.equal(result.visuals, false)
  assert.deepEqual((await f.call('design-systems/setups/bench-0a1b2c3d/files')).data.files, [])
  const out = join(dir, 'out.json')
  const script = join('scripts', 'design-benchmark', 'run-generation.mjs')
  const args = ['--origin', f.app.origin, '--token', f.app.token, '--brand', brand, '--variant', 'deck']
  await promisify(execFile)(process.execPath, [script, ...args, '--provider', 'test', '--model', 'model-a', '--out', out])
  const written = JSON.parse(await readFile(out, 'utf8'))
  assert.deepEqual([written.brand, written.variant, written.visuals], ['acme', 'deck', false])
  assert.deepEqual(written.selection, { provider: 'test', model: 'model-a' })
  assert.equal(written.proposal.theme['color.accent'], '#F26B1D')
})

test('the runner rejects a refused file use or file and still clears the setup', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'design-benchmark-'))
  const f = await startApp(dir, {})
  t.after(async () => {
    await f.app.close()
    await rm(dir, { recursive: true, force: true })
  })
  const brand = join(dir, 'acme')
  await mkdir(join(brand, 'deck', 'files'), { recursive: true })
  await writeFile(join(brand, 'deck', 'files', 'b-rules.txt'), 'One idea per slide.')
  await writeFile(join(brand, 'deck', 'uses.json'), JSON.stringify({ 'b-rules.txt': 'logo' }))
  const run = variant =>
    runGeneration({
      origin: f.app.origin,
      token: f.app.token,
      setupId: 'bench-00000000',
      brandDir: brand,
      variant,
      selection: { provider: 'test', model: 'model-a' },
      timeoutMs: 5000,
    })
  await assert.rejects(run('deck'), /BRAND_FILE_USE_INVALID/)
  assert.deepEqual((await f.call('design-systems/setups/bench-00000000/files')).data.files, [])
  await assert.rejects(run('pdf'), /variant/)
  await mkdir(join(brand, 'words', 'files'), { recursive: true })
  await writeFile(join(brand, 'words', 'files', 'bad.md'), Buffer.from([0xff, 0xff]))
  await assert.rejects(run('words'), /bad\.md.*ATTACHMENT_UNREADABLE/)
  assert.deepEqual((await f.call('design-systems/setups/bench-00000000/files')).data.files, [])
})
```

- [ ] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap e2e/design-benchmark-generation.test.mjs`
Expected: FAIL. Exit code 1. The output contains `ERR_MODULE_NOT_FOUND` and `run-generation.mjs`. The file stops at the import, so no test of the file runs.

- [ ] **Step 3: Implement `runGeneration` and the command line**

Apply the decisions of this task. Use `fetch`, `FormData` and `Blob` of Node.js 22. The command line runs only when the script is the main module. It makes `setupId`, runs `runGeneration`, writes the output file, prints the output path and exits with code 0. On a rejection, it prints the error message and exits with code 1.

- [ ] **Step 4: Run the tests and the checks**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap e2e/design-benchmark-generation.test.mjs e2e/design-system-reading.test.mjs`
Expected: PASS. Exit code 0 and `# fail 0`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 test:design-systems`
Expected: exit code 0, or only failures that obey the suite baseline of the README.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
