# Task 169: Find declared conflicts

Read this file to learn the steps of Task 169, which finds two declared theme values of two files that do not agree (FR-164).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (UC-010.A7, FR-096.c, FR-163, FR-164)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (the call of `checkCitations` in the reading turn, the two calls of `mergeConflicts` after it, and `keepDisputed`)
- `apps/host/src/modules/design-systems/design-instructions.ts` (`DesignInstruction`, `mergeConflicts`)
- `apps/host/src/modules/design-systems/brand-files.store.ts` (`BrandTextFile`)
- `apps/host/tests/design-system-review-rules.test.mjs` (`setup`, `upload`, `empty` and the test `a scoped revision keeps a global question until a global answer`)
- `apps/host/tests/fixtures/synthetic-pptx.mjs` (`syntheticTheme`, `syntheticPptx`)
- `.agents/skills/tdd/SKILL.md` (Rules of the loop)

**Files:**
- Create: `apps/host/src/modules/design-systems/color-difference.ts`
- Create: `apps/host/src/modules/design-systems/declared-conflicts.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (the reading turn after `checkCitations`)
- Change: `apps/host/src/modules/design-systems/design-instructions.ts` (`mergeConflicts`: the rule for a group of `forbid` records, and the join of the values)
- Create: `apps/host/tests/declared-conflicts.test.mjs`
- Test: `apps/host/tests/design-system-review-rules.test.mjs`
- Change: `package.json` (`test:design-systems`: add `apps/host/tests/declared-conflicts.test.mjs` after `apps/host/tests/design-system-review-rules.test.mjs`)

**Interfaces:**

```ts
// color-difference.ts
export type Lab = readonly [number, number, number]
export function hexToLab(hex: string): Lab
export function deltaE00(a: Lab, b: Lab): number
// declared-conflicts.ts
export const COLOR_TOLERANCE = 2
export function declaredConflicts(
  reading: Pick<BrandReading, 'theme' | 'fileSources'>,
  files: readonly BrandTextFile[],
  active: readonly DesignInstruction[],
): RuleConflict[]
```

- Uses: the line `Theme colours, declared: <slot> <#RRGGBB>; ...` of a PPTX or a DOCX style summary. A slot that is not declared is not in the line (FR-163).

**STOP when:** the precondition `a.pptx gives the accent` of the new test in `design-system-review-rules.test.mjs` fails. Then the Host does not accept the citation of the style summary.

**Forbidden:** find conflicts in free text. Compare a value of a file with a value of the user words. Change `keepDisputed` or the contract of `RuleConflict`. Change another rule of `mergeConflicts`.

## Decisions of this task

`hexToLab`: sRGB with the D65 white. Linearize each channel `c` (0 to 1): `c / 12.92` when `c <= 0.04045`, else `((c + 0.055) / 1.055) ** 2.4`. XYZ rows: `0.4124564 0.3575761 0.1804375`, `0.2126729 0.7151522 0.0721750`, `0.0193339 0.1191920 0.9503041`. White: `0.95047, 1, 1.08883`. Then the CIE Lab formula with `216 / 24389` and `24389 / 27`.

`deltaE00`: the CIEDE2000 formula of Sharma, Wu and Dalal (2005) with `kL = kC = kH = 1`.

`declaredConflicts`:

1. Take each `color.` key of `reading.fileSources` with a text value in `reading.theme`. In the file `fileSources[key].file`, find the colour slot of the colour line with the same hex value, upper case. No entry: skip the role. Do not check fonts: the Host rejects each font citation of a file, because a font name gives no font file.
2. Skip the role when `active` has a record with this `subject`, the scope `all` and the operator `set` or `require`. The user decided it.
3. Collect the items `{ file, value }` of the same slot from the colour line of each file of `files` that declares the slot. Put the cited file first, then the other files in the order of `files`. Leave out a value that an active record with the operator `forbid`, the scope `all` and the subject of the role or `color.any` bans.
4. The role has a conflict when two items, any pair, have `deltaE00(hexToLab(a), hexToLab(b)) > COLOR_TOLERANCE`. It gives `{ subject: key, values }` with no `scope`. `values` has the text `<#RRGGBB> (<file>, <slot>)` for each item, in the order of step 3. Leave out an item with the same hex as an earlier item. The texts name the source of each value (UC-010.A7, FR-096.c).

`mergeConflicts`: today a group of the turn without a clash answers the conflict of its key. Change two rules:

- A group in which each record has the operator `forbid` and a value does not answer a conflict. A ban of a colour does not choose a value, and the role has the base value while the conflict is open. A ban without a value, as `Never use cards.`, answers as today.
- In the join of the values of two conflicts with one key, leave out a bare `#RRGGBB` when another value starts with the same colour and ` (`. The model can report the same clash without the files.

Fonts: a declared font name is not a value of the theme, because a font needs a font file (FR-099.e). So two declared font names give no conflict. The owner approved this decision and the tolerance 2.0 on 19 December 2026.

The same slot name in two declared themes is the same role.

- [x] **Step 1: Write the failing tests**

Create `apps/host/tests/declared-conflicts.test.mjs`:

```js
// Checks the Host check of declared theme values across brand files and the CIEDE2000 colour difference.
// Environment: the built Host modules in lib/. No database and no model.
// Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/declared-conflicts.test.mjs
// Expected values: docs/UCs/design-systems.md (FR-163, FR-164, UC-010.A7), the CIEDE2000 test data of
// Sharma, Wu and Dalal (2005), and the tolerance 2.0 of the plan decision `Conflicts`.
import assert from 'node:assert/strict'
import test from 'node:test'
import { deltaE00, hexToLab } from '../lib/types/modules/design-systems/color-difference.js'
import { declaredConflicts } from '../lib/types/modules/design-systems/declared-conflicts.js'

const deck = (name, colours, fonts) => ({
  name,
  parts: [
    {
      label: 'style summary',
      text: [`Theme colours, declared: ${colours}`, `Theme fonts, declared: ${fonts}`, 'Text colours: #123456: 4'].join('\n'),
    },
  ],
})
const a = deck('a.pptx', 'dk2 #1F2A44; accent1 #0B6E4F', 'heading Georgia; body Verdana')
const at = { file: 'a.pptx', location: 'style summary' }
const reading = {
  theme: { 'color.accent': '#0B6E4F', 'font.heading': 'Georgia' },
  fileSources: { 'color.accent': at },
}

test('CIEDE2000 gives the published values', () => {
  assert.equal(deltaE00([50, 2.6772, -79.7751], [50, 0, -82.7485]).toFixed(4), '2.0425')
  assert.equal(deltaE00([50, 3.1571, -77.2803], [50, 0, -82.7485]).toFixed(4), '2.8615')
  assert.equal(deltaE00([50, 0, 0], [50, -1, 2]).toFixed(4), '2.3669')
  assert.equal(deltaE00([60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387]).toFixed(4), '1.2644')
  assert.ok(Math.abs(deltaE00(hexToLab('#0B6E4F'), hexToLab('#0B724F')) - 1.69) < 0.01)
  assert.ok(Math.abs(deltaE00(hexToLab('#0B6E4F'), hexToLab('#0B734F')) - 2.11) < 0.01)
})

test('two declared accents above the tolerance are a conflict', () => {
  const b = deck('b.pptx', 'accent1 #0B734F', 'heading Georgia; body Verdana')
  assert.deepEqual(declaredConflicts(reading, [a, b], []), [
    { subject: 'color.accent', values: ['#0B6E4F (a.pptx, accent1)', '#0B734F (b.pptx, accent1)'] },
  ])
  const near = deck('b.pptx', 'accent1 #0B724F', 'heading Georgia; body Verdana')
  assert.deepEqual(declaredConflicts(reading, [a, near], []), [])
})

test('two other files that do not agree give a conflict', () => {
  const b = deck('b.pptx', 'accent1 #0B6A4F', 'heading Georgia; body Verdana')
  const c = deck('c.pptx', 'accent1 #0B724F', 'heading Georgia; body Verdana')
  const values = ['#0B6E4F (a.pptx, accent1)', '#0B6A4F (b.pptx, accent1)', '#0B724F (c.pptx, accent1)']
  assert.deepEqual(declaredConflicts(reading, [a, b, c], []), [{ subject: 'color.accent', values }])
})

test('declared fonts give no conflict', () => {
  const other = deck('b.pptx', 'dk2 #1F2A44', 'heading Arial; body Verdana')
  const fonts = { ...reading, fileSources: { ...reading.fileSources, 'font.heading': at } }
  assert.deepEqual(declaredConflicts(fonts, [a, other], []), [])
})

test('a decided role, a banned value, a slot of one file and a value from free text give no conflict', () => {
  const b = deck('b.pptx', 'accent1 #C8553D', 'heading Georgia; body Verdana')
  const ban = { id: 'r1', turn: 1, scope: 'all', operator: 'forbid', value: '#C8553D', text: 'Never use #C8553D.', replaces: [] }
  for (const subject of ['color.accent', 'color.any'])
    assert.deepEqual(declaredConflicts(reading, [a, b], [{ ...ban, subject }]), [])
  const set = { id: 'r1', turn: 1, subject: 'color.accent', scope: 'all', operator: 'set', value: '#0B6E4F', text: 'Accent #0B6E4F.', replaces: [] }
  assert.deepEqual(declaredConflicts(reading, [a, b], [set]), [])
  const plain = deck('b.pptx', 'dk2 #000000', 'heading Georgia; body Verdana')
  assert.deepEqual(declaredConflicts(reading, [a, plain], []), [])
  const guide = { name: 'guide.md', parts: [{ label: 'lines 1-1', text: 'Accent #0B6E4F.' }] }
  const fromGuide = { ...reading, fileSources: { 'color.accent': { file: 'guide.md', location: 'lines 1-1' } } }
  assert.deepEqual(declaredConflicts(fromGuide, [guide, b], []), [])
})
```

In `apps/host/tests/design-system-review-rules.test.mjs`, add `import { syntheticPptx, syntheticTheme } from './fixtures/synthetic-pptx.mjs'` and `import { readPptxStyle } from '../lib/types/modules/design-systems/pptx-pictures.js'` when the file does not import them. Change `function setup(t, responses)` to `function setup(t, responses, readStyle)`, and make its store with `new BrandFileStore({ parse: ... }, undefined, readStyle)`. Keep the `parse` function. The other tests do not give `readStyle`, so they keep the default. Add this test after `a scoped revision keeps a global question until a global answer`:

```js
test('two brand files that declare different accents block the save until the user decides', async t => {
  const accent = {
    ...empty,
    theme: { 'color.accent': '#0B6E4F' },
    fileSources: { 'color.accent': { file: 'a.pptx', location: 'style summary' } },
    conflicts: [{ subject: 'color.accent', values: ['#0B6E4F', '#C8553D'] }],
  }
  const decided = { ...empty, theme: { 'color.accent': '#0B6E4F' } }
  const { propose, files, service } = setup(t, [accent, empty, decided], readPptxStyle)
  const slides = [{ title: { text: 'Title 1' } }]
  need((await upload(files, 'a.pptx', await syntheticPptx({ slides }))).state === 'ready', 'a.pptx is ready')
  const other = { ...syntheticTheme, colors: { ...syntheticTheme.colors, accent1: 'C8553D' } }
  need((await upload(files, 'b.pptx', await syntheticPptx({ theme: other, slides }))).state === 'ready', 'b.pptx is ready')
  const one = await propose('Use my brand files.')
  need(one.proposal.fileSources['color.accent'] !== undefined || one.proposal.conflicts.length > 0, 'a.pptx gives the accent')
  const values = ['#0B6E4F (a.pptx, accent1)', '#C8553D (b.pptx, accent1)']
  assert.deepEqual(one.proposal.conflicts, [{ subject: 'color.accent', values }])
  assert.throws(() => service.save(one.proposal, 'Brand', 0, null), { code: 'DESIGN_PROPOSAL_CONFLICT' })
  const ban = await propose('Accent is not #FF0000.', one.requestId)
  assert.deepEqual(ban.proposal.conflicts, [{ subject: 'color.accent', values }])
  const two = await propose('Accent #0B6E4F.', ban.requestId)
  assert.deepEqual(two.proposal.conflicts, [])
  assert.equal(two.proposal.theme['color.accent'], '#0B6E4F')
})

test('a later ban of a layout answers the conflict about the layout', async t => {
  const { propose } = setup(t, [empty, empty])
  const one = await propose('Always use cards. Never use cards.')
  need(one.proposal.conflicts.length === 1, 'the two rules about cards conflict')
  const two = await propose('Never use cards.', one.requestId)
  assert.deepEqual(two.proposal.conflicts, [])
  assert.deepEqual(two.proposal.review.excludedLayouts, ['cards'])
})
```

The last test passes before the change. It protects the ban without a value.

- [x] **Step 2: Run the tests and check the failures**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/declared-conflicts.test.mjs apps/host/tests/design-system-review-rules.test.mjs`
Expected: FAIL. Exit code 1. The output contains `ERR_MODULE_NOT_FOUND` and `color-difference.js`, and `not ok` for `two brand files that declare different accents block the save until the user decides`.

- [x] **Step 3: Implement the modules and the call**

Implement `color-difference.ts` and `declared-conflicts.ts` from the decisions of this task. In the reading turn of `design-systems.proposals.ts`, after `const checked = await checkCitations(...)`, compute `const found = declaredConflicts(checked, evidence, active)`. Pass `{ ...checked, conflicts: [...checked.conflicts, ...found] }` to `cleanSample` in the place of `checked`. Pass `[...parsed.conflicts, ...found]` in the place of `parsed.conflicts` to the call of `mergeConflicts` that feeds `decidedInstructions` in that turn.

- [x] **Step 4: Run the tests and the checks**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/declared-conflicts.test.mjs apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-system-creation.test.mjs apps/host/tests/pptx-inheritance.test.mjs`
Expected: PASS. Exit code 0 and `# fail 0`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 test:design-systems`
Expected: exit code 0, or only failures that obey the suite baseline of the README.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
