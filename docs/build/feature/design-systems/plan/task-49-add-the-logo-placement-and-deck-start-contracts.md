# Task 49: Add the logo placement and deck start contracts

Read this file to add the logo placement, the start from a deck and the deck list to the contracts (Task 49).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `.agents/skills/codebase-design/SKILL.md`
- `packages/contracts/src/design-systems.ts`
- `packages/contracts/src/design-system-validation.ts`
- `packages/contracts/src/index.ts` (the exports of `design-systems.ts` and `design-system-validation.ts`)
- `packages/contracts/tests/design-system-setup.test.mjs` (the constants `theme`, `start` and `proposal`)

**Files:**
- Change: `packages/contracts/src/design-systems.ts`
- Change: `packages/contracts/src/design-system-validation.ts`
- Change: `packages/contracts/src/index.ts`
- Change: `packages/contracts/tests/design-system-setup.test.mjs` (the constant `proposal` only)
- Change: `apps/web/tests/design-system-review.test.tsx` and `apps/web/tests/design-system-setup.test.tsx` (each proposal fixture only)
- Create: `packages/contracts/tests/design-system-deck-start.test.mjs`
- Change: `package.json` (the script `test:design-systems`: add the new test file at the end)

**Interfaces:**
- Produces in `packages/contracts/src/design-systems.ts`:
  - `export type LogoCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'`
  - `export type LogoSize = 'small' | 'medium' | 'large'`
  - `export interface LogoPlacement { readonly corner: LogoCorner; readonly size: LogoSize }`
  - `BrandAssetView` adds `readonly placement?: LogoPlacement`.
  - `DesignSystemProposalStart` adds `readonly deck?: string`.
  - `DesignSystemProposal` adds `readonly deck: string | null`, `readonly logoPlacementFrom: 'kept' | 'words' | 'file' | null` and `readonly logoPlacementFile: BrandSource | null`.
  - `DesignSystemSaveBody` adds `readonly logoPlacement?: LogoPlacement | null`.
  - `export interface DeckStartView { readonly sessionId: string; readonly title: string | null; readonly workspaceId: string; readonly updatedAt: string; readonly designSystem: DesignSystemRef; readonly theme: ThemeValues; readonly rules: readonly string[]; readonly brandAssets: readonly BrandAssetView[] }`
  - `export interface DeckStartList { readonly decks: readonly DeckStartView[] }`
- Produces in `packages/contracts/src/design-system-validation.ts`: `export function decodeDeckStartList(value: unknown): DeckStartList`. It throws the error of `invalidResponse` for a value that is not valid.

Rules:

| Schema | Rule |
| --- | --- |
| `brandAssetSchema` | Optional `placement: { corner, size }` (strict object). Only an asset with `kind: 'logo'` can have it |
| proposal start | Optional `deck`: matches `/^[\w-]{1,100}$/`. With `deck`, `change` must be `false` |
| proposal | `deck` is a string that matches `/^[\w-]{1,100}$/`, or `null`. `logoPlacementFile` is not `null` only when `logoPlacementFrom` is `'file'`, and it is not `null` then. `logoPlacementFrom` is not `null` only when a logo of `brandAssets` has `placement` |
| save body | Optional `logoPlacement`: a placement or `null` |
| deck start | `sessionId` and `workspaceId` match `/^[\w-]{1,100}$/`. `title` is a string of 1 to 300 characters or `null`. `updatedAt` is an ISO date and time. `designSystem` is the schema of a design system reference. `theme` is `themeSchema`, `rules` is an array of strings and `brandAssets` is `brandAssetsSchema` |

**STOP when:** Task protocol only.

**Forbidden:** Do not change a test of `packages/contracts/tests/design-system-setup.test.mjs` other than the constant `proposal`.

- [x] **Step 1: Write the failing test**

Create `packages/contracts/tests/design-system-deck-start.test.mjs`:

```js
/**
 * Tests: the logo placement, the start from a deck and the deck list in the boundary decoders of
 * `@deckagent/host-contracts`.
 * Environment: the built package in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/contracts/tests/design-system-deck-start.test.mjs
 * Expected values source: docs/UCs/design-systems.md (UC-010.A11, BR-017.V8, FR-097.h, FR-099.h) and the Decisions
 * of docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decodeDeckStartList,
  decodeDesignSystemList,
  decodeDesignSystemProposalStart,
  decodeDesignSystemProposalView,
  decodeDesignSystemSaveBody,
  RequestValidationError,
} from '../lib/index.js'

const theme = {
  'color.background': '#FFFFFF',
  'color.surface': '#F1F5F9',
  'color.text': '#0F172A',
  'color.muted': '#475569',
  'color.accent': '#E4572E',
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
const placement = { corner: 'top-right', size: 'medium' }
const logo = { id: `ba-${'a'.repeat(64)}`, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null }
const heading = { id: `ba-${'b'.repeat(64)}`, kind: 'font', name: 'Brand.ttf', mediaType: 'font/ttf', role: 'font.heading' }
const system = {
  id: 'ds-1',
  version: 1,
  name: 'Acme',
  origin: 'custom',
  theme,
  rules: [],
  brandAssets: [logo, heading],
  savedAt: '2026-12-10T00:00:00.000Z',
}
const list = brandAssets => ({ version: 1, designSystems: [{ ...system, brandAssets }] })
const sources = Object.fromEntries(Object.keys(theme).map(role => [role, 'kept']))
const proposal = {
  from: { id: 'deckagent-neutral', version: 1, name: 'Quarterly review' },
  target: null,
  theme,
  sources,
  rules: [],
  notUsed: [],
  conflicts: [],
  fileSources: {},
  ruleSources: [],
  brandAssets: [{ ...logo, placement }],
  deck: 'chat-1',
  logoPlacementFrom: 'words',
  logoPlacementFile: null,
}
const view = proposal => ({
  requestId: 'req-1',
  setupId: 'setup-1',
  status: 'proposed',
  selection: { provider: 'test', model: 'model-a' },
  errorCode: null,
  proposal,
})
const start = {
  setupId: 'setup-1',
  selection: { provider: 'test', model: 'model-a' },
  words: '',
  from: { id: 'deckagent-neutral', version: 1 },
  change: false,
}
const deck = {
  sessionId: 'chat-1',
  title: 'Quarterly review',
  workspaceId: 'ws-1',
  updatedAt: '2026-12-10T08:00:00.000Z',
  designSystem: { id: 'deckagent-neutral', version: 1 },
  theme,
  rules: ['One idea per slide.'],
  brandAssets: [{ ...logo, placement }],
}
const refused = error => error instanceof RequestValidationError && error.code === 'INVALID_REQUEST'

test('A logo can have a placement, and a font cannot', () => {
  assert.deepEqual(decodeDesignSystemList(list([{ ...logo, placement }, heading])).designSystems[0].brandAssets, [
    { ...logo, placement },
    heading,
  ])
  assert.deepEqual(decodeDesignSystemList(list([logo])).designSystems[0].brandAssets, [logo])
  for (const brandAssets of [
    [{ ...heading, placement }],
    [{ ...logo, placement: { corner: 'center', size: 'medium' } }],
    [{ ...logo, placement: { corner: 'top-left', size: 'huge' } }],
    [{ ...logo, placement: { ...placement, extra: 1 } }],
  ])
    assert.throws(() => decodeDesignSystemList(list(brandAssets)), /INVALID_RESPONSE/)
})

test('A start can name a deck only for a new design system', () => {
  assert.deepEqual(decodeDesignSystemProposalStart({ ...start, deck: 'chat-1' }), { ...start, deck: 'chat-1' })
  assert.deepEqual(decodeDesignSystemProposalStart(start), start)
  for (const value of [
    { ...start, deck: 'chat 1' },
    { ...start, deck: '' },
    { ...start, deck: 'chat-1', change: true },
  ])
    assert.throws(() => decodeDesignSystemProposalStart(value), refused)
})

test('A proposal names the deck and the source of the logo placement', () => {
  assert.deepEqual(decodeDesignSystemProposalView(view(proposal)), view(proposal))
  const file = { file: 'brand.pdf', location: 'p. 2' }
  const fromFile = { ...proposal, logoPlacementFrom: 'file', logoPlacementFile: file }
  assert.deepEqual(decodeDesignSystemProposalView(view(fromFile)), view(fromFile))
  const none = { ...proposal, deck: null, brandAssets: [logo], logoPlacementFrom: null }
  assert.deepEqual(decodeDesignSystemProposalView(view(none)), view(none))
  for (const value of [
    { ...proposal, logoPlacementFrom: 'file' },
    { ...proposal, logoPlacementFile: file },
    { ...proposal, brandAssets: [logo] },
    { ...none, logoPlacementFrom: 'kept' },
    { ...proposal, deck: undefined },
  ])
    assert.throws(() => decodeDesignSystemProposalView(view(value)), /INVALID_RESPONSE/)
})

test('A save body can set the logo placement', () => {
  const body = { requestId: 'req-1', name: 'Acme', expectedVersion: 3 }
  assert.deepEqual(decodeDesignSystemSaveBody({ ...body, logoPlacement: placement }), { ...body, logoPlacement: placement })
  assert.equal(decodeDesignSystemSaveBody({ ...body, logoPlacement: null }).logoPlacement, null)
  assert.deepEqual(decodeDesignSystemSaveBody(body), body)
  assert.throws(() => decodeDesignSystemSaveBody({ ...body, logoPlacement: { corner: 'top-right' } }), refused)
})

test('A deck list has the theme, the rules and the logo and fonts of each deck', () => {
  assert.deepEqual(decodeDeckStartList({ decks: [deck, { ...deck, sessionId: 'chat-2', title: null }] }), {
    decks: [deck, { ...deck, sessionId: 'chat-2', title: null }],
  })
  for (const value of [
    { decks: [{ ...deck, title: '' }] },
    { decks: [{ ...deck, updatedAt: 'today' }] },
    { decks: [{ ...deck, theme: { ...theme, 'color.accent': 'orange' } }] },
    { decks: [{ ...deck, slides: [] }] },
    { decks: [{ ...deck, brandAssets: [logo, logo] }] },
  ])
    assert.throws(() => decodeDeckStartList(value), /INVALID_RESPONSE/)
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/contracts/tests/design-system-deck-start.test.mjs`
Expected: FAIL. The output contains `decodeDeckStartList`.

- [x] **Step 3: Implement the types, the schemas and `decodeDeckStartList`**

Use the rules table. Add the new types and `decodeDeckStartList` to the exports of `packages/contracts/src/index.ts`. In the constant `proposal` of `packages/contracts/tests/design-system-setup.test.mjs`, add `deck: null`, `logoPlacementFrom: null` and `logoPlacementFile: null`. Add the same three fields to each proposal fixture of `apps/web/tests/design-system-review.test.tsx` and `apps/web/tests/design-system-setup.test.tsx`.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test "packages/contracts/tests/*.test.mjs"`
Expected: PASS. The output contains `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 test:web`
Expected: the fail count of the table `Fail counts before Revision 7` of the report of Task 48, or less.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
