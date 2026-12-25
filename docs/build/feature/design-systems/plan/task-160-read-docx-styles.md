# Task 160: Read DOCX styles

Read this file to learn the steps of Task 160, which adds declared Word styles to a brand file.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (file text, summaries, priority and citations, FR-099.e, FR-099.i, FR-163 and FR-168)
- `apps/host/src/tools/sources/attachment-extraction.ts` (`container`, `xml` and the DOCX branch of `extract`)
- `apps/host/src/modules/design-systems/brand-files.store.ts` (`BrandFileStore.upload` and `readFiles`), `apps/host/src/modules/design-systems/ooxml-theme.ts` (`OoxmlTheme`, `readOoxmlTheme` and `declaredThemeLines`)
- `apps/host/src/modules/design-systems/design-systems.prompts.ts` (`priority` and `designSystemReadingInstructions`)
- `apps/host/src/modules/design-systems/design-evidence.ts` (`themeMethods`, `fragmentHas` and `checkCitations`)
- `apps/host/tests/design-system-creation.test.mjs` (`createProposals`, `reading`, `input` and `system`), `packages/presentation/design/src/theme.ts` (neutral theme)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md`, `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (Rules of the loop), `.agents/skills/asd-ste100/SKILL.md` (Core Rewrite Rules)
- `.agents/skills/codebase-design/SKILL.md` (DeckAgent compatibility and Principles)

**Files:**
- Create: `apps/host/src/modules/design-systems/docx-styles.ts` (read the three optional XML parts)
- Create: `apps/host/src/modules/design-systems/ooxml-parts.ts` (move `entries` from `pptx-pictures.ts`)
- Change: `apps/host/src/modules/design-systems/pptx-pictures.ts` (the import of `ooxmlParts`), `apps/host/src/modules/design-systems/ooxml-theme.ts` (`declaredTheme`)
- Change: `apps/host/src/modules/design-systems/brand-files.store.ts` (`BrandFileStore.upload`)
- Change: `apps/host/src/modules/design-systems/design-systems.prompts.ts` (`priority` and `designSystemReadingInstructions`)
- Change: `apps/host/src/modules/design-systems/design-evidence.ts` (`themeMethods`)
- Test: `apps/host/tests/design-system-creation.test.mjs` (header, imports and DOCX test)

**Interfaces:**
- Uses: `readOoxmlTheme(xml: string): OoxmlTheme | null`, `declaredThemeLines(theme: OoxmlTheme): readonly string[]`.
- Uses: `OoxmlTheme.colors`, `major`, `minor`, `ThemeSlot` and `BrandFileStore.readFiles(setupId: string): readonly BrandTextFile[]`.
- Produces in `ooxml-parts.ts`: `export function ooxmlParts(bytes: Uint8Array, accepts?: (name: string) => boolean): Promise<Map<string, Uint8Array>>`.
- Produces in `ooxml-theme.ts`: `export function declaredTheme(theme: OoxmlTheme): OoxmlTheme`, the theme without its Office defaults.
- Produces in `docx-styles.ts`: `export function readDocxStyle(bytes: Uint8Array): Promise<string | null>`.
- Keep `priority(name: string, label: string, line: string): 0 | 1 | 2 | 3` and `designSystemReadingInstructions(from: DesignSystem): string`.
- Keep `themeMethods(p: DesignSystemProposal, edited: readonly string[]): Partial<Record<DesignSystemThemeRole, string>>`.

**STOP when:** Task protocol only.

**Forbidden:** Change the general attachment parser. Install a font. Read an owner file. Add a binary fixture. Add non-ASCII literals or comments to source code. Use `\uXXXX` for non-ASCII data.

- [x] **Step 1: Write the failing test**

Add the DOCX citation checks (FR-163 and FR-168) and the neutral heading size from `theme.ts` to the test header. Add the import with the other imports. Append the test.

```js
import { TextReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js'

test('DOCX declarations precede the text and keep their source', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const files = new BrandFileStore({ parse: ({ name, bytes, brandFile }) => extractAttachment(name, bytes, { brandFile }) })
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
  const theme = `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements>
    <a:clrScheme name="Brand"><a:dk2><a:srgbClr val="1F2A44"/></a:dk2><a:accent1><a:srgbClr val="0b6e4f"/></a:accent1></a:clrScheme>
    <a:fontScheme name="Brand"><a:majorFont><a:latin typeface="Georgia"/></a:majorFont>
    <a:minorFont><a:latin typeface="Verdana"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>`
  const style = (id, name, fields) =>
    `<w:style w:type="paragraph" w:styleId="${id}">${name && `<w:name w:val="${name}"/>`}<w:rPr>${fields}</w:rPr></w:style>`
  const styles = `<w:styles ${ns}>` +
    style('Binhthng', 'Normal', '<w:rFonts w:asciiTheme="minorHAnsi"/><w:sz w:val="21"/><w:color w:val="112233"/>') +
    style('Tiu', 'Title', '<w:rFonts w:ascii="Alegreya"/><w:sz w:val="60"/><w:color w:val="ab12cd"/>') +
    style('u1', 'heading 1', '<w:rFonts w:asciiTheme="majorHAnsi"/><w:sz w:val="48"/><w:color w:themeColor="accent1" w:val="BBBBBB"/>') +
    style('Heading2', '', '<w:rFonts w:hAnsi="Arial"/><w:sz w:val="36"/><w:color w:val="auto"/>') +
    style('Heading3', 'My Style', '<w:color w:val="DEADBE"/>') +
    style('u3', 'heading 3', '<w:sz w:val="0"/><w:color w:themeColor="text2" w:val="BBBBBB"/>') +
    style('u4', 'heading 4', '<w:color w:val="CCCCCC"/>') + '</w:styles>'
  // Word 2016 writes these values in a document without a design.
  const defaults = `<w:styles ${ns}>` + style('u1', 'heading 1', '<w:rFonts w:asciiTheme="majorHAnsi"/>' +
    '<w:color w:val="2F5496" w:themeColor="accent1" w:themeShade="BF"/><w:sz w:val="32"/>') + '</w:styles>'
  const office = theme.replaceAll('name="Brand"', 'name="Office"').replace('1F2A44', '44546A').replace('0b6e4f', '4472C4')
    .replace('Georgia', 'Calibri Light').replace('Verdana', 'Calibri')
  async function upload(name, extra) {
    const writer = new ZipWriter(new Uint8ArrayWriter())
    const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'
    await writer.add('[Content_Types].xml', new TextReader(`<Types><Override PartName="/word/document.xml" ContentType="${type}"/></Types>`))
    await writer.add('word/document.xml', new TextReader(`<w:document ${ns}><w:body><w:p><w:r><w:t>Guide</w:t></w:r></w:p></w:body></w:document>`))
    for (const [part, xml] of extra) await writer.add(part, new TextReader(xml))
    const bytes = await writer.close()
    return files.upload({ sessionId: 'import', name, expectedRevision: 0,
      bytes: (async function* () { yield bytes })(), signal: new AbortController().signal })
  }
  const view = await upload('Guide.DOCX', [['word/styles.xml', styles], ['word/theme/theme1.xml', theme]])
  assert.equal(view.state, 'ready')
  await upload('plain.docx', [['word/styles.xml', defaults], ['word/theme/theme1.xml', office]])
  await upload('damaged.docx', [['word/styles.xml', '<broken>'], ['word/theme/theme1.xml', theme]])
  const [guide, plain, damaged] = files.readFiles('import')
  assert.equal(guide.parts[0].label, 'style summary', 'DOCX_DECLARATIONS_MISSING')
  assert.deepEqual(guide.parts[0].text.split('\n'), [
    'Theme colours, declared: dk2 #1F2A44; accent1 #0B6E4F',
    'Theme fonts, declared: heading Georgia; body Verdana',
    'Title, declared: Alegreya, 30 pt, #AB12CD',
    'Heading 1, declared: Georgia, 24 pt, #0B6E4F',
    'Heading 2, declared: Arial, 18 pt',
    'Heading 3, declared: #1F2A44',
    'Normal, declared: Verdana, 10.5 pt, #112233',
  ])
  assert.deepEqual(guide.parts.slice(1), [{ label: 'lines 1-1', text: 'Guide' }])
  assert.deepEqual(plain.parts, [{ label: 'lines 1-1', text: 'Guide' }])
  assert.equal(damaged.parts[0].text, 'Theme colours, declared: dk2 #1F2A44; accent1 #0B6E4F\nTheme fonts, declared: heading Georgia; body Verdana')
  const at = { file: 'Guide.DOCX', location: 'style summary' }
  const runs = createProposals(db.db, system(db.db), files, {
    ...reading, theme: { 'color.accent': '#0B6E4F', 'type.heading': 24 },
    fileSources: { 'color.accent': at, 'type.heading': at },
  })
  const { proposal: p } = decodeDesignSystemProposalView(await runs.start(input))
  assert.equal(p.review.methods['color.accent'], 'docx.declared')
  // A size of a printed page is not a slide size, so the size of the starting design system stays.
  assert.equal(p.sources['type.heading'], 'kept')
  assert.equal(p.theme['type.heading'], 36)
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^DOCX declarations' apps/host/tests/design-system-creation.test.mjs`
Expected: FAIL. The build and imports succeed. The test runs and gives exit code 1, `# fail 1` and `DOCX_DECLARATIONS_MISSING`.

- [x] **Step 3: Implement `readDocxStyle(bytes: Uint8Array): Promise<string | null>`**

- Call the reader only after the parser accepts a top-level DOCX with text. The parser checks the archive, its signatures and its limits. So `readDocxStyle` reads the same bytes with `ooxmlParts`. On an archive failure, return `null`. Do not change the original parser result.
- Read only `word/styles.xml`, `word/theme/theme1.xml` and `word/settings.xml`. Decode each part separately as strict UTF-8.
- Ignore a missing part, a decoding error, a DOCTYPE, an ENTITY or a failed `XMLValidator.validate`. Preserve each other part.
- Parse styles with `XMLParser`. Keep attributes with prefix `@_` and string values. Make `w:style` an array.
- Call `readOoxmlTheme` on the theme XML. Start with `declaredThemeLines` for a valid theme. Resolve a reference only in `declaredTheme`. This excludes Office defaults (FR-163).
- Read `w:styles/w:style` of type `paragraph`. The identity is `w:name@w:val`, or `w:styleId` when there is no name. Remove its spaces and convert it to lower case. Keep the first style per identity. Ignore all other identities. Word translates `w:styleId`. For example, the Vietnamese Word writes `u1` for `heading 1`. The name of a built-in style is always English.
- Emit these five pairs in order. Use `title -> Title`, `heading1 -> Heading 1`, `heading2 -> Heading 2`, `heading3 -> Heading 3`, `normal -> Normal`.
- Use only direct `w:rPr` fields. Apply the first matching row per field. A missing field contributes nothing.

| Signal | Action |
| --- | --- |
| `w:rFonts` has `w:asciiTheme` or `w:hAnsiTheme` | Use the first in that order. Resolve `majorAscii` and `majorHAnsi` to major, `minorAscii` and `minorHAnsi` to minor. Omit unresolved names. |
| `w:rFonts` has a literal font | Use the first nonempty trimmed value of `w:ascii` and `w:hAnsi`. Replace each whitespace run with one space. |
| `w:sz@w:val` is a positive decimal integer | Divide by 2 and add ` pt`. |
| `w:color` has `w:themeTint` or `w:themeShade` | Omit the colour. |
| `w:color` has `w:themeColor` | Resolve `background1`, `text1`, `background2` and `text2` with `bg1`, `t1`, `bg2` and `t2` of `w:clrSchemeMapping` in `word/settings.xml`. The defaults are `light1`, `dark1`, `light2` and `dark2`. Then resolve `dark1/2` to `dk1/2`, `light1/2` to `lt1/2`, `hyperlink` to `hlink` and `followedHyperlink` to `folHlink`. Use exact accent slots. Omit unresolved colours. |
| `w:color@w:val` has six hex digits | Add `#` and use upper case. |
| No row matches | Add the item to the report. Do not change it. |

The size is for a printed page. A slide of 1280 px with 11 pt text (15 px) is not readable, and the starting design system has 24 px. So the line has no px, and `checkCitations` rejects a size from it. A style with only a size gives no line, because Word writes default sizes.
Use the order and separators in the test. Omit empty fields and rows. Join the lines with `\n`. Return `null` for no lines.

- [x] **Step 4: Supply declared evidence**

- Prepend a non-null summary as `{ label: 'style summary', text: summary }`. Keep all original parts.
- In `priority` keep the two priority 0 prefixes for `label === 'style summary'`. These are `Theme colours, declared: ` and `Theme fonts, declared: `. Also return 0 for every line of that label when `name.toLowerCase().endsWith('.docx')`. Check both rules before the general `style summary` rule. Keep priority 1 for observed PPTX counts. Keep other labels unchanged.
- In `themeMethods` use `docx.declared` for a DOCX summary citation. Keep the PPTX method.
- Add this text to `designSystemReadingInstructions`. `A DOCX style summary gives declared values. They are its theme and the font and colour of its styles. Give them the same priority as explicit guideline values. User words take priority. Cite style summary. Its point sizes are for a printed page, so do not use them for a slide size. A font name supplies no font file.`
- Keep the exact citation checks and the rules for missing fonts. A DOCX declaration and a different explicit value for the same role and scope follow UC-010.A7. Do not derive a mandatory rule from a style.

- [x] **Step 5: Run the tests and the checks**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-creation.test.mjs apps/host/tests/design-system-files.test.mjs apps/host/tests/pptx-inheritance.test.mjs`
Expected: PASS. Exit code 0 and `# fail 0`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 test:design-systems`
Expected: exit code 0, or only failures that meet the suite baseline in Global Constraints. Record each retry.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
