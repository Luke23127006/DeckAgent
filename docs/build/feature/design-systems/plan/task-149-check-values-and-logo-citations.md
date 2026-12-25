# Task 149: Check values and logo citations

Read this file to check each proposed value at its cited location and require evidence for a logo position.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (location and logo evidence, FR-099.h, FR-099.i, FR-163 and FR-168)
- `apps/host/tests/design-system-review-rules.test.mjs` (`setup`, `upload`, `at` and the value and logo tests)
- `apps/host/tests/design-system-creation.test.mjs` (the explicit visual reference test)
- `e2e/design-system-save.test.mjs` (`setup` and the PPTX placement test)
- `e2e/design-system-deck-start.test.mjs` (the placement test)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`start`, reference results, `citations` and `pptxLogo`)
- `apps/host/src/modules/design-systems/design-evidence.ts` (`containsLiteral` and `attributeTheme`)
- `apps/host/src/modules/design-systems/design-references.ts` (`readReferences`)
- `packages/presentation/design/src/brand-reading.ts` (`applyBrandReading`, `readLogoPlacement` and `withBrandAssets`)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (DeckAgent compatibility and Principles)
- `.agents/skills/asd-ste100/SKILL.md` (Core Rewrite Rules)

**Files:**
- Change: `apps/host/src/modules/design-systems/design-evidence.ts` (text, PNG and logo checks)
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`start`, tool execution and citation order)
- Change: `apps/host/src/modules/design-systems/design-systems.prompts.ts` (`designSystemReadingInstructions`)
- Test: `apps/host/tests/design-system-review-rules.test.mjs` (value and logo)
- Test: `apps/host/tests/design-system-creation.test.mjs` (the PNG fixture)
- Test: `e2e/design-system-save.test.mjs` (`setup.read` and the placement fixture)
- Test: `e2e/design-system-deck-start.test.mjs` (the placement fixture)

**Interfaces:**
- Uses: `containsLiteral(text: string, value: string | number): boolean` and `readLogoPlacement(reading: unknown, files: readonly string[]): { readonly placement: LogoPlacement, readonly from: BrandSource | null } | null`.
- Uses: `designSystemReadingInput(words: string, files: readonly BrandTextFile[]): { readonly text: string, readonly cut: readonly string[], readonly supplied: readonly BrandTextFile[] }`.
- Produce these exports in `design-evidence.ts`.

```ts
export type VisualPart = { from: BrandSource, png: string }
export function checkCitations(base: DesignSystem, reading: BrandReading, parts: readonly BrandTextFile[],
  visuals: readonly VisualPart[]): Promise<BrandReading>
export function checkedLogo(logo: ReturnType<typeof readLogoPlacement>, words: string,
  parts: readonly BrandTextFile[]): ReturnType<typeof readLogoPlacement>
```

**STOP when:** Task protocol only.

**Forbidden:** Search another location for a missing value. Grant new visual permission. Change the PPTX byte match or its uncertainty rule.

- [x] **Step 1: Enable the citation tests and correct the positive fixtures**

Remove only the `{ todo }` option from these tests in `apps/host/tests/design-system-review-rules.test.mjs`. Keep each assertion and precondition.

- `a cited value must be at the cited location`
- `a logo position needs a real location`

Keep every positive assertion. Supply the evidence that these existing tests claim.

- In `apps/host/tests/design-system-creation.test.mjs`, in `only an explicit visual reference reaches the image tool and the source stays out of brand assets`, replace the PNG data.
  Use `Buffer.from(Array.from({ length: 16 }, () => [187, 204, 221, 255]).flat())`. This supplies the asserted `#BBCCDD`.
- In `e2e/design-system-save.test.mjs`, add a last parameter `words = 'Brand rules. [workflow]'` to `read`.
  Use `words` in the POST body. In `A sample PPTX gives the logo placement, and the words come first` replace the second read with this statement.

```js
const words = (await read('setup-p', { ...empty, logo: { corner: 'bottom-right', size: 'small', from: null } },
  neutral, false, 'Use a small bottom-right logo. [workflow]')).proposal
```

- In `e2e/design-system-deck-start.test.mjs`, in `A save needs a placement for the logo`, replace the start fields for `setup-words`.
  Use `{ setupId: 'setup-words', words: 'Use a small bottom-left logo. [workflow]' }`.

Append this test to `apps/host/tests/design-system-review-rules.test.mjs`. It checks a real label with the wrong placement.

```js
test('a real location must support both logo fields', async t => {
  const responses = []
  const { files, propose } = setup(t, responses)
  const logo = await upload(files, 'logo.png', encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 200) }))
  need(logo.state === 'ready', 'logo.png is ready')
  files.setUse('import', logo.fileId, 'logo')
  const guide = await upload(files, 'guide.md', Buffer.from('Use a large top-right logo.'))
  need(guide.state === 'ready', 'guide.md is ready')
  responses.push({ ...empty, logo: { corner: 'top-right', size: 'small', from: at(files, 0) } })
  const { proposal: p } = await propose('Use my guide.')
  assert.deepEqual([p.logoPlacementFrom, p.logoPlacementFile, p.brandAssets[0].placement], [null, null, undefined])
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^(a cited value must|a logo position needs|a real location must)' apps/host/tests/design-system-review-rules.test.mjs`

Expected: FAIL. Exit code 1, `# fail 3` and `ERR_ASSERTION` for each named test.

- [x] **Step 3: Check exact evidence before assigning sources**

Keep malformed objects and unknown filenames on the existing correction path. Check actual file and label pairs.
Pass `input.supplied` to `checkCitations` after `applyBrandReading` and before `preferWords`.
Keep successful label and PNG pairs from the tool together in memory for this run only.
Match filenames and labels exactly. Reject ambiguous file identities. Never combine text across fragment boundaries.
Use the first applicable row for a cited role.

| Signal | Action |
| --- | --- |
| A delivered text fragment at that location contains the complete literal | Keep its citation. For `style summary` accept only actual colors or sizes before `px`. |
| A delivered image has that exact label and the role is a color | Check its PNG for an opaque pixel with the exact RGB bytes. |
| The cited value fails the check or has no matching location | Restore `base.theme[role]` and `kept`. Remove its citation. |
| No row matches | Apply the failure row for the cited value. |

Use `sharp(Buffer.from(png, 'base64')).ensureAlpha().raw().toBuffer()` once per cited PNG.
On a missing pixel, decode error or non-color image claim, apply the failure row.
Record a rejected claim as `{ kind: 'other', text: role, reason: 'The cited location does not contain this value.', from: null }`.
Keep other valid values. Never relabel rejected claims as inferred. Keep the existing location check for `notUsed`.
Never accept model citations for font bytes, picture hashes, frames or computed layout fields.

- [x] **Step 4: Check the actual placement object**

Read `readLogoPlacement(json, names)` once. Check its `from` before calling `withBrandAssets`.
For `from: null` require the current user words. Otherwise require a single matching text fragment.
Match one affirmative clause with `logo`, both corner tokens in order and the size token.
Accept a hyphen or space between corner tokens. Use case-insensitive whole tokens.
Accept `24 px`, `32 px` and `40 px` as small, medium and large (BR-017.V8).
Reject negative clauses. A missing label or unsupported placement returns `null` without rejecting the whole reading.
Use checked user words before checked file text, then `pptxLogo`. Preserve `'none'` for ambiguous pictures.
Keep an unplaced new logo unplaced. Do not infer a default.
Remove the check of `parsed.logoPlacementFile` before placement. Add this prompt sentence.
`Cite only values present at the exact location. Give a logo position only when the source specifies both corner and size.`

- [x] **Step 5: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-system-creation.test.mjs e2e/design-system-reading.test.mjs e2e/design-system-save.test.mjs e2e/design-system-deck-start.test.mjs`

Expected: PASS. Exit code 0, `# fail 0` and `# todo 2`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`

Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
