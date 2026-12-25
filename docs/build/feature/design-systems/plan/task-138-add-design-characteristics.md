# Task 138: Add design characteristics

Read this file to add the characteristic profile with per-value provenance (BR-017.V14, FR-168) to the design system.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/contracts.ts` (the interface `DesignProfile`)
- `packages/presentation/design/src/profile.ts` (the function `valid`)
- `packages/contracts/src/design-system-validation.ts` (the schema `designProfileSchema`, the function `decodeDesignGuidance`)
- `apps/host/src/modules/design-systems/design-profile.ts` (the function `proposalProfile`)
- `docs/UCs/design-systems.md` (the rows `BR-017.V14`, `FR-168`)
- `docs/conventions/testware.md`
- `.agents/skills/tdd/SKILL.md`
- `.agents/skills/codebase-design/SKILL.md`

**Files:**
- Create: `packages/presentation/design/src/characteristics.ts`
- Change: `packages/presentation/design/src/contracts.ts` (the interface `DesignProfile`)
- Change: `packages/presentation/design/src/profile.ts` (the function `valid`)
- Change: `packages/presentation/design/src/index.ts` (exports)
- Change: `packages/contracts/src/design-system-validation.ts` (`designProfileSchema`, `decodeDesignGuidance`)
- Change: `packages/contracts/src/design-systems.ts` (the interface `DesignProfile`)
- Change: `apps/host/src/modules/design-systems/design-profile.ts` (the function `proposalProfile`)
- Create: `apps/host/tests/design-characteristics.test.mjs`
- Change: `package.json` (the script `test:design-systems`)

**Interfaces:**
- Uses: `createDesignCatalog`, `builtInDesignCatalog` from `@deckagent/design`. `decodeDesignGuidance` and `decodeDesignSystemList` from `@deckagent/host-contracts`. `proposalProfile(from, rules, guidance, slides)` from `apps/host/lib/types/modules/design-systems/design-profile.js`.
- Produces, in `characteristics.ts`, exported from `index.ts`:

```ts
export const characteristicGroups = ['type', 'color', 'geometry', 'layout', 'table', 'chart', 'card', 'callout', 'image', 'icon', 'logo', 'chrome', 'voice'] as const
export type EvidenceKind = 'user' | 'guideline' | 'declared' | 'observed' | 'screenshot' | 'logo' | 'base'
export interface Provenance {
  readonly kind: EvidenceKind
  readonly file: string | null // 1 to 255 characters
  readonly locator: string | null // 1 to 100 characters
  readonly method: string // 1 to 100 characters, for example 'ooxml.theme' or 'user.words'
  readonly scope: string // 1 to 100 characters, for example 'all' or 'cover'
  readonly hash: string | null // 64 lowercase hex characters (SHA-256 of the file)
}
export interface Characteristic {
  readonly key: string // /^(type|color|...|voice)(\.[a-z0-9-]{1,40}){1,4}$/ with the 13 groups
  readonly status: 'known' | 'unknown' | 'unsupported' | 'unmapped'
  readonly value: string | number | boolean | null // string 1 to 200 characters, finite number
  readonly provenance: Provenance | null
}
export interface DesignCharacteristics { readonly version: 1; readonly items: readonly Characteristic[] } // 0 to 500 items, unique keys
export interface EvidenceItem extends Provenance { readonly id: string; readonly key: string; readonly value: string | number | boolean; readonly weight: number }
export function readCharacteristics(value: unknown): DesignCharacteristics | null
```

- `DesignProfile` in both packages gets `readonly characteristics?: DesignCharacteristics`. The Host contracts package declares its own copy of the types. Rules: status `known` needs a value that is not `null` and a provenance that is not `null`. The other statuses need `value: null`. `readCharacteristics` returns `null` for each other input.
- `designProfileSchema` gets `characteristics` with the same rules, as `exactOptional()`. `decodeDesignGuidance` returns `null` when its input has the key `characteristics`, because the model does not give provenance (FR-168).
- `proposalProfile` copies `from.profile.characteristics` into its result when it is present.

**STOP when:** Task protocol only.

**Forbidden:** Add a producer of `EvidenceItem`. Change the theme roles of `BR-017.V1`.

- [x] **Step 1: Write the failing tests**

Create `apps/host/tests/design-characteristics.test.mjs`:

```js
/**
 * Checks the characteristic profile of a design system: decoding, per-value provenance and the copy to a new version.
 * Environment: the built packages `@deckagent/design`, `@deckagent/host-contracts` and the built Host module in lib/. No fake. No I/O.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/design-characteristics.test.mjs
 * Expected values: docs/UCs/design-systems.md (BR-017.V14, FR-168).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, readCharacteristics } from '@deckagent/design'
import { decodeDesignGuidance, decodeDesignSystemList } from '@deckagent/host-contracts'
import { proposalProfile } from '../lib/types/modules/design-systems/design-profile.js'

const hash = 'a'.repeat(64)
const provenance = { kind: 'guideline', file: 'brand.pdf', locator: 'p. 4', method: 'pdf.text', scope: 'all', hash }
const characteristics = {
  version: 1,
  items: [
    { key: 'type.title.size', status: 'known', value: 44, provenance },
    { key: 'chart.palette.1', status: 'unknown', value: null, provenance: null },
    { key: 'layout.agenda', status: 'unmapped', value: null, provenance: null },
  ],
}
const neutral = builtInDesignCatalog.designSystems[0]
const profile = { layouts: [], tokens: {}, visual: {}, ruleKinds: neutral.rules.map(() => 'preferred'), characteristics }
const custom = { ...neutral, id: 'custom-0f8fad5b-d9cb-469f-a165-70867728950e', version: 1, name: 'Acme', profile }

test('a characteristic profile with provenance is valid', () => {
  assert.deepEqual(readCharacteristics(characteristics), characteristics)
})

test('a known value needs a value and a provenance', () => {
  const item = characteristics.items[0]
  for (const bad of [{ ...item, value: null }, { ...item, provenance: null }, { ...item, key: 'brand.title' },
    { ...item, status: 'unknown' }, { ...item, provenance: { ...provenance, hash: 'x' } }])
    assert.equal(readCharacteristics({ version: 1, items: [bad] }), null)
  assert.equal(readCharacteristics({ version: 2, items: [] }), null)
  assert.equal(readCharacteristics({ version: 1, items: [item, item] }), null)
})

test('a saved design system keeps its characteristics', () => {
  const saved = createDesignCatalog([custom]).designSystems.find(row => row.id === custom.id)
  assert.deepEqual(saved.profile.characteristics, characteristics)
  const { characteristics: _removed, ...rest } = profile
  const plain = { ...custom, profile: rest }
  assert.equal(createDesignCatalog([plain]).designSystems.find(row => row.id === custom.id).profile.characteristics, undefined)
})

test('the list contract keeps the characteristics', () => {
  const view = { id: custom.id, version: 1, name: 'Acme', origin: 'custom', theme: neutral.theme, rules: neutral.rules,
    brandAssets: neutral.brandAssets, frame: neutral.frame ?? [], profile, savedAt: '2026-12-18T00:00:00.000Z' }
  const list = decodeDesignSystemList({ version: 1, designSystems: [view] })
  assert.deepEqual(list.designSystems[0].profile.characteristics, characteristics)
})

test('the model cannot give characteristics', () => {
  assert.equal(decodeDesignGuidance({ characteristics }), null)
  assert.notEqual(decodeDesignGuidance({ tokens: { gap: 12 } }), null)
})

test('a new version keeps the characteristics of the starting design system', () => {
  const next = proposalProfile(custom, custom.rules, decodeDesignGuidance({ tokens: { gap: 12 } }), [])
  assert.deepEqual(next.characteristics, characteristics)
  assert.equal(next.tokens.gap, 12)
})
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-characteristics.test.mjs`

Expected: FAIL. The output contains `does not provide an export named 'readCharacteristics'`.

- [x] **Step 3: Implement the interfaces of this task**

Write `readCharacteristics` with the helpers `isRecord`, `only` and `text` of `json-values.ts`. Call it from `valid` in `profile.ts` when `characteristics` is present, and add `characteristics` to the `only` list. Write the Zod schema from the same rules.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-characteristics.test.mjs`

Expected: PASS. The output contains `# fail 0`.

- [x] **Step 5: Add the file to the suite and run the checks**

In `package.json`, in the script `test:design-systems`, add `apps/host/tests/design-characteristics.test.mjs` at the end of the list of test files.

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 test:design-systems`

Expected: the suite baseline of Global Constraints.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries`

Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
