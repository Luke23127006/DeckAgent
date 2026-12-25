# Task 146: Read instructions by clause

Read this file to check the model reading against separate user instructions for each subject and scope.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (instruction priority and rule kinds, FR-096.e, FR-161, FR-163 and FR-167)
- `apps/host/tests/design-system-review-rules.test.mjs` (`setup` and the first three tests)
- `apps/host/tests/design-system-creation.test.mjs` (the tests for skipped requests and file color)
- `apps/host/src/modules/design-systems/design-review.ts` (`explicitLayouts`, `preferWords`, `filterLayouts` and `reviewProposal`)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`HeldProposal`, `start`, `view` and `review`)
- `packages/presentation/design/src/index.ts` (`layoutIds`, `isLayoutId` and `ThemeRole`)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (DeckAgent compatibility and Principles)
- `.agents/skills/asd-ste100/SKILL.md` (Core Rewrite Rules)

**Files:**
- Create: `apps/host/src/modules/design-systems/design-instructions.ts` (tokens and structured instructions)
- Change: `apps/host/src/modules/design-systems/design-review.ts` (remove the sentence matchers and consume instructions)
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`HeldProposal`, `start`, `view` and `review`)
- Test: `apps/host/tests/design-system-review-rules.test.mjs` (three clause tests)

**Interfaces:**
- Uses: `applyBrandReading(from: DesignSystem, reading: unknown, files: readonly string[]): BrandReading`.
- Export these types and functions from `design-instructions.ts` inside the Host module.

```ts
export interface DesignInstruction {
  readonly id: string
  readonly turn: number
  readonly subject: string
  readonly scope: string
  readonly operator: 'set' | 'require' | 'prefer' | 'forbid' | 'limit'
  readonly value: string | number | null
  readonly text: string
  readonly replaces: readonly string[]
}
export function readInstructions(words: string, turn: number): DesignInstruction[]
```

- Add `turn: number` and `instructions: DesignInstruction[]` to `HeldProposal`.
- Export these replacement signatures from `design-review.ts`. Use `DesignLayoutId` from `@deckagent/host-contracts`.

```ts
export function preferWords(reading: BrandReading, instructions: readonly DesignInstruction[]): BrandReading
export function filterLayouts(profile: DesignProfile | undefined, instructions: readonly DesignInstruction[]):
  { profile: DesignProfile | undefined, removed: DesignProfile['layouts'], excluded: DesignLayoutId[] }
export function reviewProposal(proposal: DesignSystemProposal, from: DesignSystem, words: string,
  insights: DesignInsights, instructions: readonly DesignInstruction[], edited?: string[], references?: string[]): DesignReview
```

**STOP when:** Task protocol only.

**Forbidden:** Change the model JSON shape. Infer a whole design from words. Match negation against a complete sentence. Trust model layout bans.

- [x] **Step 1: Enable the three clause tests**

Remove only the `{ todo }` option from these tests in `apps/host/tests/design-system-review-rules.test.mjs`. Keep each assertion and precondition.

- `and does not deny the first part of a sentence`
- `a count limit does not forbid a layout`
- `nên is not the background`

Add no test. Keep the multilingual inputs unchanged.

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^(and does not deny the first part of a sentence|a count limit does not forbid a layout|nên is not the background)$' apps/host/tests/design-system-review-rules.test.mjs`

Expected: FAIL. Exit code 1 and `# fail 3`. Each named test gives `ERR_ASSERTION`.

- [x] **Step 3: Build ordered instructions from tokens**

Keep the original text for citations. Tokenize NFC text into Unicode words, hex colors, numbers and punctuation.
Compare lower-case tokens. Fold accents for aliases only. Preserve the original token for the background check.
Use longest token sequences first. Treat punctuation, line breaks and conjunctions `and`, `but`, `va` and `nhung` as boundaries.
Keep decimal points inside numbers. Reset polarity and count operators at each boundary.
For a conjunction, carry a leading ban only across a bare list of targets without a new verb.
Split again before a new operator after a complete target.

| Signal | Action |
| --- | --- |
| A phrase starts with `on`, `in`, `inside`, `within`, `tren` or `trong` and a layout | Use the layout ID as scope. Exclude it from targets. |
| A role token names a theme key | Use the exact key as subject. |
| A color alias precedes a hex token | Use its theme role. Emit each literal separately in uppercase. |
| A layout ID or alias occurs outside scope | Use `layout.` plus the canonical layout ID. |
| The token is `gradient` or `gradients` | Use `visual.gradient`. |
| A clause contains only an unbound hex request | Use `color.any`. Never assign a role from this alone. |
| No row matches | Leave the clause to the model reading. |

Use `all` as the default scope. Accept an optional `the` before a scope. Treat `per slide` as `all`.
Keep the existing layout aliases, color aliases and literal layout IDs. Map `text` and `chu` to `color.text`.
Use the longer primary-color alias before `chu`. Match `nen` only after `mau` or with the original grave tone.
A circumflex alone never identifies a background. Keep application strings in English.

Use the first applicable operator in this order.

| Signal | Action |
| --- | --- |
| `no more than`, `at most`, `up to`, `toi da` or `khong qua` precedes an integer | Use `limit` with that integer. |
| A negative phrase from the current `negative` expression precedes the target | Use `forbid`. Keep the excluded literal when present. |
| A positive role has a literal value | Use `set` with that value. |
| `must`, `always`, `required`, `bat buoc`, `luon` or `phai` precedes the target | Use `require`. |
| Another recognized positive request occurs | Use `prefer`. |
| No row matches | Emit no instruction for this clause. |

Store the trimmed clause in `text`. Use `null` for an absent value. Initialize `replaces` to `[]`.
Use `turn + ':' + index` for the ID. Start each turn at index zero.

- [x] **Step 4: Use the instruction records in the Host**

Keep the existing model call and validation. The Host checks its result.
Start each proposal at turn 1. Increase the turn for a revision. Parse only the new words.
Keep prior records in order. Never parse the concatenated history. Use `words` in `reviewProposal` only for the empty-input check.
Remove `explicitLayouts`, `requestedRole` and their sentence scans. Use the records in `start`, `view` and `review`.

- In `preferWords` replace a cited color only for one distinct positive value of its role in scope `all`.
- Keep the displaced file value and citation in `notUsed`. Preserve the existing replacement reason.
- For a missing requested literal, retain the existing blocker. Check `color.any` across colors.
- For `forbid`, block a matching color. Filter only global forbidden layout IDs. Keep the removed layouts in `notUsed`.
- For `require`, block an absent global layout. Never treat `limit` or `prefer` as a layout ban.
- Derive `requiredLayouts` and `excludedLayouts` from these records. Discard the corresponding model lists.
- Keep scoped instructions in the rules without applying them to the whole deck. Keep rule kinds and sources aligned.
- Parse a user rule from `patch.rule` at its own turn. Use its explicit kind for the operator except for limits.
- Keep the rejection of `patch.layout` for an active global ban. Preserve the existing messages and contrast checks.

- [x] **Step 5: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-system-creation.test.mjs`

Expected: PASS. Exit code 0, `# fail 0` and `# todo 8`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`

Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
