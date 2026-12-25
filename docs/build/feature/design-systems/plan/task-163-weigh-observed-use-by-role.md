# Task 163: Weigh observed use by role

Read this file to weigh observed colours and report near ties.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (FR-163 to FR-168)
- `packages/presentation/design/src/contracts.ts` (`PptxShape`, `PptxSlideFacts` and `PptxSlideText`)
- In `apps/host/src/modules/design-systems/`: `pptx-pictures.ts` (`relationships`, `partNames`, `readPptxStyle`), `brand-files.store.ts` (`PptxSample`, `upload`), `design-systems.proposals.ts` (`start`, `isUniqueName`, `withCharacteristic`, `view`), `design-review.ts` (`preferWords`, `reviewProposal`, `mergeQuestions`), `design-evidence.ts` (`attributeTheme`, `containsLiteral`), `design-instructions.ts` (`mergeConflicts`, `namedRoles`, `questionTopics`), `design-systems.prompts.ts` (`designSystemReadingInstructions`)
- `apps/host/tests/fixtures/sample-pptx.mjs` (`samplePptx`), `apps/host/tests/design-system-creation.test.mjs` (`createProposals`, `reading`, `input`, `system`)
- In `docs/conventions/`: `code.md` (TypeScript and Validation), `project-structure.md` (Dependency rules), `testware.md`
- In `.agents/skills/`: `tdd/SKILL.md` (Rules of the loop), `asd-ste100/SKILL.md` (Core Rewrite Rules)

**Files:**
- Create: `apps/host/src/modules/design-systems/observed-colours.ts`
- Change in the same folder: `pptx-pictures.ts` (`PptxStyle`, `readPptxStyle`), `brand-files.store.ts` (`PptxSample`, `upload`), `design-systems.proposals.ts` (`HeldProposal`, `start`, `view`), `design-systems.prompts.ts` (`designSystemReadingInstructions`)
- Test: `apps/host/tests/design-system-creation.test.mjs`

**Interfaces:**
- Produces: in `pptx-pictures.ts` export `type PptxLayout = { readonly part: string; readonly slides: readonly number[] }`. Add `readonly layouts?: readonly PptxLayout[]` to `PptxStyle` and `PptxSample`. Add `readonly shapes: readonly PptxShape[]` to `PptxSample`.
- Use `sortedSamples` from `sample-layouts.ts`. Export from `observed-colours.ts`.

```ts
export type ObservedRole = 'background' | 'surface' | 'accent' | 'heading' | 'body'
export type Observation = { role: ObservedRole; value: string; weight: number; clusters: number; file: string; hash: string; slide: number }
export function observedColours(samples: readonly PptxSample[]): Observation[]
type Rows = readonly Observation[]
type Parts = readonly BrandTextFile[]
type Active = readonly DesignInstruction[]
export function applyObserved(base: DesignSystem, reading: BrandReading, rows: Rows, parts: Parts, active: Active, words: string): BrandReading
export function withoutObservedQuestions(questions: readonly string[], rows: Rows, parts: Parts, active: Active): string[]
export function observedCharacteristics(rows: Rows, active: Active): Characteristic[]
type Draft = Pick<DesignSystemProposal, 'theme' | 'sources' | 'fileSources'>
export function observedMethods(rows: Rows, proposal: Draft): Partial<Record<'color.accent' | 'color.accent2' | 'color.accent3' | 'color.text', string>>
export function separateAccents(prior: BrandReading, reading: BrandReading, rows: Rows, active: Active): BrandReading
export function observedWarnings(rows: Rows, proposal: Draft, active: Active): string[]
```

**STOP when:** Task protocol only.

**Forbidden:** Change `PptxSlideText`, inherit fills or backgrounds, infer a font from text length or change the checks before save. Add non-ASCII literals or comments to source code. Use `\uXXXX` for non-ASCII data.

- [x] **Step 1: Write the failing test**

Cite FR-165, FR-166, Step 3 and `packages/presentation/design/src/theme.ts` in the header. Append this test.

```js
test('a near tie of observed accents does not block the save', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const ds = system(db.db)
  const box = (y, text, color) => ['rect', 1219200, y, 9144000, 685800, null, { text, color, font: 'Arial', size: 1800 }]
  const mark = (x, width, color) => ['rect', x, 5000000, width, 685800, color]
  const row = (accent, body, color) => [
    ['rect', 0, 0, 12192000, 6858000, 'FAFAFA'],
    ['roundRect', 1219200, 2057400, 6096000, 2057400, 'EAF0F5'],
    box(342900, 'Title', '123456'), box(2743200, body, color), accent,
  ]
  const first = row(mark(0, 1828800, 'CC3300'), 'An extended paragraph', '222222')
  const second = row(mark(0, 1219200, '0066CC'), 'Word', '333333')
  const copy = row(mark(60960, 1219200, '0066CC'), 'Different and much longer copy on the same layout', '333333')
  async function read(slideShapes, response = reading, words = '', photo = false) {
    const files = new BrandFileStore({ parse: ({ name, bytes, brandFile }) => extractAttachment(name, bytes, { brandFile }) }, readPptxPictures, readPptxStyle)
    const data = await samplePptx({ logo: Uint8Array.of(1), other: Uint8Array.of(2),
      slides: slideShapes.map(() => photo ? [['logo',0,0,12192000,6858000]] : []), slideShapes })
    await files.upload({ sessionId: 'import', name: 'roles.pptx', expectedRevision: 0,
      bytes: (async function* () { yield data })(), signal: new AbortController().signal })
    const runs = createProposals(db.db, ds, files, response)
    return decodeDesignSystemProposalView(await runs.start({ ...input, words })).proposal
  }
  const clash = { subject: 'color.accent', values: ['#CC3300', '#0066CC'] }
  const insights = { questions: ['Accent #cc3300 or #0066CC?'] }
  const p = await read([first, second, copy], { ...reading, conflicts: [clash], insights })
  assert.equal(p.theme['color.accent'], '#CC3300', 'OBSERVED_ACCENT_MISSING')
  assert.equal(p.theme['color.text'], '#222222')
  assert.deepEqual(p.fileSources['color.accent'], { file: 'roles.pptx', location: 'slide 1' })
  assert.equal(p.review.methods['color.accent'], 'pptx.observed.slides')
  const items = p.profile.characteristics.items.filter(i => i.key.startsWith('color.observed-'))
  assert.deepEqual(items.map(i => [i.key, i.value]), [
    ['color.observed-background', '#FAFAFA'], ['color.observed-surface', '#EAF0F5'],
    ['color.observed-accent', '#CC3300'], ['color.observed-heading', '#123456'], ['color.observed-body', '#222222'],
  ])
  assert.deepEqual(items.slice(1, 4).map(i => i.provenance.method), ['area', 'slides', 'characters'].map(m => 'pptx.observed.' + m))
  assert.ok(p.review.warnings.includes('Observed accent colors are close. Review #CC3300 and #0066CC.'))
  assert.deepEqual([p.conflicts, p.review.questions, p.review.blocking], [[], [], []])
  assert.equal(ds.save(p, 'Observed', 0, null).saved.version, 1)
  const keep = ['Surface #CC3300 or #0066CC?', 'Accent #CC3300?', 'Accent 2 #CC3300 or #0066CC?', 'Accent on cover #CC3300 or #0066CC?']
  const mixed = await read([first, second], { ...reading, insights: { questions: [...keep, ...insights.questions] } })
  assert.deepEqual(mixed.review.questions, keep)
  const ban = hex => read([first, second], reading, 'Accent is not ' + hex + '.')
  const blue = await ban('#CC3300')
  assert.equal(blue.theme['color.accent'], '#0066CC')
  for (const draft of [blue, await ban('#0066CC')])
    assert.ok(!draft.review.warnings.some(w => w.startsWith('Observed accent')))
  const below = await read([first, [mark(0, 1828800, 'CC3300')], second])
  assert.deepEqual(below.review.warnings.filter(w => w.startsWith('Observed accent')), [])
  const accent = d => [d.theme['color.accent'], d.sources['color.accent']]
  const weak = await read([[mark(0, 1219200, 'EEEEEE')]], { ...reading, theme: { 'color.accent': '#123456' } })
  assert.deepEqual(accent(weak), ['#2563EB', 'kept'])
  const photo = await read([first], reading, '', true)
  assert.equal(photo.sources['color.text'], 'kept')
  assert.equal(photo.theme['color.accent'], '#CC3300')
  const user = await read([first, second], { ...reading, theme: { 'color.accent': '#884422' } }, 'Use accent #884422.')
  assert.deepEqual(accent(user), ['#884422', 'words'])
})
```

Add these cases to the end of the same test. `S` is the citation of `style summary`.

| Slides and model value | Expected |
| --- | --- |
| `first`, `second`. Accent `#0066CC` and accent2 `#CC3300`, both from `S` | Accent `#CC3300`, accent2 `#0066CC` from `slide 2` |
| `mark(0, 6096000, 'F2DC1E')`, `first`, `mark(0, 1828800, 'CC3300')` | Accent `#CC3300` |
| `first`. Accent `#884422`. Words `Make the accent warmer.`, then `Use the colors of my deck.` | `#884422` with `inferred`, then `#CC3300` |
| A full shape `101820` and a body text `FFFFFF` | Text `kept`, no blocker, observed body `#FFFFFF` |
| Title `0B6E4F`, body `222222`, no mark. Accent `#0B6E4F` from `S` | Accent `#0B6E4F` from `S` |

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^a near tie of observed accents' apps/host/tests/design-system-creation.test.mjs`
Expected: FAIL. The test runs. Exit code 1, `# fail 1` and `OBSERVED_ACCENT_MISSING`.

- [x] **Step 3: Implement `observedColours` and keep layout identities**

- In `readPptxStyle` list all normalized `ppt/slideLayouts/*.xml` paths in UTF-16 order, including unused layouts. Omit empty `layouts`. Assign slides by one-based presentation order only for one internal `/slideLayout` relationship to an existing part. Transfer `layouts` and `shapes` in `upload`.
- In `start` pass `sortedSamples` with `isUniqueName(files, sample.name)` to `observedColours`. Skip repeated hashes. Keep the first slide per cluster per file, including singletons.
- Cluster by layout path, background, text boxes and slide shapes. Sort both lists by colour, kind, x, y, width and height. Keep duplicates. Ignore words, font sizes, fonts and alignment.
- Match the first member by list lengths, kinds and colours. Allow `0.01` per coordinate or dimension.
- Use only `part: 'slide'` with matching `index`. Exclude pictures, charts and tables. When `slide.picture` is true, exclude text colours (FR-099.i). Keep shapes. Clip before clustering. Ignore empty boxes and missing colours.

Use the first match. Set `A = Math.round(width * height * 1000000)` per clipped box.

| Signal | Action |
| --- | --- |
| Direct solid slide background | Give `background` weight 1000000. |
| Shape with `A >= 900000` | Give `background` weight `A`. |
| Shape with `100000 <= A < 900000` | Give `surface` weight `A`. |
| Smaller shape with `A >= 1000` and `max(R,G,B) - min(R,G,B) >= 32` | Give `accent` weight `A`. This excludes specks and near greys. |
| The first text box in y then x order that has `y < 0.25` and `width >= 0.4` | Give `heading` one vote per nonspace Unicode code point. This excludes corner labels. |
| Other text box | Give `body` one vote per nonspace Unicode code point. |
| Other fill or empty text | Give no vote. |
| No row matches | Add the item to the report. Do not change it. |

Sum weights per role and upper-case hex value. Count distinct contributing clusters per value. Keep the first contributing file, hash and slide. The strength of `accent` is its clusters, and the strength of another role is its weight. Sort by role in table order, then descending strength, weight and clusters, then ascending hex.

- [x] **Step 4: Implement `applyObserved` and `observedWarnings`**

In `designSystemReadingInstructions`, replace the sentence that starts with `Take theme values from it like from other text:`. Use the text in `Later change` of the report. Keep the other rules.

- Store `HeldProposal.observed` at first `start` and reuse it on revisions. On a first reading with samples call `applyObserved` between `attributeTheme` and `withBrandAssets`. Pass `evidence`, `active` and `userText`.
- Map accent to `color.accent` and body to `color.text`. Keep the other roles in characteristics only.
- Before ranking, exclude colours with a global `forbid` record for the role or `color.any`. A close colour has 2/3 of the first strength or more.
- Protect a role with the source `words` or a global record that is not `forbid` or `limit`. Protect it also when a cited text or declared line has its value. Protect a value of the model when a guideline has a close colour. A guideline is a non-PPTX part, except a PDF `style summary`. In a PPTX it is only a `Theme colours, declared: ` line.
- Remove a global conflict of an unprotected role when all its values are bare observed colours of the role. Do the same for a new question with two or more such colours, no scope and only the subjects of the role. Keep all others.
- For an unprotected role without conflicts use the leader. Set `file` and `slide N`. For a role that the model omits, and for a value that the words ask for, use `Correction of older defects` of the report.
- Give `color.accent2` and `color.accent3` the declared theme colour of their slot, else the next free accent of the slides by strength, with `file` and `slide N`. A role that the user or a guideline decides stays. A colour is free when no other accent and not the text has it, and the user does not forbid it. `Later change` of the report gives the other steps.
- Put each displaced file colour in `notUsed` with `Replaced by observed use.` Remove used colours from its lists of colours.
- On a later turn, `separateAccents` gives a free colour to an accent when the turn gives its colour to another accent or to the text.
- Do not use a body colour that makes a contrast failure on `color.background` or `color.surface`. A dark sample must not block the save.
- Without votes keep a checked citation. Restore the base with `kept` for an `inferred` value.
- After the aspect ratio merge the characteristics, up to 500 items. Use kind `observed` and scope `all`. The method is `pptx.observed.slides` for the accent, `pptx.observed.characters` for text and `pptx.observed.area` for other fills.
- In `view` set the observed methods for matching citations and values. Then append in role order `Observed <role> colors are close. Review <a>, <b> and <c>.` with each close colour. Omit accent and body with another source. Omit background and surface from words. Add no blocker.

- [x] **Step 5: Run the tests and the checks with the `TEMP` and `TMP` of Step 2**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-creation.test.mjs apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/pptx-styles.test.mjs e2e/design-system-frame.test.mjs`
Expected: PASS. Exit code 0 and `# fail 0`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 test:design-systems`
Expected: exit code 0, or only failures that meet the suite baseline in Global Constraints. Record each retry.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
