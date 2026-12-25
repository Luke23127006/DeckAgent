# Task 157: Read the declared theme

Read this file to learn the steps of Task 157, which puts the declared theme of a PPTX first in its style summary.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (FR-099.i, FR-163, FR-168)
- `apps/host/src/modules/design-systems/ooxml-theme.ts` (`ThemeSlot`, `OoxmlTheme`, `readOoxmlTheme`)
- `apps/host/src/modules/design-systems/pptx-pictures.ts` (`readPptxStyle`, the `lines` of the summary)
- `apps/host/tests/fixtures/synthetic-pptx.mjs` (`syntheticTheme`, `officeTheme`, `themePart`)
- `apps/host/tests/pptx-inheritance.test.mjs` (`deckA`, `readDeck`)
- `apps/host/src/modules/design-systems/design-systems.prompts.ts` (`priority`, `designSystemReadingInput` and `designSystemReadingInstructions`)
- `.agents/skills/tdd/SKILL.md` (Rules of the loop)

**Files:**
- Change: `apps/host/src/modules/design-systems/ooxml-theme.ts` (add `declaredThemeLines` and the Office values)
- Change: `apps/host/src/modules/design-systems/pptx-pictures.ts` (`readPptxStyle`)
- Change: `apps/host/src/modules/design-systems/design-systems.prompts.ts` (`priority` and `designSystemReadingInstructions`)
- Test: `apps/host/tests/pptx-inheritance.test.mjs`

**Interfaces:**
- Uses: `readOoxmlTheme(xml: string): OoxmlTheme | null` and the type `ThemeSlot` of `ooxml-theme.ts`.
- Produces: `export function declaredThemeLines(theme: OoxmlTheme): readonly string[]` in `ooxml-theme.ts`. Task 160 uses it for DOCX.
- Produces: `export const DECLARED_THEME = { colours: 'Theme colours, declared: ', fonts: 'Theme fonts, declared: ' } as const` in `ooxml-theme.ts`. `priority` and the instructions use it.

**STOP when:** Task protocol only.

**Forbidden:** map a theme slot to a role of `BR-017.V1` in this task. The summary gives slot names. The reading model and the Host attribution give roles.

## Decisions of this task

Office values (FR-163). A colour slot or a font is `not declared` when two conditions are true:

1. The name of its scheme (`colorScheme` for a colour, `fontScheme` for a font), without spaces at the start and the end, is a default name: `Office`, `Office Theme`, `Office 2007-2010`, `Office 2013 - 2022` or `Office 2013 - 2022 Theme`. For a font, `Cambria-Calibri` is also a default name.
2. The value is one of the values of that slot in this table.

Source: the theme parts of the templates and of the `Document Themes 16` folder that Microsoft 365 installs, read on 25 December 2026. In 39 templates of Office 2013, `accent1` is #5B9BD5 and `accent5` is #4472C4. In 32 templates, the major font of the scheme `Office` is Calibri.

| Slot | Office 2007 | Office 2013 to 2022 | Office 2023 |
| --- | --- | --- | --- |
| dk1 | #000000 | #000000 | #000000 |
| lt1 | #FFFFFF | #FFFFFF | #FFFFFF |
| dk2 | #1F497D | #44546A | #0E2841 |
| lt2 | #EEECE1 | #E7E6E6 | #E8E8E8 |
| accent1 | #4F81BD | #5B9BD5, #4472C4 | #156082 |
| accent2 | #C0504D | #ED7D31 | #E97132 |
| accent3 | #9BBB59 | #A5A5A5 | #196B24 |
| accent4 | #8064A2 | #FFC000 | #0F9ED5 |
| accent5 | #4BACC6 | #4472C4, #5B9BD5 | #A02B93 |
| accent6 | #F79646 | #70AD47 | #4EA72E |
| hlink | #0000FF | #0563C1 | #467886 |
| folHlink | #800080 | #954F72 | #96607D |
| major font | Cambria, Calibri | Calibri Light | Aptos Display |
| minor font | Calibri | Calibri | Aptos |

Line format. `declaredThemeLines` gives at most two lines, in this order. It leaves out a line without items.

- `Theme colours, declared: <slot> <#RRGGBB>; ...` with the declared slots in the order of `ThemeSlot`.
- `Theme fonts, declared: heading <major>; body <minor>` with only the declared fonts.

`readPptxStyle` reads the theme of the first master in `p:sldMasterIdLst` of `ppt/presentation.xml`, through the relationship of type `.../theme` of that master. Parse `ppt/presentation.xml` for this with `p:sldMasterId` as an array, so that one master gives a list of one item. The theme lines come before the other lines of the summary. A PPTX without a theme part keeps its summary.

Prompt space (FR-163: guideline values and declared values are one level). In `priority` of `design-systems.prompts.ts`, a line of the label `style summary` that starts with `Theme colours, declared: ` or `Theme fonts, declared: ` gets `0`, before the rule for `style summary`. A line with another label keeps its class. The other lines of a style summary keep `1`.

Instructions (FR-163). In `designSystemReadingInstructions`, add this item before the item that starts with `A part with the label style summary counts`: `In a style summary, a line that starts with "Theme colours, declared: " or "Theme fonts, declared: " gives the theme that the file declares. dk1 and dk2 are dark text colours, lt1 and lt2 are light backgrounds, and accent1 to accent6 are the accent colours in order. A declared value has the same priority as an explicit guideline value. Use it before a value from the counts.` Make the two prefixes from `DECLARED_THEME`.

- [x] **Step 1: Write the failing tests**

Add `officeTheme` to the import from `./fixtures/synthetic-pptx.mjs` in `apps/host/tests/pptx-inheritance.test.mjs`. Add `declaredThemeLines` to the import from `../lib/types/modules/design-systems/ooxml-theme.js`. Add these tests at the end of the file:

```js
test('the summary starts with the declared theme of the deck', async () => {
  const { summary } = await readDeck(await deckA(), 1)
  assert.ok(summary)
  const lines = summary.split('\n')
  assert.equal(
    lines[0],
    'Theme colours, declared: dk1 #222222; lt1 #FFFFFF; dk2 #1F2A44; lt2 #EEF1F5; accent1 #0B6E4F; accent2 #C8553D; accent3 #F2A541; accent4 #3D5A80; accent5 #98C1D9; accent6 #6C757D; hlink #0563C1; folHlink #954F72',
  )
  assert.equal(lines[1], 'Theme fonts, declared: heading Georgia; body Verdana')
})

test('the Office theme with its own values declares nothing', async () => {
  const { summary } = await readDeck(await deckA({ theme: officeTheme }), 1)
  assert.ok(summary)
  assert.ok(!summary.includes('Theme colours, declared'))
  assert.ok(!summary.includes('Theme fonts, declared'))
})

test('Office values in a renamed scheme are declared', async () => {
  const { summary } = await readDeck(await deckA({ theme: { ...officeTheme, name: 'Acme' } }), 1)
  assert.ok(summary)
  assert.ok(summary.includes('accent1 #4472C4'))
  assert.ok(summary.includes('Theme fonts, declared: heading Calibri Light; body Calibri'))
})

test('each default theme of Office declares nothing', () => {
  const office2013 = { ...officeTheme.colors, accent1: '5B9BD5', accent5: '4472C4' }
  const office2007 = { dk2: '1F497D', lt2: 'EEECE1', accent1: '4F81BD', accent5: '4BACC6', hlink: '0000FF' }
  for (const [colorScheme, fontScheme, colors, major, minor] of [
    ['Office', 'Office', office2013, 'Calibri Light', 'Calibri'],
    ['Office', 'Office', office2007, 'Calibri', 'Calibri'],
    ['Office 2007-2010', 'Cambria-Calibri', office2007, 'Cambria', 'Calibri'],
    ['Office 2013 - 2022', 'Office 2013 - 2022', officeTheme.colors, 'Calibri Light', 'Calibri'],
    ['Office 2013 - 2022 Theme', 'Office 2013 - 2022 Theme', officeTheme.colors, 'Calibri Light', 'Calibri'],
  ]) {
    const values = Object.fromEntries(Object.entries(colors).map(([slot, value]) => [slot, `#${value}`]))
    assert.deepEqual(declaredThemeLines({ colorScheme, fontScheme, colors: values, major, minor }), [], colorScheme)
  }
})

test('a changed slot of the Office scheme is declared alone', () => {
  const lines = declaredThemeLines({
    colorScheme: ' Office ',
    fontScheme: 'Office Theme',
    colors: { dk1: '#000000', accent1: '#C8553D', accent2: '#E97132' },
    major: 'Georgia',
    minor: 'Aptos',
  })
  assert.deepEqual(lines, ['Theme colours, declared: accent1 #C8553D', 'Theme fonts, declared: heading Georgia'])
  assert.deepEqual(
    declaredThemeLines({ colorScheme: 'Office', fontScheme: 'Office', colors: {}, major: null, minor: null }),
    [],
  )
})
```

Add `designSystemReadingInput` and `designSystemReadingInstructions` from `../lib/types/modules/design-systems/design-systems.prompts.js` to the imports. Import `builtInDesignCatalog` from `@deckagent/design`. Add this test at the end of the file:

```js
test('the declared theme stays in the prompt when a guideline fills the limit', () => {
  const guide = { name: 'guide.md', parts: [{ label: 'lines 1-1', text: 'Accent #AA0000.' + 'x'.repeat(240000) }] }
  const text = 'Theme colours, declared: accent1 #0B6E4F\nTheme fonts, declared: heading Georgia; body Verdana\nText colours: #123456'
  const deck = { name: 'brand.pptx', parts: [{ label: 'style summary', text }] }
  for (const order of [[guide, deck], [deck, guide]]) {
    const prompt = designSystemReadingInput('Keep this.', order)
    const kept = prompt.supplied.find(file => file.name === 'brand.pptx')?.parts[0]?.text ?? ''
    assert.ok(kept.includes('Theme colours, declared: accent1 #0B6E4F'))
    assert.ok(kept.includes('Theme fonts, declared: heading Georgia; body Verdana'))
  }
  const instructions = designSystemReadingInstructions(builtInDesignCatalog.designSystems[0])
  assert.ok(instructions.includes('"Theme colours, declared: "'))
  assert.ok(instructions.indexOf('Theme colours, declared: ') < instructions.indexOf('style summary counts'))
})
```

- [x] **Step 2: Run the tests and check the failures**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/pptx-inheritance.test.mjs`
Expected: FAIL. Exit code 1. The output contains `does not provide an export named 'declaredThemeLines'`. The file stops at the import, so no test of the file runs.

- [x] **Step 3: Implement `declaredThemeLines` and use it in `readPptxStyle`**

Put the table of Office values in `ooxml-theme.ts` as constants. Apply the decisions of this task, also the rule for `priority`.

- [x] **Step 4: Run the tests and the checks**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/pptx-inheritance.test.mjs apps/host/tests/pptx-styles.test.mjs apps/host/tests/pptx-slides.test.mjs apps/host/tests/design-system-review-rules.test.mjs`
Expected: PASS. Exit code 0, `# fail 0` and `# todo 2`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 test:design-systems`
Expected: exit code 0, or only failures that obey the suite baseline of the README.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. In the report, add the table `Summary lines` with the columns `Theme | Line 1 | Line 2` for `syntheticTheme`, `officeTheme` and `officeTheme` renamed `Acme`.
