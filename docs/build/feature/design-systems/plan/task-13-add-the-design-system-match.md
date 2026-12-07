# Task 13: Add the design system match

Read this file to learn the steps of Task 13, which adds the design system match and the recommended answer.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `packages/presentation/deck/src/brief.ts` (the constant `text`, the constant `shape`, the function `normalizeBriefDraft`)
- `packages/presentation/deck/src/brief-contracts.ts` (the interfaces `BriefDraft` and `InterviewState`)
- `packages/presentation/deck/src/brief-store.ts` (the function `validateBriefDraft`)
- `packages/presentation/deck/src/interview.ts`
- `packages/host/contracts/src/brief.ts` (the interfaces `BriefDraft` and `InterviewState`)
- `packages/host/contracts/src/brief-validation.ts` (the Brief draft schema)
- `packages/host/contracts/src/deck-validation.ts` (the function `decodeInterview`)
- `packages/presentation/deck/tests/deck-brief.test.mjs` (the constants `acme`, `garden`, `acmeRef` and the function `withoutDesignSystem` at the end of the file)

**Files:**
- Change: `packages/presentation/deck/src/brief.ts`
- Change: `packages/presentation/deck/src/brief-contracts.ts`
- Change: `packages/presentation/deck/src/brief-store.ts` (`validateBriefDraft`)
- Change: `packages/presentation/deck/src/interview.ts` (`interviewState`, `skipInterview`)
- Change: `packages/host/contracts/src/brief.ts`
- Change: `packages/host/contracts/src/brief-validation.ts`
- Change: `packages/host/contracts/src/deck-validation.ts` (`decodeInterview`)
- Test: `packages/presentation/deck/tests/deck-brief.test.mjs`
- Test: `packages/host/contracts/tests/validation.test.mjs`

**Interfaces:**
- Produces, in `BriefDraft` of `@deckagent/deck` and of `@deckagent/host-contracts`: `readonly designSystemMatch?: { readonly designSystem: CatalogRef; readonly quote: string }`.
- Produces, in each question of `InterviewState` of both packages: `readonly recommended?: { readonly value: string; readonly quote: string }`.

**STOP when:** Task protocol only.

**Forbidden:** Do not change `briefContractVersion`.

- [x] **Step 1: Write the failing tests**

In `packages/presentation/deck/tests/deck-brief.test.mjs`, add `skipInterview` to the import from `'../lib/index.js'`, and add `docs/UCs/deck.md (FR-021.h, FR-021.j)` to the sources in the comment at the top of the file. Add this code to the end of the file:

```js
const acmeMatch = { designSystem: { id: 'custom-acme', version: 2 }, quote: 'our Acme brand' }

test('A design system that the words of the user name comes first and is recommended with the quote', () => {
  const catalog = createDesignCatalog([garden, acme])
  const matched = withoutDesignSystem({ designSystemMatch: acmeMatch })
  const question = interviewState(matched, false, catalog).questions.find(q => q.topic === 'design-system')
  assert.deepEqual(question.suggestions, ['Acme Brand', 'DeckAgent Neutral', 'Garden Editorial'])
  assert.deepEqual(question.recommended, { value: 'Acme Brand', quote: 'our Acme brand' })
  assert.deepEqual(skipInterview(matched, catalog).designSystem, acmeRef)
  const plain = withoutDesignSystem()
  assert.equal(interviewState(plain, false, catalog).questions.find(q => q.topic === 'design-system').recommended, undefined)
  assert.deepEqual(skipInterview(plain, catalog).designSystem, { id: 'deckagent-neutral', version: 1 })
})

test('A match outside the catalog is rejected when saved and gives no recommendation', () => {
  const catalog = createDesignCatalog([acme])
  const stale = withoutDesignSystem({ designSystemMatch: { designSystem: { id: 'custom-gone', version: 1 }, quote: 'the old brand' } })
  assert.throws(() => validateBriefDraft(stale, catalog), { code: 'DESIGN_SYSTEM_NOT_FOUND' })
  assert.equal(interviewState(stale, false, catalog).questions.find(q => q.topic === 'design-system').recommended, undefined)
  const skipped = skipInterview(stale, catalog)
  assert.deepEqual(skipped.designSystem, { id: 'deckagent-neutral', version: 1 })
  assert.equal(skipped.designSystemMatch, undefined)
  assert.throws(() => validateBriefDraft(withoutDesignSystem({ designSystemMatch: { ...acmeMatch, quote: 'x'.repeat(201) } }), catalog), {
    code: 'BRIEF_INVALID',
  })
})
```

In `packages/host/contracts/tests/validation.test.mjs`, add `decodeInterview` and `isWireBriefDraft` to the import from `'../lib/index.js'` when they are not there. Add `docs/UCs/deck.md (FR-021.h)` to the sources in the comment at the top of the file. Add this code to the end of the file:

```js
test('A Brief may hold a design system match with a quote of 1 to 200 characters', () => {
  const draft = {
    requirements: [],
    answers: [],
    assumptions: [],
    sources: { material: false, modelKnowledge: false, publicResearch: false, refs: [] },
    images: { mode: 'none', attachmentIds: [], unmetRequirements: [] },
    designSystemMatch: { designSystem: { id: 'custom-a1', version: 2 }, quote: 'our Acme brand' },
  }
  assert.equal(isWireBriefDraft(draft), true)
  assert.equal(isWireBriefDraft({ ...draft, designSystemMatch: { ...draft.designSystemMatch, quote: 'x'.repeat(201) } }), false)
  assert.equal(isWireBriefDraft({ ...draft, designSystemMatch: { designSystem: { id: 'custom-a1', version: 2 } } }), false)
})

test('An interview question may recommend one of its suggestions with the quote of the user', () => {
  const question = {
    topic: 'design-system',
    prompt: 'Which design system do you want to use?',
    suggestions: ['Acme Brand', 'DeckAgent Neutral'],
    required: false,
  }
  const view = item => ({
    brief: { sessionId: 'chat-1', version: 0, current: null, locked: false, sourceStates: [] },
    state: { questions: [item], blockers: [], readyForOutline: false, skipAllowed: true, notice: 'Answer the questions.' },
  })
  const recommended = { value: 'Acme Brand', quote: 'our Acme brand' }
  assert.deepEqual(decodeInterview(view({ ...question, recommended }), 'chat-1').state.questions[0].recommended, recommended)
  assert.equal(decodeInterview(view(question), 'chat-1').state.questions[0].recommended, undefined)
  assert.throws(() => decodeInterview(view({ ...question, recommended: { value: 'Garden', quote: 'garden' } }), 'chat-1'), {
    message: 'INVALID_RESPONSE',
  })
})
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build; node --test packages/presentation/deck/tests/deck-brief.test.mjs packages/host/contracts/tests/validation.test.mjs`
Expected: FAIL. The exit code is not 0.

- [x] **Step 3: Implement the match**

- `brief.ts`: add a constant `quote`, the same as `text` with `.max(200)` before the `refine`. Add to `shape`, after `designSystem`: `designSystemMatch: z.strictObject({ designSystem: reference, quote }).optional().describe('A design system of the supplied catalog that the words of the user name or describe. quote is the exact words of the user. Keep designSystem unset until the user selects a design system answer.')`. `normalizeBriefDraft` copies the field when it is present.
- `brief-validation.ts` of the contracts: the same field, with `quote` as a string of 1 to 200 characters.
- `validateBriefDraft`: when `designSystemMatch` passes the structural decode, check `{ designSystem: designSystemMatch.designSystem }` with the path `designSystemMatch.designSystem`, as for `designSystem`.
- `interviewState`: a match is live when `designSystemMatch.designSystem` has the same `id` and `version` as one item of `listDesignSystems(catalog)`. When the topic `design-system` is missing and the match is live, the name of that item is the first suggestion. The other names follow in catalog order. The question gets `recommended: { value: <name>, quote: designSystemMatch.quote }`. Otherwise the question object has no key `recommended`, because existing tests compare questions with `assert.deepEqual`.
- `skipInterview`: when `designSystem` is missing, use `designSystemMatch.designSystem` if the catalog contains it, else `{ id: 'deckagent-neutral', version: 1 }`. The result never contains `designSystemMatch`.
- `decodeInterview`: a question may have `recommended`. It must be a record with well-formed `value` and `quote`, and `value` must be one of the suggestions. If not, call `invalidResponse()`. Add the key `recommended` to the decoded question only when the input has it.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/deck-brief.test.mjs packages/host/contracts/tests/validation.test.mjs`
Expected: PASS. Exit code 0 and `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 test:brief-foundation && corepack pnpm@11.28.5 test:web`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 test:deck-review`
Expected: `ℹ fail 9`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
