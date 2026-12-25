# Task 150: Exclude sample content

Read this file to keep sample copy out of the reusable theme, rules and profile across revisions.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (sample exclusion and rule authority, UC-010, FR-099.k, FR-167 and FR-168)
- `apps/host/tests/design-system-review-rules.test.mjs` (`setup`, `upload`, `at` and the sample test)
- `apps/host/tests/design-system-creation.test.mjs` (the PPTX import test and `reading`)
- `e2e/design-system-reading.test.mjs` (the test that quotes file text)
- `e2e/design-system-save.test.mjs` (`setup`, `neutral` and `Agent styles survive save while exclusions stay in the report`)
- `apps/host/src/modules/design-systems/design-profile.ts` (`separateGuidance` and `proposalProfile`)
- `apps/host/src/modules/design-systems/design-evidence.ts` (`containsLiteral` and `checkCitations`)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`HeldProposal`, `start` and `review`)
- `apps/host/src/modules/design-systems/design-instructions.ts` (`readInstructions`)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop)
- `.agents/skills/asd-ste100/SKILL.md` (Core Rewrite Rules)

**Files:**
- Create: `apps/host/src/modules/design-systems/sample-content.ts` (file text index and reusable style check)
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`HeldProposal` and `start`, before the rule merge)
- Change: `apps/host/src/modules/design-systems/design-systems.prompts.ts` (`designSystemReadingInstructions`)
- Test: `apps/host/tests/design-system-review-rules.test.mjs` (sample exclusion and revision)
- Test: `e2e/design-system-reading.test.mjs` (the cited rule fixture)
- Test: `e2e/design-system-save.test.mjs` (the user words in `Agent styles survive save while exclusions stay in the report`)

**Interfaces:**
- Uses: `containsLiteral(text: string, value: string | number): boolean` and `readInstructions(words: string, turn: number): DesignInstruction[]`.
- Uses: `separateGuidance(input: unknown): { reading: unknown, guidance: Guidance | undefined, insights: DesignInsights }`.
- Uses: `read(setupId, reading, from = neutral, change = false, words = 'Brand rules. [workflow]')` from `setup` in the save test.
- Produce these exports in `sample-content.ts`. Import `decodeDesignGuidance` from `@deckagent/host-contracts`.

```ts
type Guidance = NonNullable<ReturnType<typeof decodeDesignGuidance>>
export type SampleIndex = { copy: ReadonlySet<string>, styles: ReadonlySet<string> }
export function indexSamples(files: readonly BrandTextFile[]): SampleIndex
export function cleanSample(base: DesignSystem, reading: BrandReading, guidance: Guidance | undefined,
  words: string, index: SampleIndex, supplied: readonly BrandTextFile[]):
  { reading: BrandReading, guidance: Guidance | undefined }
```

- Add `sampleIndex: SampleIndex` and `supplied: readonly BrandTextFile[]` to `HeldProposal`. Keep both private to the setup.

**STOP when:** Task protocol only.

**Forbidden:** Reject an entire proposal for one copied phrase. Persist the index or rejected text. Change the model response format.

- [x] **Step 1: Enable the sample test and cover a later revision**

Remove `{ todo }` only from `sample content does not enter the design` in `apps/host/tests/design-system-review-rules.test.mjs`. Keep all assertions.
In `e2e/design-system-reading.test.mjs`, change only the file input of `A reading quotes the text of a file as data and names the file of each value`.
Use `'Accent is #F26B1D. One idea per slide.'` for `brand.md`. The rule now occurs at the asserted label.
Keep the quoted prefix and all assertions.

In `e2e/design-system-save.test.mjs`, replace only `const first = await read('profile-first', input)` in the test named in `Files`.

```js
const first = await read('profile-first', input, neutral, false, 'Never use gradients. [workflow]')
```

Keep `ruleSources: [null]` and `assert.equal(item.profile.ruleKinds[0], 'forbidden')`. The user now states the ban (FR-167).

Append this test to `apps/host/tests/design-system-review-rules.test.mjs`.

```js
test('a revision cannot promote a sample name or a sample number to a style', async t => {
  const responses = []
  const { files, propose, service } = setup(t, responses)
  const f = await upload(files, 'example.md', Buffer.from('Customer: Zephyr. Revenue 73. Accent #E4572E.'))
  need(f.state === 'ready', 'the file is ready')
  responses.push(
    { ...empty, theme: { 'color.accent': '#E4572E' }, fileSources: { 'color.accent': at(files, 0) } },
    { ...empty, theme: { 'type.body': 73 }, rules: ['Use Zephyr.', 'Direct labels.'], ruleSources: [null, null],
      profile: { ruleKinds: ['required', 'forbidden'], visual: { image: 'ZEPHYR', icon: 'Outline' } } },
  )
  const first = await propose('Use the file.')
  const { proposal: p } = await propose('Change the icons.', first.requestId)
  assert.equal(p.theme['type.body'], 24)
  assert.equal(p.theme['color.accent'], '#E4572E')
  assert.deepEqual(p.rules, ['Direct labels.'])
  assert.deepEqual(p.ruleSources, [null])
  assert.deepEqual(p.profile.ruleKinds, ['preferred'])
  assert.deepEqual(p.profile.visual, { icon: 'Outline' })
  const { saved, list } = service.save(p, 'Clean', 0, null)
  assert.doesNotMatch(JSON.stringify([list, service.report(saved.id)]), /zephyr/i)
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^(sample content does not enter the design|a revision cannot promote)' apps/host/tests/design-system-review-rules.test.mjs`

Expected: FAIL. Exit code 1 and `# fail 2`. Both tests give `ERR_ASSERTION`.

- [x] **Step 3: Separate style evidence from sample text**

Index every original text part before prompt allocation. Keep the index and the delivered fragments on the held draft across revisions.
Use NFC, lower case and full Unicode word tokens. Keep decimal values and hex colors intact.
Index each token outside the reusable vocabulary. Check single words, including names, without a minimum phrase length.
The product owner delegated this conservative vocabulary to preserve style terms without a list of customer names.

- Exempt layout IDs, theme key segments, component names, visual keys and their plural forms.
- Exempt `a an the and at by for from in of on per to with use keep no avoid do not never always must prefer`.
- Exempt `accent background border color colour font gap gradient heading icon image label layout logo margin radius size slide spacing surface text title` and their plurals.
- Treat `style summary` as style evidence only. For other parts, split clauses at punctuation except within decimals.
- A hex token needs a color role in its clause. A number needs a matching role or style property and unit.
- Store each style literal with its role as `JSON.stringify([role, value])`. Keep unbound numbers and colors in `copy`.
- Exempt exact guideline instructions from the copy check only for their matching rule. Use the rule table below.

- [x] **Step 4: Filter model values before merging inherited rows**

Run `cleanSample` after citation checks and before `attributeTheme`. Never remove a starting value or explicit user input.
Check every new rule and `guidance.visual` value, including motion and fallback. Check scalar theme, token, component and layout overrides.
Reject a copy token absent from the user words and lacking matching style evidence.
Check numeric values even without a citation. Never remove a layout ID or generated asset ID by token matching.
Restore a rejected theme role from the base. Reset its source and citation. Drop rejected optional fields.
Remove motion when its only fallback fails. Keep host characteristics intact. Omit rejected rows from `notUsed`.

Apply the first matching row per new rule. Use exact normalized clause text at the cited label.

| Signal | Action |
| --- | --- |
| A rule contains sample copy or lacks its claimed text citation | Drop the row, source and kind together. |
| The rule matches a user instruction by subject, scope and operator | Use its operator. Map require and limit to required, forbid to forbidden and others to preferred. |
| The cited guideline names a style property in a non-slide directive that starts with `must`, `always`, `never` or `do not` | Use `required` for `must` or `always` and `forbidden` for `never` or `do not`. |
| Another rule comes from a file, example or model | Use preferred. |
| No row matches | Use `preferred`. |

Treat plain directives in `.md` and `.txt` as guidelines outside example, note and customer clauses.
Use preferred for other file text. Never promote a model label by itself.
Keep surviving rule order. Check aligned arrays before and after filtering. Preserve inherited kinds by rule identity.
Add `Give the exact rule sentence and location for a file rule.` to the prompt.

- [x] **Step 5: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-system-creation.test.mjs e2e/design-system-reading.test.mjs e2e/design-system-save.test.mjs`

Expected: PASS. Exit code 0, `# fail 0` and `# todo 1`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`

Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
