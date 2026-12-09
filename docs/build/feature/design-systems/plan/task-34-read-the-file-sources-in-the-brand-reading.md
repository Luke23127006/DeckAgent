# Task 34: Read the file sources in the brand reading

Read this file to learn the steps of Task 34, which makes `applyBrandReading` of `@deckagent/design` read the file source of each value and each rule.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `packages/presentation/design/src/brand-reading.ts` (the function `applyBrandReading`)
- `packages/presentation/design/src/contracts.ts` (the types `ThemeValueSource`, `NotUsedRule`, `BrandReading`)
- `packages/presentation/design/src/index.ts` (the exports of the types of `contracts.ts`)
- `packages/presentation/design/tests/brand-reading.test.mjs`

**Files:**
- Change: `packages/presentation/design/src/contracts.ts`
- Change: `packages/presentation/design/src/brand-reading.ts`
- Change: `packages/presentation/design/src/index.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (the call of `applyBrandReading` in the method `start`)
- Test: `packages/presentation/design/tests/brand-reading.test.mjs`

**Interfaces:**
- Produces in `contracts.ts`: `export interface BrandSource { readonly file: string; readonly location: string }`. `ThemeValueSource` is `'kept' | 'words' | 'file'`. `NotUsedRule` item `kind: 'other'` gets `readonly from: BrandSource | null`. `BrandReading` gets `readonly fileSources: Readonly<Partial<Record<ThemeRole, BrandSource>>>` and `readonly ruleSources: readonly (BrandSource | null)[]`. Export the type `BrandSource` from `index.ts`.
- Changes: `applyBrandReading(from: DesignSystem, reading: unknown, files: readonly string[]): BrandReading`. `files` is the list of names of the read brand files of the setup.

Rules of the new `applyBrandReading`. A failure is `throw new DesignError('DESIGN_READING_INVALID')`:

| Input | Result |
| --- | --- |
| The keys of `reading` are not exactly `theme`, `rules`, `notUsed`, `conflicts`, `fileSources`, `ruleSources` | Failure |
| An item of `notUsed` has keys that are not exactly `text`, `reason`, `from` | Failure |
| A source (`from`, an item of `ruleSources`, a value of `fileSources`) is not `null` or an object with exactly the keys `file` and `location` | Failure. `null` is valid only for `from` and for an item of `ruleSources` |
| `file` of a source is not a string that is in `files` (compare the strings exactly) | Failure |
| `location` of a source is empty after trim, or has more than 100 characters | Failure. The result keeps the trimmed text |
| `ruleSources` has a length that is not the length of `rules` | Failure |
| A key of `fileSources` is not a key of `reading.theme` | Failure |
| A key of `fileSources` is a font role whose value goes to `notUsed` (not the system font) | Drop the entry. No failure |
| A key of `fileSources` is a role that the theme sets | `sources[role]` is `'file'` and `fileSources[role]` is the source |
| A role that the theme sets and `fileSources` does not name | `sources[role]` is `'words'` |
| A role that the theme does not set | `sources[role]` is `'kept'` |

**STOP when:** Task protocol, and also: `corepack pnpm@11.28.5 build` gives an exit code that is not 0 after Step 3. Do not run `test:design-systems` in this task: the e2e tests change in Task 36.

**Forbidden:** Do not change `apps/web/` or `packages/contracts/`. Change `apps/host/` only as Step 3 says.

- [x] **Step 1: Write the failing tests**

In `brand-reading.test.mjs`, change each call `applyBrandReading(neutral, reading)` so that it passes `['brand.pdf', 'colors.md']` as the third argument. Change each `reading` object of the file: add `fileSources: {}`, add `ruleSources` with one `null` for each item of `rules`, and add `from: null` to each item of `notUsed`. Change each expected `notUsed` item of kind `other` to include `from: null`. Then add these tests:

```js
const files = ['brand.pdf', 'colors.md']
const base = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {}, ruleSources: [] }
const invalid = code => error => error instanceof DesignError && error.code === code

test('A reading names the file and the location of each value, rule and not used rule that a file gives', () => {
  const result = applyBrandReading(neutral, {
    theme: { 'color.accent': '#f26b1d', 'color.text': '#111111', 'font.heading': 'Bahnschrift SemiBold' },
    rules: ['Use one idea per slide.', 'Titles have at most 8 words.'],
    notUsed: [{ text: 'Animate each chart.', reason: 'Slides have no motion.', from: { file: 'brand.pdf', location: ' p. 9 ' } }],
    conflicts: [],
    fileSources: {
      'color.accent': { file: 'brand.pdf', location: 'p. 3' },
      'font.heading': { file: 'brand.pdf', location: 'p. 5' },
    },
    ruleSources: [null, { file: 'colors.md', location: 'lines 4-6' }],
  }, files)
  assert.equal(result.sources['color.accent'], 'file')
  assert.equal(result.sources['color.text'], 'words')
  assert.equal(result.sources['color.background'], 'kept')
  assert.deepEqual(result.fileSources, { 'color.accent': { file: 'brand.pdf', location: 'p. 3' } })
  assert.deepEqual(result.ruleSources, [null, { file: 'colors.md', location: 'lines 4-6' }])
  assert.deepEqual(result.notUsed[0], {
    kind: 'other',
    text: 'Animate each chart.',
    reason: 'Slides have no motion.',
    from: { file: 'brand.pdf', location: 'p. 9' },
  })
  assert.equal(result.notUsed[1].kind, 'font')
})

test('A reading with a file that the setup does not have is invalid', () => {
  const source = { file: 'other.pdf', location: 'p. 1' }
  for (const reading of [
    { ...base, theme: { 'color.accent': '#F26B1D' }, fileSources: { 'color.accent': source } },
    { ...base, rules: ['A rule.'], ruleSources: [source] },
    { ...base, notUsed: [{ text: 'A rule.', reason: 'A reason.', from: source }] },
  ])
    assert.throws(() => applyBrandReading(neutral, reading, files), invalid('DESIGN_READING_INVALID'))
})

test('A reading with a wrong source shape is invalid', () => {
  const ok = { file: 'brand.pdf', location: 'p. 1' }
  for (const reading of [
    { theme: {}, rules: [], notUsed: [], conflicts: [] },
    { ...base, rules: ['A rule.'], ruleSources: [] },
    { ...base, rules: ['A rule.'], ruleSources: [{ file: 'brand.pdf' }] },
    { ...base, rules: ['A rule.'], ruleSources: [{ ...ok, location: '  ' }] },
    { ...base, rules: ['A rule.'], ruleSources: [{ ...ok, location: 'x'.repeat(101) }] },
    { ...base, fileSources: { 'color.accent': ok } },
    { ...base, fileSources: { 'color.accent': null }, theme: { 'color.accent': '#F26B1D' } },
    { ...base, notUsed: [{ text: 'A rule.', reason: 'A reason.' }] },
  ])
    assert.throws(() => applyBrandReading(neutral, reading, files), invalid('DESIGN_READING_INVALID'))
})
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 exec tsc -b packages/presentation/design && node scripts/build-workspace.mjs && node --test packages/presentation/design/tests/brand-reading.test.mjs`
Expected: FAIL. The output contains `fileSources`.

- [x] **Step 3: Implement the rules in `brand-reading.ts`**

Follow the table of `Interfaces`. In `design-systems.proposals.ts`, change the call to `applyBrandReading(from, decodeToolJson(args), [])`. Task 36 replaces the empty list. Add the helper `source(value: unknown, files: readonly string[]): BrandSource` (exact keys, `trimmed` location of at most 100 characters, `file` in `files`) and use it for `from`, `ruleSources` and `fileSources`. Keep the existing helpers and the existing rules about the theme, the fonts, the conflicts and the limit of the name.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/brand-reading.test.mjs`
Expected: PASS. The output contains `ℹ fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. In the report, write the sentence `the e2e tests of the design systems fail until Task 36` under `What the commands do not prove`.
