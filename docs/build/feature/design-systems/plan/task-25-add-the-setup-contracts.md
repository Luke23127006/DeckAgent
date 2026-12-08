# Task 25: Add the setup contracts

Read this file to learn the steps of Task 25, which adds the contracts of the reading, the proposal and the save.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `packages/contracts/src/design-systems.ts`
- `packages/contracts/src/design-system-validation.ts`
- `packages/contracts/src/validation-primitives.ts`
- `packages/contracts/src/index.ts` (the exports of `design-systems.ts` and `design-system-validation.ts`)
- `packages/contracts/src/brief.ts` (the type `ThemeValues`) and `packages/contracts/src/requests.ts` (the type `ModelSelection`)

**Files:**
- Change: `packages/contracts/src/design-systems.ts`
- Change: `packages/contracts/src/design-system-validation.ts`
- Change: `packages/contracts/src/index.ts`
- Test: `packages/contracts/tests/design-system-setup.test.mjs`
- Change: `package.json` (the script `test:design-systems`)

**Interfaces:**
- Produces, in `design-systems.ts`, exported from `index.ts`:
  - `interface DesignSystemRef { readonly id: string; readonly version: number }`
  - `interface DesignSystemProposalStart { readonly setupId: string; readonly selection: ModelSelection; readonly words: string; readonly from: DesignSystemRef; readonly change: boolean }`
  - `type DesignSystemThemeRole = keyof ThemeValues`
  - `type DesignSystemNotUsed = { readonly kind: 'font'; readonly role: 'font.heading' | 'font.body'; readonly value: string } | { readonly kind: 'other'; readonly text: string; readonly reason: string }`
  - `interface DesignSystemConflict { readonly subject: string; readonly values: readonly string[] }`
  - `interface DesignSystemProposal { readonly from: DesignSystemRef & { readonly name: string }; readonly target: (DesignSystemRef & { readonly name: string }) | null; readonly theme: ThemeValues; readonly sources: Readonly<Record<DesignSystemThemeRole, 'kept' | 'words'>>; readonly rules: readonly string[]; readonly notUsed: readonly DesignSystemNotUsed[]; readonly conflicts: readonly DesignSystemConflict[] }`
  - `type DesignSystemProposalStatus = 'reading' | 'proposed' | 'failed' | 'stopped'`
  - `interface DesignSystemProposalView { readonly requestId: string; readonly setupId: string; readonly status: DesignSystemProposalStatus; readonly selection: ModelSelection; readonly errorCode: string | null; readonly proposal: DesignSystemProposal | null }`
  - `interface DesignSystemSaveBody { readonly requestId: string; readonly name: string | null; readonly expectedVersion: number }`
  - `interface DesignSystemSaveResult { readonly saved: DesignSystemRef; readonly list: DesignSystemList }`
- Produces, in `design-system-validation.ts`, exported from `index.ts`:
  - `decodeDesignSystemProposalStart(value: unknown): DesignSystemProposalStart` and `decodeDesignSystemSaveBody(value: unknown): DesignSystemSaveBody`. Each throws `new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')`.
  - `decodeDesignSystemProposalView(value: unknown): DesignSystemProposalView` and `decodeDesignSystemSaveResult(value: unknown): DesignSystemSaveResult`. Each calls `invalidResponse()` for an invalid value.

**STOP when:** Task protocol only.

**Forbidden:** Do not change `decodeDesignSystemDeleteBody` or `decodeDesignSystemList`.

- [x] **Step 1: Write the failing test**

Create `packages/contracts/tests/design-system-setup.test.mjs`:

```js
/**
 * Tests: the boundary decoders of the design system setup in `@deckagent/host-contracts`.
 * Environment: the built package in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/contracts/tests/design-system-setup.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-096, FR-097.b, FR-135.c, FR-135.d) and the Decisions of
 * docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decodeDesignSystemProposalStart,
  decodeDesignSystemProposalView,
  decodeDesignSystemSaveBody,
  decodeDesignSystemSaveResult,
  RequestValidationError,
} from '../lib/index.js'

const theme = {
  'color.background': '#FFFFFF',
  'color.surface': '#F1F5F9',
  'color.text': '#0F172A',
  'color.muted': '#475569',
  'color.accent': '#F26B1D',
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
}
const sources = Object.fromEntries(Object.keys(theme).map(role => [role, role === 'color.accent' ? 'words' : 'kept']))
const start = {
  setupId: 'setup-1',
  selection: { provider: 'test', model: 'model-a' },
  words: 'Accent is #F26B1D.',
  from: { id: 'deckagent-neutral', version: 1 },
  change: false,
}
const proposal = {
  from: { id: 'deckagent-neutral', version: 1, name: 'DeckAgent Neutral' },
  target: null,
  theme,
  sources,
  rules: ['One idea per slide.'],
  notUsed: [
    { kind: 'other', text: 'Animate each chart.', reason: 'Slides have no motion.' },
    { kind: 'font', role: 'font.heading', value: 'Bahnschrift SemiBold' },
  ],
  conflicts: [],
}
const view = {
  requestId: 'req-1',
  setupId: 'setup-1',
  status: 'proposed',
  selection: { provider: 'test', model: 'model-a' },
  errorCode: null,
  proposal,
}
const refused = error => error instanceof RequestValidationError && error.code === 'INVALID_REQUEST'

test('A reading start has a setup ID, a model, words of at most 16000 characters and a starting design system', () => {
  assert.deepEqual(decodeDesignSystemProposalStart(start), start)
  assert.equal(decodeDesignSystemProposalStart({ ...start, words: 'a'.repeat(16000) }).words.length, 16000)
  for (const value of [
    { ...start, words: '   ' },
    { ...start, words: 'a'.repeat(16001) },
    { ...start, setupId: 'setup 1' },
    { ...start, from: { id: 'Acme', version: 1 } },
    { ...start, from: { id: 'deckagent-neutral', version: 0 } },
    { ...start, change: 'no' },
    { ...start, extra: true },
  ])
    assert.throws(() => decodeDesignSystemProposalStart(value), refused)
})

test('A save body has a request ID, a name or null, and the list version', () => {
  assert.deepEqual(decodeDesignSystemSaveBody({ requestId: 'req-1', name: 'Acme', expectedVersion: 3 }), {
    requestId: 'req-1',
    name: 'Acme',
    expectedVersion: 3,
  })
  assert.equal(decodeDesignSystemSaveBody({ requestId: 'req-1', name: null, expectedVersion: 0 }).name, null)
  for (const value of [
    { requestId: 'req-1', expectedVersion: 3 },
    { requestId: 'req-1', name: 'Acme', expectedVersion: -1 },
    { requestId: 'req 1', name: 'Acme', expectedVersion: 3 },
  ])
    assert.throws(() => decodeDesignSystemSaveBody(value), refused)
})

test('A proposal view has a proposal only when it is proposed, and an error code only when it failed', () => {
  assert.deepEqual(decodeDesignSystemProposalView(view), view)
  const reading = { ...view, status: 'reading', proposal: null }
  assert.deepEqual(decodeDesignSystemProposalView(reading), reading)
  const failed = { ...view, status: 'failed', errorCode: 'DESIGN_PROPOSAL_MISSING', proposal: null }
  assert.deepEqual(decodeDesignSystemProposalView(failed), failed)
  for (const value of [
    { ...view, proposal: null },
    { ...view, status: 'reading' },
    { ...view, status: 'failed', proposal: null },
    { ...view, errorCode: 'HOST_ERROR' },
    { ...view, proposal: { ...proposal, sources: { ...sources, 'color.accent': 'file' } } },
    { ...view, proposal: { ...proposal, notUsed: [{ kind: 'font', role: 'color.accent', value: 'x' }] } },
    { ...view, proposal: { ...proposal, conflicts: [{ subject: 'color.accent', values: ['#F26B1D'] }] } },
  ])
    assert.throws(() => decodeDesignSystemProposalView(value), /INVALID_RESPONSE/)
})

test('A save result has the saved reference and the list', () => {
  const result = {
    saved: { id: 'ds-1', version: 1 },
    list: {
      version: 4,
      designSystems: [
        {
          id: 'ds-1',
          version: 1,
          name: 'Acme',
          origin: 'custom',
          theme,
          rules: [],
          brandAssets: [],
          savedAt: '2026-12-07T10:00:00.000Z',
        },
      ],
    },
  }
  assert.deepEqual(decodeDesignSystemSaveResult(result), result)
  assert.throws(() => decodeDesignSystemSaveResult({ ...result, saved: { id: 'ds-1' } }), /INVALID_RESPONSE/)
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/contracts/tests/design-system-setup.test.mjs`
Expected: FAIL. The output contains `does not provide an export named 'decodeDesignSystemProposalStart'`.

- [x] **Step 3: Implement the types and the decoders**

Add the types of `Interfaces` to `design-systems.ts` and the decoders to `design-system-validation.ts`, with Zod strict objects:

- `setupId` and `requestId`: `/^[\w-]{1,100}$/`. A reference `id`: `/^[a-z0-9-]{1,100}$/`. A `version`: an integer of 1 or more.
- `selection`: `{ provider, model }`, two strings of 1 or more characters.
- `words`: a string that is not empty after trim, with `[...words].length <= 16000` (FR-135.d). The decoder keeps the words as the user typed them.
- `name` of the save body: a string or `null`. The Host checks the name rules, so the decoder does not.
- The proposal view: use the schema `themeSchema` that the file has. `sources` has each theme role with `'kept'` or `'words'`. A `notUsed` item of the kind `font` has the role `font.heading` or `font.body`. A conflict has two or more values. Use `.refine` for the rules `status === 'proposed'` if and only if `proposal !== null`, and `status === 'failed'` if and only if `errorCode !== null`.
- The save result: `saved` is a reference, and `list` uses the schema `designSystemListSchema` that the file has.

Export the new types and decoders from `index.ts`. Add `packages/contracts/tests/design-system-setup.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test packages/contracts/tests/design-system-setup.test.mjs packages/contracts/tests/validation.test.mjs`
Expected: PASS. The output contains `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
