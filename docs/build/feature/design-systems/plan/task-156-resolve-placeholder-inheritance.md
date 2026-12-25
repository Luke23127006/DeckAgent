# Task 156: Resolve placeholder inheritance

Read this file to learn the steps of Task 156, which resolves the box, size, colour and font of slide text through inheritance.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (FR-099.e, FR-099.i, FR-163)
- `docs/build/feature/design-systems/reports/task-136-measure-the-powerpoint-oracle.md` (the tables `Oracle` and `Capabilities`)
- `apps/host/src/modules/design-systems/pptx-pictures.ts` (`readPptxStyle`, `slideText`, `targets`, `styleParser`, `child`, `number`, `list`)
- `apps/host/tests/fixtures/synthetic-pptx.mjs` (`fill`, `textShape`, `presentation`, `master`, `layout`, `slide`, `themePart`, `syntheticPptx`)
- `apps/host/tests/pptx-inheritance.test.mjs` (the four tests with `{ todo }` about the master, the theme font, the master colour and the layout box)
- `apps/host/tests/pptx-styles.test.mjs` (the exact summary)
- `.agents/skills/tdd/SKILL.md` (Rules of the loop)

**Files:**
- Create: `apps/host/src/modules/design-systems/ooxml-theme.ts`
- Create: `apps/host/src/modules/design-systems/pptx-inheritance.ts`
- Change: `apps/host/src/modules/design-systems/pptx-pictures.ts` (`styleParser`, `shapeText`, `slideText` and the font and colour tally of `readPptxStyle`)
- Change: `apps/host/src/tools/sources/attachment-extraction.ts` (the options of the `XMLParser` of the XML parts)
- Change: `apps/host/tests/fixtures/synthetic-pptx.mjs` (`fill`, `textShape`, `presentation`, `slide`)
- Test: `apps/host/tests/pptx-inheritance.test.mjs`

**Interfaces:**
- Produces in `ooxml-theme.ts`. Later tasks use these names without change:

```ts
export type ThemeSlot = 'dk1' | 'lt1' | 'dk2' | 'lt2' | 'accent1' | 'accent2' | 'accent3' | 'accent4' | 'accent5' | 'accent6' | 'hlink' | 'folHlink'
export interface OoxmlTheme {
  readonly colorScheme: string
  readonly fontScheme: string
  readonly colors: Readonly<Partial<Record<ThemeSlot, string>>>
  readonly major: string | null
  readonly minor: string | null
}
export function readOoxmlTheme(xml: string): OoxmlTheme | null
```

- Move the helpers `isRecord`, `child`, `number`, `list` and `hex` from `pptx-pictures.ts` to `ooxml-theme.ts`, and export them there. Import them in `pptx-pictures.ts` and in `pptx-inheritance.ts`. `pptx-inheritance.ts` does not import `pptx-pictures.ts`, because that makes an import cycle.
- Produces in `pptx-inheritance.ts`:

```ts
export interface ResolvedRun { readonly size: number | undefined; readonly colour: string | null; readonly font: string | null }
export interface PptxResolver {
  box(slidePath: string, shape: unknown): readonly [number, number, number, number] | undefined
  run(slidePath: string, shape: unknown, paragraph: unknown, run: unknown): ResolvedRun
}
export function pptxResolver(files: ReadonlyMap<string, Uint8Array>): PptxResolver
```

- Units: `box` gives `[x, y, cx, cy]` in EMU. `ResolvedRun.size` is in 1/100 pt, as `a:rPr@sz`. `slideText` divides the box by the slide size and converts the size with `pxOf`.
- Keep `readPptxStyle(bytes: Uint8Array): Promise<PptxStyle>` and the fields of `PptxSlideText`. Do not add a field.

**STOP when:** a test of a slide frame or a slide layout has another result, because more text boxes now have a position. A test in `apps/host/tests/pptx-styles.test.mjs`, `pptx-slides.test.mjs` or `pptx-pictures.test.mjs` fails after Step 4. A test of `apps/host/tests/attachment-parser.test.mjs` fails after the change of `trimValues`: record the test and the text.

**Forbidden:** resolve a fill, stroke, corner radius, group, table, chart or slide background through inheritance (README decision Capability gate).

- [x] **Step 1: Write the failing tests**

In `apps/host/tests/fixtures/synthetic-pptx.mjs`, change `fill({ scheme, srgb })` to `fill({ scheme, srgb, lumMod })`. When `lumMod` is a number, put `<a:lumMod val="${lumMod}"/>` inside the colour element. Add `lumMod` to the comment of `syntheticPptx`. In `placeholder`, when `text` is an array, write one `a:r` for each item, each with the same `properties`. Add this to the comment.

Rename `placeholder` to `textShape`, with the kinds `title`, `body` and `label`. A `label` is a shape without `p:ph`, and a slide can contain one. Add two options. `paragraph` has the form of `run` and writes `a:pPr/a:defRPr`. `fontRef: { idx, scheme }` writes `p:style`. In `presentation`, write `p:defaultTextStyle` with `sz="1800"`, `tx1` and `+mn-lt`.

In `apps/host/tests/pptx-inheritance.test.mjs`, remove `{ todo }` from these four tests: `a placeholder keeps the box and the colour of the master`, `a theme font gives its name`, `a master colour replaces the theme colour` and `a layout box replaces the master box`. Keep the `todo` constant and the two other `{ todo }` tests. Add this import after the other imports:

```js
import { readOoxmlTheme } from '../lib/types/modules/design-systems/ooxml-theme.js'
```

Add these three tests after `a layout box replaces the master box`:

```js
test('a colour with a transform is not resolved', async () => {
  const data = await deckA({ masterTitleColor: { scheme: 'tx2', lumMod: 75000 } })
  const { slides } = await readDeck(data, 1)
  const texts = slides[0]?.texts
  assert.ok(texts?.length === 2)
  assert.equal(texts[0].colour, null)
  assert.equal(texts[1].colour, '#222222')
})

test('the theme gives its scheme names, its colours and its fonts', () => {
  const a = 'http://schemas.openxmlformats.org/drawingml/2006/main'
  const xml = `<a:theme xmlns:a="${a}" name="Brand"><a:themeElements>
    <a:clrScheme name="Brand colours"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1>
    <a:lt1><a:srgbClr val="ffffff"/></a:lt1><a:accent1><a:srgbClr val="0B6E4F"/></a:accent1></a:clrScheme>
    <a:fontScheme name="Brand fonts"><a:majorFont><a:latin typeface="Georgia"/></a:majorFont>
    <a:minorFont><a:latin typeface=""/></a:minorFont></a:fontScheme>
  </a:themeElements></a:theme>`
  assert.deepEqual(readOoxmlTheme(xml), {
    colorScheme: 'Brand colours',
    fontScheme: 'Brand fonts',
    colors: { dk1: '#000000', lt1: '#FFFFFF', accent1: '#0B6E4F' },
    major: 'Georgia',
    minor: null,
  })
  assert.equal(readOoxmlTheme('<root/>'), null)
})

test('the space at the end of a run stays in the slide text', async () => {
  const data = await syntheticPptx({ slides: [{ title: { text: ['Growth ', '2026 & more'] } }] })
  const { slides } = await readDeck(data, 1)
  assert.equal(slides[0]?.texts[0]?.text, 'Growth 2026 & more')
  const parsed = await extractAttachment('growth.pptx', data)
  assert.ok(parsed.parts.some(part => part.text.includes('Growth 2026 & more')))
})
```

Add three more tests with the values that PowerPoint gives through COM:

| Test | Values |
| --- | --- |
| `a shape takes its font and colour from its font reference, else from the default text style` | A label with `major` and `lt1`: Georgia, `#FFFFFF`. With `none` and `accent4`: Verdana, `#3D5A80`. Without `fontRef`: Verdana, `#222222`. All are 24 px |
| `a list style of the layout has priority over the font reference of the slide` | A title with `minor` and `accent2`: Verdana, `#C8553D`. With `accent3` in the list style of the layout: Verdana, `#F2A541` |
| `the default run properties of a paragraph come after the run and before the list style` | A title with `accent3` in its list style and `a:pPr/a:defRPr` Arial, 3200, `C8553D`: Arial 43 px, `#C8553D`. With run properties: the run values |

- [x] **Step 2: Run the tests and check the failures**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/pptx-inheritance.test.mjs`
Expected: FAIL. The build passes. `node --test` gives exit code 1, and the output contains `ERR_MODULE_NOT_FOUND` and `ooxml-theme.js`. The file stops at the import, so no test of the file runs.

- [x] **Step 3: Implement `readOoxmlTheme` and `pptxResolver`**

`readOoxmlTheme`: read `a:theme/a:themeElements`. Find the root with `child(parsed, 'a:theme')`, because the XML declaration can give the first key `?xml`. Return `null` when that root is not an object. `colorScheme` and `fontScheme` are the `name` attributes of `a:clrScheme` and `a:fontScheme`, or `''`. A slot takes `a:srgbClr@val`, else `a:sysClr@lastClr`, as `#` and 6 upper-case hex digits. Leave out a slot without a valid value. `major` and `minor` are `a:majorFont/a:latin@typeface` and `a:minorFont/a:latin@typeface`. An empty typeface gives `null`.

`pptxResolver`: the relationship of type `.../slideLayout` of a slide gives its layout. The relationship of type `.../slideMaster` of the layout gives the master. The relationship of type `.../theme` of the master gives the theme. Parse each part one time with an `XMLParser` that has the options of `styleParser` in `pptx-pictures.ts`, and that also makes `Relationship` an array. A relationship target that starts with `/` starts at the package root: remove the `/`. Join another target with the folder of the part, as `targets` does.

Placeholder match. A shape is a placeholder when `p:nvSpPr/p:nvPr/p:ph` exists. The parser gives `''` for an empty `<p:ph/>`: that is a placeholder without `type` and `idx`. Normalize the type of `p:ph`:

| Signal | Normalized type |
| --- | --- |
| `type` is `title` or `ctrTitle` | `title` |
| `type` is `body`, `subTitle` or `obj`, or `p:ph` has no `type` | `body` |
| `type` is `dt`, `ftr`, `sldNum` or `hdr` | the same value |
| No row matches | no match. Use only the own values of the shape |

A slide placeholder matches the layout placeholder with the same `idx` when the slide placeholder has `idx`. Else it matches the layout placeholder with the same normalized type. A layout placeholder matches the master placeholder with the same normalized type.

`box`: the own `p:spPr/a:xfrm` when it has all four numbers. Else the box of the matching layout placeholder. Else the box of the matching master placeholder. Else `undefined`.

`run`: the level is `a:pPr@lvl` plus 1, or 1. Resolve each of `sz`, the colour and the Latin font alone. The first source that defines the property gives its value:

1. `a:rPr` of the run.
2. `a:pPr/a:defRPr` of the paragraph.
3. `p:txBody/a:lstStyle/a:lvl<level>pPr/a:defRPr` of the shape, then of the matching layout placeholder, then of the matching master placeholder.
4. `p:style/a:fontRef` of the same three shapes, in the same order. `idx` `major` gives the font `+mj-lt`, and `minor` gives `+mn-lt`. Another `idx` gives no font. The colour is the child element of `a:fontRef`.
5. For a placeholder: `p:txStyles/p:titleStyle` of the master for the type `title`, `p:bodyStyle` for `body`, `p:otherStyle` for the other types, at `a:lvl<level>pPr/a:defRPr`. For a shape that is not a placeholder: `p:defaultTextStyle/a:lvl<level>pPr/a:defRPr` of `ppt/presentation.xml`.

Colour of a level that has a fill element:

| Signal | Colour |
| --- | --- |
| The fill is `a:noFill`, `a:gradFill`, `a:blipFill`, `a:pattFill` or `a:grpFill` | `null`. Do not read the next level |
| The colour element has a child element (for example `a:lumMod`) | `null`. Do not read the next level |
| `a:srgbClr@val` is 6 hex digits | `#` and the upper-case value |
| `a:schemeClr@val` is `bg1`, `tx1`, `bg2` or `tx2` | Map it through `a:overrideClrMapping` of `p:clrMapOvr` of the slide, else of the layout, else through `p:clrMap` of the master. Then take the theme slot |
| `a:schemeClr@val` is a `ThemeSlot` | The theme slot |
| No row matches | `null`. Do not read the next level |

Font: `+mj-lt` gives `major` of the theme, `+mn-lt` gives `minor`. Another typeface that starts with `+` gives `null`. An empty typeface does not define the font.

Run text. Add `stopNodes: ['*.a:t']` to the options of `styleParser`, so that the parser keeps the spaces of each `a:t`. Add `runText(value: unknown): string` to `pptx-pictures.ts`. It gives `''` for a value that is not a string. It decodes `&lt;`, `&gt;`, `&quot;`, `&apos;`, `&#<decimal>;` and `&#x<hex>;`, and then `&amp;`. Use `runText` for each `a:t` in `shapeText` and in `slideText`. Keep the join of the runs with `''` and of the paragraphs with `' '`, and the `trim` of the full text. In `attachment-extraction.ts`, add `trimValues: false` to the `XMLParser` options, so that the prompt text keeps the space at the end of a run.

- [x] **Step 4: Use the resolver in `readPptxStyle`**

Make one `pptxResolver(files)` for each call of `readPptxStyle`. In `slideText`, take the box from `box`. Take the size, the colour and the font of the first run from `run`, with the `a:p` that contains that run. A size of `undefined` gives `0`. In the tally of `readPptxStyle`, count each run of a slide with a resolved size as `<font> <px> px`, with `unknown font` when the font is `null`. Count the resolved colour of each run when it is not `null` and the slide has no full-slide picture. Do not change the shape fills.

- [x] **Step 5: Run the tests and the checks**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/pptx-inheritance.test.mjs apps/host/tests/pptx-styles.test.mjs apps/host/tests/pptx-slides.test.mjs apps/host/tests/pptx-pictures.test.mjs apps/host/tests/attachment-parser.test.mjs apps/host/tests/attachment-errors.test.mjs`
Expected: PASS. Exit code 0, `# fail 0` and `# todo 2`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 test:design-systems`
Expected: exit code 0, or only failures that obey the suite baseline of the README.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
