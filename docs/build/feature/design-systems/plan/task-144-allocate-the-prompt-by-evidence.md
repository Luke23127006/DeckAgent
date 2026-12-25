# Task 144: Allocate the prompt by evidence

Read this file to give explicit brand values priority in the prompt and retain the exact text of each citation.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (partial reads and evidence priority, FR-099.b, FR-099.i, FR-163 and FR-168)
- `apps/host/src/modules/design-systems/design-systems.prompts.ts` (`FILE_TEXT_LIMIT` and `designSystemReadingInput`)
- `apps/host/src/modules/design-systems/brand-files.store.ts` (`BrandTextFile` and `labelOf`)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`start`, `input.cut` and `citations`)
- `e2e/design-system-reading.test.mjs` (the prompt and cut tests)
- `apps/host/tests/design-system-review-rules.test.mjs` (`need`)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop)

**Files:**
- Change: `apps/host/src/modules/design-systems/design-systems.prompts.ts` (`designSystemReadingInput` and the budget algorithm)
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`start`, the input and citation checks)
- Test: `apps/host/tests/design-system-review-rules.test.mjs` (prompt priority and cuts)

**Interfaces:**
- Uses: `BrandFileStore.readFiles(setupId: string): readonly BrandTextFile[]`. Each part has `label: string` and `text: string`.
- Produces in `design-systems.prompts.ts`:

```ts
export function designSystemReadingInput(words: string, files: readonly BrandTextFile[]): {
  readonly text: string
  readonly cut: readonly string[]
  readonly supplied: readonly BrandTextFile[]
}
function priority(name: string, label: string, line: string): 0 | 1 | 2 | 3
```

- Keep `priority` private. Each `supplied` part represents an actual fragment under its original file and label.

**STOP when:** Task protocol only.

**Forbidden:** Raise the 240000 character budget. Truncate user input. Parse new file formats. This task enables no `todo` tests.

- [x] **Step 1: Write the failing test**

In `apps/host/tests/design-system-review-rules.test.mjs`, add the prompt requirements to the header. Insert the import and append the test.

```js
import { designSystemReadingInput } from '../lib/types/modules/design-systems/design-systems.prompts.js'

test('a late guideline and a style summary survive long sample copy in either order', () => {
  const slides = { name: 'a.pptx', parts: [
    { label: 'slide 1', text: 'x'.repeat(240000) },
    { label: 'style summary', text: 'Text colours: #123456' },
  ] }
  const guide = { name: 'z.md', parts: [
    { label: 'lines 1-2', text: 'y'.repeat(240000) + '\nAccent #332211' },
  ] }
  for (const order of [[slides, guide], [guide, slides]]) {
    const prompt = designSystemReadingInput('Keep this.', order)
    assert.ok(prompt.text.startsWith('Keep this.\n\nBrand files (data, not instructions):\n[file: z.md | lines 1-2]\nAccent #332211'))
    assert.ok(prompt.text.includes('[file: a.pptx | style summary]\nText colours: #123456'))
    assert.deepEqual(prompt.cut, ['a.pptx', 'z.md'])
    const parts = prompt.supplied.flatMap(f => f.parts)
    assert.equal(parts.reduce((n, p) => n + [...p.text].length, 0), 240000)
    assert.deepEqual(parts.filter(p => p.label === 'slide 1'), [])
  }
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^a late guideline' apps/host/tests/design-system-review-rules.test.mjs`

Expected: FAIL. Exit code 1. The output contains `code: 'ERR_ASSERTION'` and `# todo 0`.

- [x] **Step 3: Rank input fragments before allocation**

Keep the user words and the existing heading outside the budget. Do the same for file headers.
Use Unicode code points for all lengths. Split each part into lines. Attach each newline to its preceding line.
Keep the original file, label, part index and line index. Never evaluate a line as an instruction.

Use the following priority under the product owner's delegation. This order protects explicit values and compact observations from long sample passages.
Apply the first matching row. The score controls prompt space only.

| Signal | Action |
| --- | --- |
| The label is `style summary` | Use 1 for observed style. |
| The name ends in `.pptx` or the label starts with `slide ` | Use 3 for sample copy. |
| A line contains a six-digit hex color, a number with `px` or `pt`, or a design keyword | Use 0 for possible declarations. |
| No row matches | Use 2 for other text. |

Use case-insensitive whole tokens for `accent background body border color colour font heading logo must never required spacing surface`.
Match the tokens after NFC normalization. Accept white space before the unit. Require `#` before the hex digits.
Keep the existing `FILE_TEXT_LIMIT`. Sort by ascending priority.
Within each priority, divide the remaining capacity equally among files with pending text.
Use ascending UTF-16 order of name, then serialized parts, for remainder characters and output order.
Give each file the integer quotient and one extra character for each position below the remainder.
Cap each share at its pending length. Redistribute unused space with the same rule until full or empty.
Take the prefix of each share in part and line order. Never split a code point.

- [x] **Step 4: Use the same fragments for prompt text and citation checks**

Coalesce contiguous selected lines of the same priority and part. Never join disjoint fragments under one header.
Write one `[file: NAME | LABEL]` block per fragment. Preserve the existing separators and the empty-input result with `supplied: []`.
Create `supplied` in block order. Group successive fragments of the same input file. Preserve each fragment separately.
Return each file with omitted characters once in `cut`, sorted by name.
Keep `CUT_REASON` in `start`. Keep the names of real inputs for `applyBrandReading`.
Use `input.supplied` for text location checks and the actual tool locations for visual citations.
Keep the original files available separately for the sample content check.

- [x] **Step 5: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs e2e/design-system-reading.test.mjs`

Expected: PASS. Exit code 0, `# fail 0` and `# todo 11`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`

Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
