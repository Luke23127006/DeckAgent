# Task 134: Reproduce the review defects

Read this file to add one `todo` test for each known review defect.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/tests/design-system-creation.test.mjs` (the imports and the function `createProposals`)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (the interface `DesignSystemProposalsOptions`, the method `start`)
- `apps/host/src/modules/design-systems/design-references.ts` (the function `readReferences`)
- `docs/conventions/testware.md`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Create: `apps/host/tests/design-system-review-rules.test.mjs`
- Change: `e2e/design-system-save.test.mjs` (the test `A change of a custom design system keeps its ID and name and adds 1 to the version`)
- Change: `package.json` (the script `test:design-systems`)

**Interfaces:**
- Uses: `DesignSystemProposals`, `DesignSystemService`, `SqliteDesignSystemStore`, `BrandFileStore`, `SqliteBrandAssetStore` from `apps/host/lib/types/modules/design-systems/index.js`. `readReferences(images, samples, shapes)` from `apps/host/lib/types/modules/design-systems/design-references.js`.
- Produces: 12 `todo` tests. A later task removes the `todo` option of a test when it corrects the defect.

**STOP when:** Step 2 gives a value of `todo` other than 12, or a value of `fail` other than 0.

**Forbidden:** Change production code. Remove the `todo` option. Use `assert` in a precondition.

- [x] **Step 1: Write the tests**

Create `apps/host/tests/design-system-review-rules.test.mjs`. Start with this code, then add the 12 tests of the table.

```js
/**
 * Checks the rules of the design proposal and the review: user words, conflicts, later turns, provenance and sample content.
 * Environment: the built Host module in lib/, an in-memory SQLite database and a fake run that sends one fixed reading for each turn.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/design-system-review-rules.test.mjs
 * Expected values: docs/UCs/design-systems.md (UC-010.A7, FR-096.c, FR-099.h, FR-161, FR-163, FR-164, FR-167, FR-168, FR-171).
 * Each test is todo until the second pass of Revision 15 corrects the defect. A precondition throws a plain Error, not an AssertionError.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { SettingsDatabase } from '../lib/types/db/index.js'
import {
  DesignSystemService, SqliteDesignSystemStore, DesignSystemProposals, BrandFileStore, SqliteBrandAssetStore,
} from '../lib/types/modules/design-systems/index.js'
import { readReferences } from '../lib/types/modules/design-systems/design-references.js'
import { extractAttachment } from '../lib/types/tools/sources/attachment-extraction.js'
import { encodePng } from '../../../scripts/lib/png.mjs'

const todo = 'Revision 15 second pass'
const input = { setupId: 'import', from: { id: 'deckagent-neutral', version: 1 }, change: false, selection: { provider: 'fixture', model: 'model' } }
const empty = { theme: {}, rules: [], ruleSources: [], notUsed: [], conflicts: [], fileSources: {} }
const signal = new AbortController().signal

function need(condition, what) {
  if (!condition) throw new Error('Precondition failed: ' + what)
}

function setup(t, responses) {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const service = new DesignSystemService(new SqliteDesignSystemStore(db.db))
  const files = new BrandFileStore({ parse: ({ name, bytes }) => extractAttachment(name, bytes) })
  const sent = []
  const proposals = new DesignSystemProposals({
    runs: {
      async start(body) {
        const { tools } = await body.contributions[0].contribute()
        const response = responses[Math.min(sent.length, responses.length - 1)]
        const result = await tools.executor.execute('propose_design_system', { json: JSON.stringify(response) })
        sent.push(result.isError)
        return { requestId: `run-${sent.length}` }
      },
      get: () => ({ status: 'completed' }),
      async stop() {},
    },
    selectable: () => true, files, assets: new SqliteBrandAssetStore(db.db),
    decks: async () => [], catalog: () => service.catalog(),
  })
  async function propose(words, previousRequestId) {
    const view = await proposals.start({ ...input, words, ...(previousRequestId ? { previousRequestId } : {}) })
    need(sent.at(-1) === false, 'the fake reading is valid')
    need(view.status === 'proposed', 'the proposal has the status proposed')
    return view
  }
  return { service, files, propose }
}

async function upload(files, name, bytes) {
  return files.upload({ sessionId: 'import', name, expectedRevision: 0, signal, bytes: (async function* () { yield bytes })() })
}

const at = (files, index) => ({ file: files.readFiles('import')[index].name, location: files.readFiles('import')[index].parts[0].label })
const kind = (p, rule) => p.profile.ruleKinds[p.rules.indexOf(rule)]
```

Each test has the option `{ todo }`. `v` is the result of `propose`, and `p` is `v.proposal`. `save(p)` is `() => service.save(p, 'Brand', 0, null)`. `blocks(id)` is `p.review.blocking.some(text => text.includes(id))`. Before the main assertions, call `need` for each upload: `state === 'ready'`.

| Test name | Uploads, responses and words | Assertions |
| --- | --- | --- |
| `and does not deny the first part of a sentence` | Response `{ ...empty, rules: ['Use cards.', 'Avoid gradients.'], ruleSources: [null, null], profile: { layouts: [{ id: 'cards' }], ruleKinds: ['preferred', 'forbidden'] } }`. Words `Dùng cards và tránh gradient.` | Layout ids include `cards`. `blocks('cards')` is false. `kind(p, 'Avoid gradients.')` is `forbidden` |
| `a count limit does not forbid a layout` | Response `{ ...empty, rules: ['No more than 3 cards per slide.'], ruleSources: [null], profile: { layouts: [{ id: 'cards' }], ruleKinds: ['required'] } }`. Words `No more than 3 cards per slide.` | Layout ids include `cards`. `p.rules` includes `No more than 3 cards per slide.` |
| `nên is not the background` | Upload `brand.md` with `Text #222222. Background #F4F1EA.` Response `{ ...empty, theme: { 'color.text': '#222222', 'color.background': '#F4F1EA' }, fileSources: { 'color.text': at(files, 0), 'color.background': at(files, 0) } }`. Words `Chữ nên dùng #111111.` | `p.theme['color.text']` is `#111111`. `p.theme['color.background']` is `#F4F1EA`. `p.fileSources['color.background']` is not `undefined` |
| `a file conflict stays after an unrelated revision` | Upload `a.md` with `Accent #E4572E` and `b.md` with `Accent #2563EB`. Responses: `{ ...empty, conflicts: [{ subject: 'color.accent', values: ['#E4572E', '#2563EB'] }] }`, then `{ ...empty, profile: { components: { card: { gap: 14 } } } }`. Words `Use my brand files.`, then `Change the gap on cards only.` with the `requestId` of the first view | Precondition: the first proposal has 1 conflict. The second proposal has a conflict with `subject` `color.accent`. `assert.throws(save(p), { code: 'DESIGN_PROPOSAL_CONFLICT' })` |
| `a later turn replaces an earlier requirement` | Responses: `{ ...empty, rules: ['Always use cards.'], ruleSources: [null], profile: { layouts: [{ id: 'cards' }], ruleKinds: ['required'] } }`, then `{ ...empty, rules: ['Do not use cards.'], ruleSources: [null], profile: { layouts: [], ruleKinds: ['forbidden'] } }`. Words `Always use cards.`, then `Do not use cards.` with the first `requestId` | Layout ids do not include `cards`. `p.rules` does not include `Always use cards.` `blocks('cards')` is false. `JSON.stringify(p.notUsed)` includes `Always use cards.` |
| `a later turn replaces an earlier ban` | The same as the row above with the two turns in the opposite order, and the second response has `layouts: [{ id: 'cards' }]` | Layout ids include `cards`. `blocks('cards')` is false. `JSON.stringify(p.notUsed)` includes `Do not use cards.` |
| `a value from the model is marked as inferred` | Response `{ ...empty, theme: { 'color.accent': '#A12345' } }` without `insights`. Words `Make it modern.` | `p.review.inferred ?? []` includes `color.accent`. `p.theme['color.accent']` is `#A12345` |
| `a cited value must be at the cited location` | Upload `brand.md` with `Accent #332211`. Response `{ ...empty, theme: { 'color.accent': '#A12345' }, fileSources: { 'color.accent': at(files, 0) } }`. Words `Use the brand file.` | `p.theme['color.accent']` is not `#A12345`. `p.fileSources['color.accent']` is `undefined` |
| `a logo position needs a real location` | Upload `logo.png` with `encodePng({ width: 4, height: 4, data: Buffer.alloc(64, 200) })` and call `files.setUse('import', logo.fileId, 'logo')`. Upload `brand.md` with `Brand colours.` Response `{ ...empty, logo: { corner: 'top-right', size: 'small', from: { file: 'brand.md', location: 'p. 999' } } }`. Words `Use the brand files.` | `p.logoPlacementFrom` is not `file`. `assert.throws(save(p), { code: 'DESIGN_LOGO_PLACEMENT_MISSING' })` |
| `sample content does not enter the design` | Upload `brand.md` with `Client: Acme X7. Accent #E4572E.` Response `{ ...empty, theme: { 'color.accent': '#E4572E' }, fileSources: { 'color.accent': at(files, 0) }, rules: ['Use Acme X7 colours on every slide.'], ruleSources: [at(files, 0)], profile: { visual: { chart: 'Acme X7 style bars' }, ruleKinds: ['preferred'] } }`. Words `Use the brand file.` | `JSON.stringify({ theme: p.theme, rules: p.rules, profile: p.profile })` does not include `Acme X7`. `p.theme['color.accent']` is `#E4572E` |
| `open questions block the save` | Response `{ ...empty, notUsed: [{ text: 'Video', reason: 'Static output only.', from: null }], insights: { questions: ['Which accent colour do you use?'] } }`. Words `Make a design for my team.` | Precondition: `p.review.questions` includes `Which accent colour do you use?` `assert.throws(save(p), { code: 'DESIGN_PROPOSAL_CONFLICT' })` |
| `every distinct slide reaches the model` | No proposal. Slide `i` (0 to 9) is `{ background: null, picture: false, texts }`, where `texts` has `i + 1` boxes `{ text: 'Box ' + k, x: 0.1, y: 0.05 + 0.09 * k, width: 0.8, height: 0.06, size: 24, align: 'left', colour: '#222222' }` for `k` from 0 to `i`. Call `readReferences([], [{ name: 'deck.pptx', slides }], [])` | Precondition: `result.failed.length` is 0. `result.locations.length` is 10. The count of `result.content` items with `type === 'image'` is 10 |

- [x] **Step 2: Run the tests**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs`

Expected: exit code 0. The output contains `# todo 12` and `# fail 0`.

Write the table `Reproduction` with the columns `Test | Result`. Use this table for `Result`:

| Signal | Result |
| --- | --- |
| The line of the test starts with `not ok`, and its YAML block contains `code: 'ERR_ASSERTION'` | `reproduced` |
| The line of the test starts with `not ok`, and its YAML block contains another error | `fixture error`. STOP |
| The line of the test starts with `ok` | `not reproduced`. Add the test to the report. Do not change it |
| No row matches | Write `unknown` and add the line to the report |

- [x] **Step 3: Correct the outdated assertion**

In `e2e/design-system-save.test.mjs`, in the test `A change of a custom design system keeps its ID and name and adds 1 to the version`, change `assert.deepEqual(custom[0].rules, ['One idea per slide.'])` to `assert.deepEqual(custom[0].rules, ['One idea per slide.', 'Put the logo in the bottom-right corner.'])`. Reason: Task 130 keeps each inherited rule unless a replacement identifies it.

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && node --test --test-reporter=tap --test-name-pattern="A change of a custom design system" e2e/design-system-save.test.mjs`

Expected: exit code 0 and `# fail 0`.

- [x] **Step 4: Add the file to the suite**

In `package.json`, in the script `test:design-systems`, add `apps/host/tests/design-system-review-rules.test.mjs` directly after `apps/host/tests/design-system-creation.test.mjs`.

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 test:design-systems`

Expected: the suite baseline of Global Constraints.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
