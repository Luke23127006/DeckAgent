# Task 3: Add the design system contracts

Read this file to learn the steps of Task 3, which adds the wire contracts and the change topic of the design systems.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `packages/host/contracts/src/brief.ts` (the interface `ThemeValues`)
- `packages/host/contracts/src/preferences-validation.ts`
- `packages/host/contracts/src/changes.ts`
- `packages/host/contracts/src/validation-primitives.ts` (`nonNegativeInt`, `invalidResponse`)
- `packages/host/contracts/src/index.ts` (the export of `./preferences-validation.ts`)
- `apps/web/src/api/changes.ts` (the function `queryKeyPrefixesForNotice`)
- `apps/web/tests/api-client.test.ts` (the test `maps change notices to query key prefixes`)

**Files:**
- Create: `packages/host/contracts/src/design-systems.ts`
- Create: `packages/host/contracts/src/design-system-validation.ts`
- Change: `packages/host/contracts/src/changes.ts` (the type `ChangeTopic` and `changeTopicSchema`)
- Change: `packages/host/contracts/src/index.ts`
- Change: `apps/web/src/api/changes.ts` (the function `queryKeyPrefixesForNotice`)
- Test: `packages/host/contracts/tests/validation.test.mjs`
- Test: `apps/web/tests/api-client.test.ts`

**Interfaces:**
- Produces, from `@deckagent/host-contracts`:
  - `type DesignSystemOrigin = 'built-in' | 'custom'`
  - `interface DesignSystemView { readonly id: string; readonly version: number; readonly name: string; readonly origin: DesignSystemOrigin; readonly theme: ThemeValues; readonly rules: readonly string[]; readonly brandAssets: readonly string[] }`
  - `interface DesignSystemList { readonly version: number; readonly designSystems: readonly DesignSystemView[] }`
  - `interface DesignSystemDeleteBody { readonly expectedVersion: number }`
  - `function decodeDesignSystemDeleteBody(value: unknown): DesignSystemDeleteBody`: throws `RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')` for a body that is not `{ expectedVersion: <integer of 0 or more> }`.
  - `function decodeDesignSystemList(value: unknown): DesignSystemList`: calls `invalidResponse()` for a value with another shape.
  - `ChangeTopic` contains `'design-systems'`.

**STOP when:** Task protocol only.

**Forbidden:** Do not import `@deckagent/design` into `packages/host/contracts/`.

- [x] **Step 1: Write the failing tests**

Add `decodeDesignSystemDeleteBody`, `decodeDesignSystemList` and `decodeChangeNotice` to the import from `'../lib/index.js'` in `packages/host/contracts/tests/validation.test.mjs` when they are not there. Add this code to the end of the file:

```js
const neutralView = {
  id: 'deckagent-neutral',
  version: 1,
  name: 'DeckAgent Neutral',
  origin: 'built-in',
  theme: {
    'color.background': '#FFFFFF',
    'color.surface': '#F1F5F9',
    'color.text': '#0F172A',
    'color.muted': '#475569',
    'color.accent': '#2563EB',
    'color.onAccent': '#FFFFFF',
    'color.border': '#CBD5E1',
    'font.heading': 'system-ui, sans-serif',
    'font.body': 'system-ui, sans-serif',
    'type.display': 48,
    'type.heading': 36,
    'type.body': 24,
    'type.caption': 16,
    'space.unit': 8,
    'type.lineHeight': 1.35,
  },
  rules: ['Keep content readable with little decoration.'],
  brandAssets: [],
}

test('A design system delete body holds only the expected list version', () => {
  assert.deepEqual(decodeDesignSystemDeleteBody({ expectedVersion: 3 }), { expectedVersion: 3 })
  for (const body of [{}, { expectedVersion: -1 }, { expectedVersion: 1.5 }, { expectedVersion: 1, id: 'x' }, null])
    assert.throws(() => decodeDesignSystemDeleteBody(body), { code: 'INVALID_REQUEST' })
})

test('A design system list decodes only with a known origin and a complete theme', () => {
  assert.deepEqual(decodeDesignSystemList({ version: 0, designSystems: [neutralView] }), {
    version: 0,
    designSystems: [neutralView],
  })
  assert.throws(() => decodeDesignSystemList({ version: 0, designSystems: [{ ...neutralView, origin: 'shared' }] }), {
    message: 'INVALID_RESPONSE',
  })
  const partialTheme = { ...neutralView.theme }
  delete partialTheme['type.lineHeight']
  assert.throws(() => decodeDesignSystemList({ version: 0, designSystems: [{ ...neutralView, theme: partialTheme }] }), {
    message: 'INVALID_RESPONSE',
  })
})

test('A change notice of the design systems decodes', () => {
  assert.deepEqual(decodeChangeNotice({ topic: 'design-systems', key: 'host', version: 2 }), {
    topic: 'design-systems',
    key: 'host',
    version: 2,
  })
})
```

In `apps/web/tests/api-client.test.ts`, in the test `maps change notices to query key prefixes and maps every error code to non-empty text`, add this assertion after the assertion for `preferences`:

```ts
    expect(queryKeyPrefixesForNotice({ topic: 'design-systems', key: 'host', version: 1 })).toEqual([
      ['design-systems'],
    ])
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build; node --test packages/host/contracts/tests/validation.test.mjs`
Expected: FAIL. The exit code is not 0.

- [x] **Step 3: Implement the contracts**

- `packages/host/contracts/src/design-systems.ts`: the types `DesignSystemOrigin`, `DesignSystemView`, `DesignSystemList`, `DesignSystemDeleteBody` of the Interfaces block. Import `ThemeValues` from `./brief.ts`.
- `packages/host/contracts/src/design-system-validation.ts`: `designSystemDeleteBodySchema = z.strictObject({ expectedVersion: nonNegativeInt })` and `designSystemListSchema`. The list schema has each theme role of `ThemeValues`. A `color.*` role is a string that matches `/^#[0-9a-f]{6}$/i`. A `font.*` role is a string of 1 to 200 characters. Each other role is a positive finite number. `id` matches `/^[a-z0-9-]{1,100}$/`, `version` is an integer of 1 or more, `name` is a string of 1 to 200 characters, `rules` and `brandAssets` are arrays of strings. Use `z.strictObject` for each object.
- `packages/host/contracts/src/changes.ts`: add `'design-systems'` to `ChangeTopic` and to `changeTopicSchema`.
- `packages/host/contracts/src/index.ts`: export the types and the two functions.
- `apps/web/src/api/changes.ts`: in `queryKeyPrefixesForNotice`, add `case 'design-systems': return [['design-systems']]`.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test packages/host/contracts/tests/validation.test.mjs`
Expected: PASS. The output contains `# fail 0`.

Run: `corepack pnpm@11.28.5 test:web`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
