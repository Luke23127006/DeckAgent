# Task 24: Add the brand reading and the name rules

Read this file to learn the steps of Task 24, which adds the brand reading and the name rules to `@deckagent/design`.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `.agents/skills/codebase-design/SKILL.md`
- `packages/presentation/design/src/contracts.ts`
- `packages/presentation/design/src/index.ts` (the functions `validateTheme`, `validDesignSystem`, `isRecord`, `only` and `text`, and the exports at the top)
- `packages/presentation/design/tests/design-catalog.test.mjs` (the header comment and the imports)

**Files:**
- Create: `packages/presentation/design/src/brand-reading.ts`
- Change: `packages/presentation/design/src/contracts.ts` (new types)
- Change: `packages/presentation/design/src/index.ts` (exports only)
- Test: `packages/presentation/design/tests/brand-reading.test.mjs`
- Change: `package.json` (the script `test:design-systems`)

**Interfaces:**
- Uses: `DesignSystem`, `ThemeValues` and `DesignError` of `packages/presentation/design/src/contracts.ts`.
- Produces, in `contracts.ts`, exported from `index.ts`:
  - `type ThemeRole = keyof ThemeValues`
  - `type ThemeValueSource = 'kept' | 'words'`
  - `type NotUsedRule = { readonly kind: 'font'; readonly role: 'font.heading' | 'font.body'; readonly value: string } | { readonly kind: 'other'; readonly text: string; readonly reason: string }`
  - `interface RuleConflict { readonly subject: string; readonly values: readonly string[] }`
  - `interface BrandReading { readonly theme: ThemeValues; readonly sources: Readonly<Record<ThemeRole, ThemeValueSource>>; readonly rules: readonly string[]; readonly notUsed: readonly NotUsedRule[]; readonly conflicts: readonly RuleConflict[] }`
- Produces, in `brand-reading.ts`, exported from `index.ts`:
  - `applyBrandReading(from: DesignSystem, reading: unknown): BrandReading`
  - `normalizeDesignSystemName(value: unknown): string`
  - `sameDesignSystemName(a: string, b: string): boolean`

**STOP when:** Task protocol only.

**Forbidden:** Do not change `validateTheme` or `validDesignSystem`.

- [x] **Step 1: Write the failing test**

Create `packages/presentation/design/tests/brand-reading.test.mjs`:

```js
/**
 * Tests: the brand reading and the name rules of `@deckagent/design`.
 * Environment: the built package in `lib/`. No fake. The package has no I/O.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/brand-reading.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V1, FR-096.b, FR-096.c, FR-097, FR-097.f, FR-097.g)
 * and the Decisions of docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyBrandReading,
  builtInDesignCatalog,
  DesignError,
  normalizeDesignSystemName,
  sameDesignSystemName,
} from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]
const invalid = code => error => error instanceof DesignError && error.code === code

test('A reading sets only the roles of the words, keeps each other value and names the fonts that are not used', () => {
  const result = applyBrandReading(neutral, {
    theme: {
      'color.accent': '#f26b1d',
      'type.lineHeight': 1.4,
      'font.heading': 'Bahnschrift SemiBold',
      'font.body': 'system-ui, sans-serif',
    },
    rules: ['One idea per slide.'],
    notUsed: [{ text: 'Animate each chart.', reason: 'Slides have no motion.' }],
    conflicts: [],
  })
  assert.equal(result.theme['color.accent'], '#F26B1D')
  assert.equal(result.theme['type.lineHeight'], 1.4)
  assert.equal(result.theme['color.background'], '#FFFFFF')
  assert.equal(result.theme['font.heading'], 'system-ui, sans-serif')
  assert.deepEqual(result.sources, {
    'color.background': 'kept',
    'color.surface': 'kept',
    'color.text': 'kept',
    'color.muted': 'kept',
    'color.accent': 'words',
    'color.onAccent': 'kept',
    'color.border': 'kept',
    'font.heading': 'kept',
    'font.body': 'words',
    'type.display': 'kept',
    'type.heading': 'kept',
    'type.body': 'kept',
    'type.caption': 'kept',
    'space.unit': 'kept',
    'type.lineHeight': 'words',
  })
  assert.deepEqual(result.rules, ['One idea per slide.'])
  assert.deepEqual(result.notUsed, [
    { kind: 'other', text: 'Animate each chart.', reason: 'Slides have no motion.' },
    { kind: 'font', role: 'font.heading', value: 'Bahnschrift SemiBold' },
  ])
  assert.deepEqual(result.conflicts, [])
  assert.equal(neutral.theme['color.accent'], '#2563EB')
})

test('A reading keeps each conflict and does not choose a value', () => {
  const result = applyBrandReading(neutral, {
    theme: {},
    rules: [],
    notUsed: [],
    conflicts: [{ subject: 'color.accent', values: ['#F26B1D', '#E4572E'] }],
  })
  assert.deepEqual(result.conflicts, [{ subject: 'color.accent', values: ['#F26B1D', '#E4572E'] }])
  assert.equal(result.theme['color.accent'], '#2563EB')
  assert.equal(result.sources['color.accent'], 'kept')
})

test('A reading with an unknown role, a bad value or a missing key is refused', () => {
  const valid = { theme: {}, rules: [], notUsed: [], conflicts: [] }
  for (const reading of [
    { ...valid, theme: { 'color.brand': '#F26B1D' } },
    { ...valid, theme: { 'color.accent': 'orange' } },
    { ...valid, theme: { 'type.body': 0 } },
    { ...valid, theme: { 'font.body': '' } },
    { ...valid, rules: [' '] },
    { ...valid, notUsed: [{ text: 'Animate each chart.' }] },
    { ...valid, conflicts: [{ subject: 'color.accent', values: ['#F26B1D'] }] },
    { theme: {}, rules: [], notUsed: [] },
    { ...valid, extra: true },
    null,
  ])
    assert.throws(() => applyBrandReading(neutral, reading), invalid('DESIGN_READING_INVALID'))
})

test('Two names are the same name after trim, white space, NFC and lower case', () => {
  assert.equal(sameDesignSystemName('Acme Brand', '  acme   BRAND '), true)
  assert.equal(sameDesignSystemName('Café', 'café'), true)
  assert.equal(sameDesignSystemName('Acme', 'Acme 2'), false)
  assert.equal(normalizeDesignSystemName('  Acme \t  Brand  '), 'Acme Brand')
  assert.equal(normalizeDesignSystemName('a'.repeat(200)), 'a'.repeat(200))
  for (const name of ['', '   ', 'a'.repeat(201), 42])
    assert.throws(() => normalizeDesignSystemName(name), invalid('DESIGN_SYSTEM_NAME_INVALID'))
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/brand-reading.test.mjs`
Expected: FAIL. The output contains `does not provide an export named 'applyBrandReading'`.

- [x] **Step 3: Implement the types and `brand-reading.ts`**

Add the types of `Interfaces` to `contracts.ts`. Implement the three functions with these rules:

- `applyBrandReading`: `reading` is an object with exactly the keys `theme`, `rules`, `notUsed` and `conflicts`. `theme` is an object whose keys are roles of `from.theme`. A color role has a value that matches `/^#[0-9a-f]{6}$/i`. A font role has a string of 1 to 200 characters after trim. Each other role has a finite number larger than 0. `rules` is an array of strings. `notUsed` is an array of objects with exactly the string keys `text` and `reason`. `conflicts` is an array of objects with exactly the keys `subject` (a string) and `values` (an array of two or more strings). Each string of `rules`, `notUsed` and `conflicts` is not empty after trim, and the result keeps it trimmed. Each other input throws `new DesignError('DESIGN_READING_INVALID')`.
- The theme of the result starts from a copy of `from.theme`. A color of the reading replaces the role in upper case, with the source `words`. A font of the reading replaces the role only when it is `system-ui, sans-serif`, with the source `words`. Else the role stays with the source `kept`, and `notUsed` gets `{ kind: 'font', role, value }`. A number of the reading replaces the role with the source `words`. Each role that the reading does not set has the source `kept`.
- `notUsed` of the result: first each item of the reading as `{ kind: 'other', text, reason }`, in order. Then the font items, `font.heading` before `font.body`.
- `normalizeDesignSystemName`: a string, trimmed, each run of white space (`/\s+/g`) changed to one space, and `normalize('NFC')`. A result with 0 characters or more than 200 characters (count `[...name].length`) throws `new DesignError('DESIGN_SYSTEM_NAME_INVALID')`. A value that is not a string throws the same error.
- `sameDesignSystemName(a, b)`: `true` when the names are equal after trim, one space for each run of white space, `normalize('NFC')` and `toLowerCase()`. It does not check the length.

Add the new types and functions to the exports of `index.ts`. Add `packages/presentation/design/tests/brand-reading.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/brand-reading.test.mjs packages/presentation/design/tests/design-catalog.test.mjs`
Expected: PASS. The output contains `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
