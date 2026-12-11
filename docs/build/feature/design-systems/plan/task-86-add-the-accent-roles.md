# Task 86: Add the accent roles

Read this file to learn the steps of Task 86, which adds the theme roles `color.accent2` and `color.accent3` and keeps the themes that have 15 roles valid.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/contracts.ts` (the types `ThemeRole`, `ThemeValues`)
- `packages/presentation/design/src/index.ts` (the constant `system`, the function `validateTheme`)
- `packages/presentation/design/src/brand-reading.ts` (the function `eachRole` and its callers)
- `packages/contracts/src/brief.ts`, `packages/contracts/src/brief-validation.ts`, `packages/contracts/src/deck-design-validation.ts`, `packages/contracts/src/design-system-validation.ts` (the theme schemas and `themeRoles`)
- `packages/presentation/deck/src/brief.ts` (the theme schema)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/design/src/contracts.ts`, `packages/presentation/design/src/index.ts`, `packages/presentation/design/src/brand-reading.ts`
- Change: `packages/contracts/src/brief.ts`, `packages/contracts/src/brief-validation.ts`, `packages/contracts/src/deck-design-validation.ts`, `packages/contracts/src/design-system-validation.ts`, `packages/presentation/deck/src/brief.ts`
- Change: each test file that compares the full theme of DeckAgent Neutral or the full list of theme roles. Add the two roles with the values of the rules table. Do not change another expected value
- Change: `package.json` (the script `test:design-systems`)
- Test: `apps/host/tests/accent-roles.test.mjs`

**Interfaces:**
- Produces: `ThemeRole` has `'color.accent2' | 'color.accent3'`. `ThemeValues` has the two roles. `validateTheme(value, assets)` returns 17 roles.

**STOP when:** A test expects a theme with 15 roles. The test does not compare the theme of DeckAgent Neutral or a list of roles.

**Forbidden:** Change the value of a role that is not `color.accent2` or `color.accent3`.

## Rules

| Item | Rule |
| --- | --- |
| Order of roles | `color.accent2` and `color.accent3` come after `color.accent` in each list and each type |
| DeckAgent Neutral | `color.accent2` is `#0D9488`. `color.accent3` is `#D97706`. The version stays 1 |
| `validateTheme` | It accepts the 15 roles of Revision 10 and the two new roles. When `color.accent2` or `color.accent3` is not in the value, the result has the value of `color.accent` for it. A key that is not a role, or a role that is not there (other than the two new roles), throws `DESIGN_THEME_INVALID` |
| Zod theme schemas | In `brief-validation.ts`, `design-system-validation.ts` and `packages/presentation/deck/src/brief.ts`, the two roles are `.exactOptional()` colours. The type `ThemeValues` of `packages/contracts/src/brief.ts` has them as optional properties |
| `deck-design-validation.ts` | `themeRoles` has the two roles, so a deck theme override can set them |
| Brand reading | A proposal does not take `color.accent2` and `color.accent3` from the words or the files. Each takes the value of the start design system or deck, with the source that a kept role has now |
| Stored data | A stored design system or deck snapshot does not change. A deck snapshot with 15 roles keeps its fingerprint |
| HTML | No change in code: the `:root` rule writes each role of the theme, so it writes `--color-accent2` and `--color-accent3` |

- [ ] **Step 1: Write the failing test**

```js
/**
 * Tests: the themes have the roles color.accent2 and color.accent3, and a theme with the 15 roles of Revision 10 stays valid.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/accent-roles.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V1) and the rules table of
 * docs/build/feature/design-systems/plan/task-86-add-the-accent-roles.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { isDesignSnapshot } from '@deckagent/host-contracts'
import { builtInDesignCatalog, createDesignCatalog, resolveDesign, validateTheme } from '@deckagent/design'

const neutral = builtInDesignCatalog.designSystems[0]
const old = { ...neutral.theme, 'color.accent': '#C2410C' }
delete old['color.accent2']
delete old['color.accent3']

test('DeckAgent Neutral has the two accent roles', () => {
  assert.equal(neutral.theme['color.accent2'], '#0D9488')
  assert.equal(neutral.theme['color.accent3'], '#D97706')
})

test('A theme with 15 roles takes color.accent for the two new roles', () => {
  const theme = validateTheme(old)
  assert.equal(theme['color.accent2'], '#C2410C')
  assert.equal(theme['color.accent3'], '#C2410C')
  assert.equal(Object.keys(theme).length, 17)
})

test('A theme with an unknown key or without a Revision 10 role is not valid', () => {
  assert.throws(() => validateTheme({ ...old, 'color.accent4': '#000000' }), { code: 'DESIGN_THEME_INVALID' })
  const missing = { ...old }
  delete missing['color.border']
  assert.throws(() => validateTheme(missing), { code: 'DESIGN_THEME_INVALID' })
})

test('A stored design system and a deck snapshot with 15 roles stay valid', () => {
  const catalog = createDesignCatalog([{ id: 'ds-old', version: 1, name: 'Old', theme: old, rules: [], brandAssets: [] }])
  const snapshot = resolveDesign({ designSystem: { id: 'ds-old', version: 1 } }, catalog)
  assert.equal(snapshot.theme['color.accent3'], '#C2410C')
  const stored = { ...snapshot, theme: old }
  assert.equal(isDesignSnapshot(stored), true)
  assert.equal(isDesignSnapshot(snapshot), true)
})
```

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/accent-roles.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the rules table of this task**

Add `apps/host/tests/accent-roles.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [ ] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/accent-roles.test.mjs "packages/contracts/tests/*.test.mjs" && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:generation-publication && corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000 && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 85. Each other command exits with code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. Add the table `Changed tests` with the columns `File | Expected value that changed`.
