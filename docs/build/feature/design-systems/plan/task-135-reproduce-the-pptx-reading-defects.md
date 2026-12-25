# Task 135: Reproduce the PPTX reading defects

Read this file to add a synthetic PPTX builder and one test for each PPTX reading defect.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/tests/fixtures/sample-pptx.mjs` (the zip writing and the part templates)
- `apps/host/src/modules/design-systems/pptx-pictures.ts` (the functions `readPptxStyle`, `readPptxPictures` and the type `PptxStyle`)
- `apps/host/src/modules/design-systems/brand-files.store.ts` (the constructor and the method `upload`)
- `docs/conventions/testware.md`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Create: `apps/host/tests/fixtures/synthetic-pptx.mjs`
- Create: `apps/host/tests/pptx-inheritance.test.mjs`
- Change: `package.json` (the script `test:design-systems`)

**Interfaces:**
- Uses: `readPptxStyle(bytes: Uint8Array): Promise<PptxStyle>`, `readPptxPictures`, `BrandFileStore` from `apps/host/lib/types/modules/design-systems/index.js`. `encodePng` from `scripts/lib/png.mjs`.
- Produces: `syntheticTheme`, `officeTheme` and `syntheticPptx(options): Promise<Uint8Array>` in `apps/host/tests/fixtures/synthetic-pptx.mjs`. Task 136 uses them. The results stay provisional until Task 136 shows that PowerPoint opens the builder output without a repair.

**STOP when:** Step 3 gives a value of `todo` other than 7, or a value of `fail` other than 0.

**Forbidden:** Change production code. Remove the `todo` option. Use `assert` in a precondition.

- [x] **Step 1: Write the builder**

Create `apps/host/tests/fixtures/synthetic-pptx.mjs`. Write zip files with `@zip.js/zip.js`, as `sample-pptx.mjs` does.

```js
export const syntheticTheme = {
  name: 'Synthetic', major: 'Georgia', minor: 'Verdana',
  colors: { dk1: '222222', lt1: 'FFFFFF', dk2: '1F2A44', lt2: 'EEF1F5', accent1: '0B6E4F', accent2: 'C8553D',
    accent3: 'F2A541', accent4: '3D5A80', accent5: '98C1D9', accent6: '6C757D', hlink: '0563C1', folHlink: '954F72' },
}
export const officeTheme = {
  name: 'Office Theme', major: 'Calibri Light', minor: 'Calibri',
  colors: { dk1: '000000', lt1: 'FFFFFF', dk2: '44546A', lt2: 'E7E6E6', accent1: '4472C4', accent2: 'ED7D31',
    accent3: 'A5A5A5', accent4: 'FFC000', accent5: '5B9BD5', accent6: '70AD47', hlink: '0563C1', folHlink: '954F72' },
}
/**
 * options: { theme = syntheticTheme, size = { cx: 12192000, cy: 6858000 }, masterTitleColor = { scheme: 'tx2' },
 *   layoutTitle = null, slides, order = null }
 * masterTitleColor: { scheme: 'tx2' } or { srgb: 'RRGGBB' }. layoutTitle: { box: [x, y, cx, cy], scheme: 'accent1' } or null.
 * slides[i]: { title?: { text, box?: [x, y, cx, cy], run?: { font, size, srgb } }, body?: { text },
 *   picture?: { box: [x, y, cx, cy] } }. Sizes are EMU. run.size is in 1/100 pt. A slide part contains only the given items.
 * order: the part numbers of the slides in the order of p:sldIdLst, for example [2, 1]. null keeps 1, 2, ...
 */
export async function syntheticPptx(options) {}
```

Write the parts and the children in this order. A part that the table does not name is not in the package.

| Part | Content, in order |
| --- | --- |
| `[Content_Types].xml` | `Default` for `rels`, `xml` and `png`. One `Override` for each part below, with its content type |
| `_rels/.rels` | Relationship to `ppt/presentation.xml` |
| `ppt/presentation.xml` | `p:sldMasterIdLst` (`p:sldMasterId id="2147483648"`), `p:sldIdLst` (ids from 256, in `order`), `p:sldSz`, `p:notesSz cx="6858000" cy="9144000"` |
| `ppt/_rels/presentation.xml.rels` | Master, each slide, theme |
| `ppt/slideMasters/slideMaster1.xml` | `p:cSld` (title placeholder `type="title"` with `a:off x="838200" y="365125"` and `a:ext cx="10515600" cy="1325563"`, body placeholder `type="body" idx="1"` with `a:off x="838200" y="1825625"` and `a:ext cx="10515600" cy="4351338"`), `p:clrMap` (`bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2"`, each accent, `hlink` and `folHlink` to itself), `p:sldLayoutIdLst` (`p:sldLayoutId id="2147483649"`), `p:txStyles` |
| `p:txStyles` | `p:titleStyle` > `a:lvl1pPr` > `a:defRPr sz="4400"` with the fill from `masterTitleColor` and `a:latin typeface="+mj-lt"`. `p:bodyStyle` > `a:lvl1pPr` > `a:defRPr sz="2800"` with `a:schemeClr val="tx1"` and `a:latin typeface="+mn-lt"`. `p:otherStyle` > `a:lvl1pPr` > `a:defRPr` |
| `ppt/slideMasters/_rels/slideMaster1.xml.rels` | Layout, theme |
| `ppt/slideLayouts/slideLayout1.xml` | Title placeholder and body placeholder `idx="1"`, without `a:xfrm`. With `layoutTitle`: the title has its `a:xfrm` and `p:txBody` > `a:lstStyle` > `a:lvl1pPr` > `a:defRPr` > `a:solidFill` > `a:schemeClr` with `val` from `layoutTitle.scheme` |
| `ppt/slideLayouts/_rels/slideLayout1.xml.rels` | Master |
| `ppt/slides/slideN.xml` | For `title`: a title placeholder (with `a:xfrm` only when the options have `box`, with `a:rPr` only when they have `run`). For `body`: a body placeholder `idx="1"`. For `picture`: a `p:pic` with `a:blip r:embed` |
| `ppt/slides/_rels/slideN.xml.rels` | Layout, and the image when the options have `picture` |
| `ppt/media/imageN.png` | `encodePng({ width: 4, height: 4, data: Buffer.alloc(64, 120) })` |
| `ppt/theme/theme1.xml` | `a:clrScheme name` and `a:fontScheme name` from `theme.name`, the 12 colours, `a:majorFont` and `a:minorFont` with `a:latin`, `a:ea typeface=""`, `a:cs typeface=""`. `a:fmtScheme` with 3 items in each of `a:fillStyleLst`, `a:lnStyleLst`, `a:effectStyleLst` and `a:bgFillStyleLst` |

- [x] **Step 2: Write the tests**

Create `apps/host/tests/pptx-inheritance.test.mjs` with a header comment (behavior, environment, command, source: ECMA-376 inheritance of placeholders and theme, `docs/UCs/design-systems.md` FR-099.e, FR-163). Add `need(condition, what)`, which throws `new Error('Precondition failed: ' + what)`. Use `const round = n => Math.round(n * 10000) / 10000` for boxes. Make the store with `new BrandFileStore({ parse: ({ name, bytes }) => extractAttachment(name, bytes) }, readPptxPictures, readPptxStyle)`. `extractAttachment` is in `apps/host/lib/types/tools/sources/attachment-extraction.js`. Call `upload` with `sessionId: 'import'`, `expectedRevision: 0`, `signal: new AbortController().signal` and `bytes: (async function* () { yield data })()`.

`deckA` is `syntheticPptx({ slides: [{ title: { text: 'Title 1' }, body: { text: 'Body 1' } }] })`. `direct` is `{ text: 'Title 1', box: [609600, 457200, 10972800, 914400], run: { font: 'Arial', size: 3600, srgb: '3D5A80' } }`. In the todo tests, call `need` only for `slideCount`, which shows that the fixture is good. Check `summary` with `assert.ok` and the length of `texts` with `assert.ok` before an access, because a missing value is the defect.

| Test name | Todo | Input | Assertions |
| --- | --- | --- | --- |
| `the builder gives readable decks` | no | `deckA`, and the deck of the row `slides follow the presentation order` | `readPptxStyle` gives `slideCount` `1` and `2`. Each path in the first column of the table in Step 1, except `p:txStyles` and `ppt/media/imageN.png`, is a file in the zip |
| `direct formatting stays` | no | `{ slides: [{ title: direct }] }` | Text 0 with rounded box is `{ text: 'Title 1', x: 0.05, y: 0.0667, width: 0.9, height: 0.1333, size: 48, align: 'left', colour: '#3D5A80' }`. `summary` includes `Arial` |
| `a placeholder keeps the box and the colour of the master` | yes | `deckA` | `texts` has 2 items. Text 0 with rounded box is `{ text: 'Title 1', x: 0.0688, y: 0.0532, width: 0.8625, height: 0.1933, size: 59, align: 'left', colour: '#1F2A44' }`. Text 1 is `{ text: 'Body 1', x: 0.0688, y: 0.2662, width: 0.8625, height: 0.6345, size: 37, align: 'left', colour: '#222222' }` |
| `a theme font gives its name` | yes | `deckA` | `summary` includes `Georgia` and `Verdana`, and does not include `theme font` |
| `a master colour replaces the theme colour` | yes | `deckA` options and `masterTitleColor: { srgb: 'C8553D' }` | Text 0 has `colour` `#C8553D` |
| `a layout box replaces the master box` | yes | `deckA` options and `layoutTitle: { box: [838200, 2743200, 10515600, 1371600], scheme: 'accent1' }` | Text 0 gives `0.4` for rounded `y`, `0.2` for rounded `height` and `#0B6E4F` for `colour` |
| `slides follow the presentation order` | yes | `{ slides: [{ title: { ...direct, text: 'Title 1' } }, { title: { ...direct, text: 'Title 2' } }], order: [2, 1] }` | Slide 0, text 0 is `Title 2` |
| `an image-only PPTX is a usable brand file` | yes | `{ slides: [{ picture: { box: [0, 0, 12192000, 6858000] } }] }` uploaded as `brand.pptx` | The upload result has `state` `ready` |
| `a font file needs more than its first bytes` | yes | `Buffer.from('OTTO')` uploaded as `heading.otf` | The upload result has `state` `rejected` and `rejectionCode` `ATTACHMENT_UNREADABLE` |

- [x] **Step 3: Run the tests**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/pptx-inheritance.test.mjs`

Expected: exit code 0. The output contains `# todo 7` and `# fail 0`.

Write the table `Reproduction` with the columns `Test | Result`. Use this table for `Result`:

| Signal | Result |
| --- | --- |
| The line of a todo test starts with `not ok`, and its YAML block contains `code: 'ERR_ASSERTION'` | `reproduced` |
| The line of a todo test starts with `not ok`, and its YAML block contains another error | `fixture error`. STOP |
| The line of a todo test starts with `ok` | `not reproduced`. Add the test to the report. Do not change it |
| No row matches | Write `unknown` and add the line to the report |

- [x] **Step 4: Add the file to the suite**

In `package.json`, in the script `test:design-systems`, add `apps/host/tests/pptx-inheritance.test.mjs` directly after `apps/host/tests/pptx-styles.test.mjs`.

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 test:design-systems`

Expected: the suite baseline of Global Constraints.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
