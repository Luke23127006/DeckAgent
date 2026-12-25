# Task 148: Attribute theme values in the Host

Read this file to distinguish user literals, file evidence and model inferences before review.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (source order and provenance, FR-097, FR-163, FR-168 and FR-170)
- `apps/host/tests/design-system-review-rules.test.mjs` (`setup`, `empty` and the inference test)
- `packages/presentation/design/src/contracts.ts` (`ThemeValueSource` and `BrandReading`)
- `packages/presentation/design/src/brand-reading.ts` (`applyBrandReading` and `withBrandAssets`)
- `packages/contracts/src/design-systems.ts` (`DesignSystemProposal`)
- `packages/contracts/src/design-system-validation.ts` (`proposalFields`, `insightsSchema` and `reviewSchema`)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`start`, `view`, `review` and `removeAsset`)
- `apps/host/src/modules/design-systems/design-review.ts` (`retainEvidence` and `reviewProposal`)
- `apps/host/src/modules/design-systems/design-instructions.ts` (`activeInstructions`)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (DeckAgent compatibility and Principles)
- `.agents/skills/asd-ste100/SKILL.md` (Core Rewrite Rules)

**Files:**
- Create: `apps/host/src/modules/design-systems/design-evidence.ts` (literal matching and source assignment)
- Change: `packages/presentation/design/src/contracts.ts` (`ThemeValueSource`)
- Change: `packages/contracts/src/design-systems.ts` (`DesignSystemProposal.sources`)
- Change: `packages/contracts/src/design-system-validation.ts` (`proposalFields.sources` and `reviewSchema`)
- Change: `apps/host/src/modules/design-systems/design-review.ts` (`retainEvidence` and `reviewProposal`)
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`start`, `view`, `review` and `removeAsset`)
- Change: `apps/host/src/modules/design-systems/design-systems.prompts.ts` (`designSystemReadingInstructions`)
- Test: `apps/host/tests/design-system-review-rules.test.mjs` (inferred sources)

**Interfaces:**
- Uses: `preferWords(reading: BrandReading, instructions: readonly DesignInstruction[]): BrandReading` and `retainEvidence(prior: BrandReading, reading: BrandReading): BrandReading`.
- Extend the domain and wire source union to `'kept' | 'words' | 'file' | 'inferred'` for theme roles only.
- Add `methods?: Partial<Record<DesignSystemThemeRole, string>>` to `DesignReview` via `z.partialRecord(themeFields.keyof(), nonEmptyText.max(100)).exactOptional()`.
- Export the following functions from `design-evidence.ts`.

```ts
export function containsLiteral(text: string, value: string | number): boolean
export function attributeTheme(base: DesignSystem, reading: BrandReading, words: string,
  active: readonly DesignInstruction[]): BrandReading
export function themeMethods(p: DesignSystemProposal, edited: readonly string[]):
  Partial<Record<DesignSystemThemeRole, string>>
```

**STOP when:** Task protocol only.

**Forbidden:** Treat `insights.inferred` as evidence. Change the standalone `applyBrandReading` contract or the placement enum. Enable other `todo` tests.

- [x] **Step 1: Enable the inference test and check false model labels**

Remove `{ todo }` only from `a value from the model is marked as inferred` in `apps/host/tests/design-system-review-rules.test.mjs`.
Retain both assertions. Add this test in the same file. Reuse the existing `decodeDesignSystemProposalView` import.

```js
test('the Host checks numeric tokens and ignores incorrect model labels', async t => {
  const { propose, service } = setup(t, [{
    ...empty,
    theme: { 'color.accent': '#ABCDEF', 'type.heading': 42, 'type.body': 18 },
    insights: { inferred: ['color.accent', 'type.heading'] },
  }])
  const view = await propose('Use accent #abcdef and headings at 42 px. The sample has 180 pages.')
  const p = decodeDesignSystemProposalView(view).proposal
  assert.equal(p.sources['color.accent'], 'words')
  assert.equal(p.sources['type.heading'], 'words')
  assert.equal(p.sources['type.body'], 'inferred')
  assert.deepEqual(p.review.inferred, ['type.body'])
  assert.equal(p.review.methods['type.body'], 'model.inference')
  const { saved } = service.save(p, 'Numbers', 0, null)
  assert.deepEqual(service.report(saved.id).review.inferred, ['type.body'])
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^(a value from the model is marked as inferred|the Host checks numeric tokens)' apps/host/tests/design-system-review-rules.test.mjs`

Expected: FAIL. Exit code 1 and `# fail 2`. Both tests give `ERR_ASSERTION`.

- [x] **Step 3: Check literal evidence**

Normalize strings to NFC. Collapse whitespace. Compare complete tokens case-insensitively.
Match a complete `#RRGGBB` token. Do not match prefixes of longer hex strings.
Tokenize signed integer and decimal numbers before comparison. Compare finite values by numeric equality.
Keep signs and decimal separators. Exclude numeric parts of identifiers, hex tokens and percentages.
Permit a trailing `px` unit. Match fonts as complete names.
Use only user fields from this turn. Join `body.words` and the values of `body.intent` with newlines.
Exclude JSON keys, file data, instructions to the model and earlier replaced clauses.

Call `attributeTheme` after `preferWords` and before `withBrandAssets`. Use the first row that matches.

| Signal | Action |
| --- | --- |
| The reading omits the role or repeats the base value without new evidence | Restore the base value and its source. |
| The active user instruction sets this role to this literal | Use `words`. Retain any displaced citation only in `notUsed`. |
| The role has a file citation | Keep `file` for the citation check. |
| The current words contain the literal without a ban or binding to another role | Use `words`. |
| A changed value has no such support | Use `inferred`. Keep the proposed value. |
| No row matches | Restore the base value and its source. |

Use `kept` for a base without an earlier source. For equal values on revisions preserve existing evidence before a model inference.
Keep earlier file evidence over an unsupported replacement unless the user requests a change to this role.
Let selected fonts override the intermediate source. Keep the explicit or automatic source for each font.

- [x] **Step 4: Derive the review from the final values**

In `reviewProposal` compute `inferred` from exactly the `inferred` roles in theme order. Override model fields after spreading insights.
Use the same computation on edits, asset removal and revision. Remove stale edit markers when the corresponding value changes again.

- Record `user.edit` for a direct edit and `user.words` for a literal. Keep their source `words`.
- Use `user.selection` or `file.assignment` for an uploaded font, according to its source.
- Use `file.text` for a text citation, `pptx.summary` for `style summary` and `image.pixel` for a reference image.
- Use `model.inference` for an inference and `base` for a retained default.
- Keep `methods` outside model guidance. Preserve `fileSources` for actual font files even on explicit selection.
- Remove the request for inferred labels in the prompt. Retain compatibility with old `insights`. Do not publish a model label.

- [x] **Step 5: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-system-creation.test.mjs e2e/design-system-reading.test.mjs packages/contracts/tests/design-system-setup.test.mjs packages/presentation/design/tests/brand-reading.test.mjs`

Expected: PASS. Exit code 0, `# fail 0` and `# todo 4`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`

Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
