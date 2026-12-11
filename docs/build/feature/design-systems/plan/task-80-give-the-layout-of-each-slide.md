# Task 80: Give the layout of each slide

Read this file to learn the steps of Task 80, which adds the layout of each published slide to the deck snapshot.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/deck/src/deck-reads.ts` (the slide query of the deck snapshot)
- `packages/presentation/deck/src/schema.ts` (the table `artifact_revisions`)
- `packages/contracts/src/deck.ts` (the type `DeckSlide`) and `packages/contracts/src/deck-validation.ts` (the function `decodeDeckSnapshot`)
- `e2e/deck-design-change.test.mjs`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/deck/src/deck-reads.ts`
- Change: `packages/contracts/src/deck.ts`, `packages/contracts/src/deck-validation.ts`
- Test: `e2e/deck-design-change.test.mjs`

**Interfaces:**
- Produces: `DeckSlide.layout?: string`.

**STOP when:** Task protocol only

**Forbidden:** Change the database schema.

## Rules

| Item | Rule |
| --- | --- |
| Source | The manifest of the row of `artifact_revisions` with the session, the slide and the revision of the slide: `json_extract(manifest, '$.layoutId')`, else `json_extract(manifest, '$.document.layoutIntent')` |
| Key | `layout` is in the slide only when the value is a string. A pending slide has no `layout` |
| Decoder | `decodeDeckSnapshot` keeps `layout` when it is a string of 1 to 100 characters, and leaves it out in each other case |

- [x] **Step 1: Write the failing test**

In `e2e/deck-design-change.test.mjs`, in the test `A generated deck changes to a custom design system over HTTP`, add after the line `assert.equal(snapshot.generation?.state, 'generated')`:

```js
  assert.deepEqual(
    snapshot.slides.map(slide => slide.layout),
    ['title-body', 'title-body'],
  )
  assert.deepEqual(
    decodeDeckSnapshot(snapshot, sessionId).slides.map(slide => slide.layout),
    ['title-body', 'title-body'],
  )
```

And add after the line `assert.equal(changed.data.checked.slides, 2)`:

```js
  assert.deepEqual(
    changed.data.deck.slides.map(slide => slide.layout),
    ['title-body', 'title-body'],
  )
```

Add `import { decodeDeckSnapshot } from '@deckagent/host-contracts'` to the imports, and `FR-099.l` to the Expected values source line.

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test e2e/deck-design-change.test.mjs`
Expected: FAIL.

- [x] **Step 3: Implement the rules table of this task**

- [x] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test e2e/deck-design-change.test.mjs && node --test "packages/contracts/tests/*.test.mjs" && corepack pnpm@11.28.5 test:direct-edit && corepack pnpm@11.28.5 test:generation-publication && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 72. Each other command exits with code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
