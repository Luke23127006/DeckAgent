/**
 * Checks PPTX placeholder inheritance, direct formatting, slide order, page size and brand file acceptance.
 * Uses Node.js 22.19.0, the built Host in lib/, synthetic decks and a separate in-memory store for each upload.
 * Run corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/pptx-inheritance.test.mjs
 * Expected values come from ECMA-376 placeholder and theme inheritance, docs/UCs/design-systems.md (FR-099.e, FR-163)
 * and the examples in docs/build/feature/design-systems/plan/task-135-reproduce-the-pptx-reading-defects.md.
 * The Oracle table in docs/build/feature/design-systems/reports/task-136-measure-the-powerpoint-oracle.md
 * gives the first title for p6-order.pptx and a slide size of 720 by 540 pt for p8-size.pptx.
 * The default theme of Google Slides comes from public PPTX exports in 24 GitHub repositories, read on 26/12/2026. In 16
 * of them accent1 is #4285F4, in 3 it is #FFAB40, and 5 have colors of the user under the same name. All use Arial.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog } from '@deckagent/design'
import { Uint8ArrayReader, ZipReader } from '@zip.js/zip.js'
import {
  designSystemReadingInput,
  designSystemReadingInstructions,
} from '../lib/types/modules/design-systems/design-systems.prompts.js'
import { BrandFileStore, readPptxPictures, readPptxStyle } from '../lib/types/modules/design-systems/index.js'
import { declaredThemeLines, readOoxmlTheme } from '../lib/types/modules/design-systems/ooxml-theme.js'
import { AttachmentParser } from '../lib/types/tools/index.js'
import { extractAttachment } from '../lib/types/tools/sources/attachment-extraction.js'
import { officeTheme, syntheticPptx } from './fixtures/synthetic-pptx.mjs'

const deckA = (options = {}) =>
  syntheticPptx({ slides: [{ title: { text: 'Title 1' }, body: { text: 'Body 1' } }], ...options })

const direct = {
  text: 'Title 1',
  box: [609600, 457200, 10972800, 914400],
  run: { font: 'Arial', size: 3600, srgb: '3D5A80' },
}

const reversedDeck = () =>
  syntheticPptx({
    slides: [{ title: { ...direct, text: 'Title 1' } }, { title: { ...direct, text: 'Title 2' } }],
    order: [2, 1],
  })

function need(condition, what) {
  if (!condition) throw new Error('Precondition failed: ' + what)
}

async function readDeck(data, slideCount) {
  const style = await readPptxStyle(data)
  need(style.slideCount === slideCount, `expected ${slideCount} slides, got ${style.slideCount}`)
  return style
}

const round = n => Math.round(n * 10000) / 10000

const roundedBox = ({ x, y, width, height, ...text }) => ({
  ...text,
  x: round(x),
  y: round(y),
  width: round(width),
  height: round(height),
})

async function files(data) {
  const reader = new ZipReader(new Uint8ArrayReader(data), { useWebWorkers: false })
  try {
    return (await reader.getEntries()).filter(entry => !entry.directory).map(entry => entry.filename)
  } finally {
    await reader.close()
  }
}

function upload(name, data) {
  const store = new BrandFileStore(
    { parse: ({ name, bytes, brandFile }) => extractAttachment(name, bytes, { brandFile }) },
    readPptxPictures,
    readPptxStyle,
  )
  return store.upload({
    sessionId: 'import',
    name,
    expectedRevision: 0,
    signal: new AbortController().signal,
    bytes: (async function* () {
      yield data
    })(),
  })
}

test('the builder gives readable decks', async () => {
  const one = await deckA()
  const two = await reversedDeck()
  assert.equal((await readPptxStyle(one)).slideCount, 1)
  assert.equal((await readPptxStyle(two)).slideCount, 2)
  const common = [
    '[Content_Types].xml',
    '_rels/.rels',
    'ppt/presentation.xml',
    'ppt/_rels/presentation.xml.rels',
    'ppt/slideMasters/slideMaster1.xml',
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    'ppt/slideLayouts/slideLayout1.xml',
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
  ]
  assert.deepEqual(await files(one), [
    ...common,
    'ppt/slides/slide1.xml',
    'ppt/slides/_rels/slide1.xml.rels',
    'ppt/theme/theme1.xml',
  ])
  assert.deepEqual(await files(two), [
    ...common,
    'ppt/slides/slide1.xml',
    'ppt/slides/slide2.xml',
    'ppt/slides/_rels/slide1.xml.rels',
    'ppt/slides/_rels/slide2.xml.rels',
    'ppt/theme/theme1.xml',
  ])
})

test('direct formatting stays', async () => {
  const { slides, summary } = await readPptxStyle(await syntheticPptx({ slides: [{ title: direct }] }))
  const texts = slides[0]?.texts
  assert.ok(texts?.length > 0)
  assert.deepEqual(roundedBox(texts[0]), {
    text: 'Title 1',
    x: 0.05,
    y: 0.0667,
    width: 0.9,
    height: 0.1333,
    size: 48,
    align: 'left',
    colour: '#3D5A80',
  })
  assert.ok(summary)
  assert.ok(summary.includes('Arial'))
})

test('a placeholder keeps the box and the colour of the master', async () => {
  const { slides } = await readDeck(await deckA(), 1)
  const texts = slides[0]?.texts
  assert.ok(texts?.length === 2)
  assert.deepEqual(roundedBox(texts[0]), {
    text: 'Title 1',
    x: 0.0688,
    y: 0.0532,
    width: 0.8625,
    height: 0.1933,
    size: 59,
    align: 'left',
    colour: '#1F2A44',
  })
  assert.deepEqual(roundedBox(texts[1]), {
    text: 'Body 1',
    x: 0.0688,
    y: 0.2662,
    width: 0.8625,
    height: 0.6345,
    size: 37,
    align: 'left',
    colour: '#222222',
  })
})

test('a theme font gives its name', async () => {
  const { summary } = await readDeck(await deckA(), 1)
  assert.ok(summary)
  assert.ok(summary.includes('Georgia'))
  assert.ok(summary.includes('Verdana'))
  assert.ok(!summary.includes('theme font'))
})

test('a master colour replaces the theme colour', async () => {
  const data = await deckA({ masterTitleColor: { srgb: 'C8553D' } })
  const { slides } = await readDeck(data, 1)
  const texts = slides[0]?.texts
  assert.ok(texts?.length > 0)
  assert.equal(texts[0].colour, '#C8553D')
})

test('a layout box replaces the master box', async () => {
  const data = await deckA({ layoutTitle: { box: [838200, 2743200, 10515600, 1371600], scheme: 'accent1' } })
  const { slides } = await readDeck(data, 1)
  const texts = slides[0]?.texts
  assert.ok(texts?.length > 0)
  assert.equal(round(texts[0].y), 0.4)
  assert.equal(round(texts[0].height), 0.2)
  assert.equal(texts[0].colour, '#0B6E4F')
})

test('a colour with a transform is not resolved', async () => {
  const data = await deckA({ masterTitleColor: { scheme: 'tx2', lumMod: 75000 } })
  const { slides } = await readDeck(data, 1)
  const texts = slides[0]?.texts
  assert.ok(texts?.length === 2)
  assert.equal(texts[0].colour, null)
  assert.equal(texts[1].colour, '#222222')
})

test('a shape takes its font and colour from its font reference, else from the default text style', async () => {
  const label = { box: [914400, 457200, 3657600, 457200], text: 'Label' }
  const read = async fontRef => {
    const { slides, summary } = await readDeck(await syntheticPptx({ slides: [{ label: { ...label, fontRef } }] }), 1)
    const fonts = summary?.split('\n').find(line => line.startsWith('Fonts by size'))
    return { colour: slides[0]?.texts[0]?.colour, fonts: fonts?.slice(fonts.indexOf(': ') + 2) }
  }
  assert.deepEqual(await read({ idx: 'major', scheme: 'lt1' }), { colour: '#FFFFFF', fonts: 'Georgia 24 px: 1' })
  assert.deepEqual(await read({ idx: 'none', scheme: 'accent4' }), { colour: '#3D5A80', fonts: 'Verdana 24 px: 1' })
  assert.deepEqual(await read(undefined), { colour: '#222222', fonts: 'Verdana 24 px: 1' })
})

test('a list style of the layout has priority over the font reference of the slide', async () => {
  const title = { text: 'Title 1', fontRef: { idx: 'minor', scheme: 'accent2' } }
  const colour = async options => {
    const { slides, summary } = await readDeck(await syntheticPptx({ slides: [{ title }], ...options }), 1)
    assert.ok(summary?.includes('Verdana 59 px: 1'))
    return slides[0]?.texts[0]?.colour
  }
  assert.equal(await colour({}), '#C8553D')
  assert.equal(await colour({ layoutTitle: { scheme: 'accent3' } }), '#F2A541')
})

test('the default run properties of a paragraph come after the run and before the list style', async () => {
  const paragraph = { font: 'Arial', size: 3200, srgb: 'C8553D' }
  const title = { text: 'Title 1', scheme: 'accent3', paragraph }
  const inherited = await readDeck(await syntheticPptx({ slides: [{ title }] }), 1)
  assert.equal(inherited.slides[0]?.texts[0]?.colour, '#C8553D')
  assert.ok(inherited.summary?.includes('Arial 43 px: 1'))

  const own = await readDeck(await syntheticPptx({ slides: [{ title: { ...title, run: direct.run } }] }), 1)
  assert.equal(own.slides[0]?.texts[0]?.colour, '#3D5A80')
  assert.ok(own.summary?.includes('Arial 48 px: 1'))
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

test('slides follow the presentation order', async () => {
  const { slides } = await readDeck(await reversedDeck(), 2)
  const texts = slides[0]?.texts
  assert.ok(texts?.length > 0)
  assert.equal(texts[0].text, 'Title 2')
})

test('the sample keeps its four by three page size', async () => {
  const data = await syntheticPptx({ size: { cx: 9144000, cy: 6858000 }, slides: [{ title: direct }] })
  const store = new BrandFileStore(
    { parse: ({ name, bytes }) => extractAttachment(name, bytes) },
    readPptxPictures,
    readPptxStyle,
  )
  const file = await store.upload({
    sessionId: 'size',
    name: 'page.pptx',
    expectedRevision: 0,
    signal: new AbortController().signal,
    bytes: (async function* () {
      yield data
    })(),
  })
  need(file.state === 'ready', 'page.pptx is ready')
  const [page] = store.pptxSlides('size')
  assert.equal(page.aspectRatio, 4 / 3)
  assert.equal(page.slides[0].texts[0].size, 64)
  assert.equal(round(page.slides[0].texts[0].x), 0.0667)
})

test('an image-only PPTX is a usable brand file', async () => {
  const data = await syntheticPptx({ slides: [{ picture: { box: [0, 0, 12192000, 6858000] } }] })
  await readDeck(data, 1)
  const file = await upload('brand.pptx', data)
  assert.equal(file.state, 'ready')
})

test('an image-only PPTX keeps its slides', async () => {
  const data = await syntheticPptx({ slides: [{ picture: { box: [0, 0, 12192000, 6858000] } }] })
  const file = await upload('picture.pptx', data)
  assert.deepEqual(
    { state: file.state, rejectionCode: file.rejectionCode, read: file.read },
    { state: 'ready', rejectionCode: null, read: true },
  )
})

test('a PPTX without slides and without text is rejected', async () => {
  const data = await syntheticPptx({ theme: officeTheme, slides: [] })
  const file = await upload('empty.pptx', data)
  assert.deepEqual(
    { state: file.state, rejectionCode: file.rejectionCode, read: file.read },
    { state: 'rejected', rejectionCode: 'ATTACHMENT_UNREADABLE', read: false },
  )
})

test('an image-only PPTX without a declared theme is ready', async () => {
  const data = await syntheticPptx({ theme: officeTheme, slides: [{ picture: { box: [0, 0, 12192000, 6858000] } }] })
  const file = await upload('plain.pptx', data)
  assert.deepEqual({ state: file.state, read: file.read }, { state: 'ready', read: true })
})

test('a chat attachment still needs text', async () => {
  const data = await syntheticPptx({ theme: officeTheme, slides: [{ picture: { box: [0, 0, 12192000, 6858000] } }] })
  await assert.rejects(extractAttachment('plain.pptx', data), { code: 'ATTACHMENT_UNREADABLE' })
  const parser = new AttachmentParser()
  try {
    const signal = new AbortController().signal
    const brand = await parser.parse({ name: 'plain.pptx', bytes: data, signal, brandFile: true })
    assert.deepEqual(brand.parts, [])
    await assert.rejects(parser.parse({ name: 'plain.pptx', bytes: data, signal }), { code: 'ATTACHMENT_UNREADABLE' })
  } finally {
    await parser.close()
  }
})

test('a target that starts at the package root gives the same deck', async () => {
  const options = {
    layoutTitle: { scheme: 'accent1' },
    slides: [{ title: { text: 'Title 1' }, picture: { box: [0, 0, 1219200, 685800] } }],
  }
  const relative = await syntheticPptx(options)
  const absolute = await syntheticPptx({ ...options, absolute: true })
  assert.equal((await upload('absolute.pptx', absolute)).state, 'ready')
  assert.deepEqual(await readPptxStyle(absolute), await readPptxStyle(relative))
  const pictures = await readPptxPictures(absolute)
  assert.equal(pictures.length, 1)
  assert.deepEqual(pictures, await readPptxPictures(relative))
})

test('a font file needs more than its first bytes', async () => {
  const { state, rejectionCode } = await upload('heading.otf', Buffer.from('OTTO'))
  assert.deepEqual({ state, rejectionCode }, { state: 'rejected', rejectionCode: 'ATTACHMENT_UNREADABLE' })
})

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

test('the default theme of Google Slides declares only the values that the user changes', () => {
  const colors = {
    dk1: '#000000',
    lt1: '#FFFFFF',
    dk2: '#595959',
    lt2: '#EEEEEE',
    accent1: '#4285F4',
    accent2: '#212121',
    accent3: '#78909C',
    accent4: '#FFAB40',
    accent5: '#0097A7',
    accent6: '#EEFF41',
    hlink: '#0097A7',
    folHlink: '#0097A7',
  }
  const google = { colorScheme: 'Simple Light', fontScheme: 'Office', colors, major: 'Arial', minor: 'Arial' }
  assert.deepEqual(declaredThemeLines(google), [])
  assert.deepEqual(declaredThemeLines({ ...google, colors: { ...colors, accent1: '#FFAB40' } }), [])

  const changed = { ...google, colors: { ...colors, accent1: '#ED632F', accent2: '#4285F4' }, major: 'Georgia' }
  assert.deepEqual(declaredThemeLines(changed), [
    'Theme colours, declared: accent1 #ED632F; accent2 #4285F4',
    'Theme fonts, declared: heading Georgia',
  ])
  assert.deepEqual(declaredThemeLines({ ...google, colorScheme: 'Acme' }), [
    'Theme colours, declared: dk1 #000000; lt1 #FFFFFF; dk2 #595959; lt2 #EEEEEE; accent1 #4285F4; accent2 #212121; accent3 #78909C; accent4 #FFAB40; accent5 #0097A7; accent6 #EEFF41; hlink #0097A7; folHlink #0097A7',
    'Theme fonts, declared: heading Arial; body Arial',
  ])
})

test('the declared theme stays in the prompt when a guideline fills the limit', () => {
  const guide = { name: 'guide.md', parts: [{ label: 'lines 1-1', text: 'Accent #AA0000.' + 'x'.repeat(240000) }] }
  const text =
    'Theme colours, declared: accent1 #0B6E4F\nTheme fonts, declared: heading Georgia; body Verdana\nText colours: #123456'
  const deck = { name: 'brand.pptx', parts: [{ label: 'style summary', text }] }
  for (const order of [
    [guide, deck],
    [deck, guide],
  ]) {
    const prompt = designSystemReadingInput('Keep this.', order)
    const kept = prompt.supplied.find(file => file.name === 'brand.pptx')?.parts[0]?.text ?? ''
    assert.ok(kept.includes('Theme colours, declared: accent1 #0B6E4F'))
    assert.ok(kept.includes('Theme fonts, declared: heading Georgia; body Verdana'))
  }
  const instructions = designSystemReadingInstructions(builtInDesignCatalog.designSystems[0])
  assert.ok(instructions.includes('"Theme colours, declared: "'))
  assert.ok(instructions.indexOf('Theme colours, declared: ') < instructions.indexOf('style summary counts'))
})
