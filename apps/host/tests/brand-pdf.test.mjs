/**
 * Checks the colors that the Host counts on the pages of a brand PDF.
 * Environment: the built Host module in lib/ and small PDF files in memory. Each page has 200 by 100 pt.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/brand-pdf.test.mjs
 * Expected values: FR-099.p of docs/UCs/design-systems.md (decision of the owner on 27/12/2026). The summary has one
 * line for the colors of the pages, one for the text and one for the shapes. A color is the color of a page when its
 * rectangle covers 90 percent of the page or more. The other numbers come from the size of the drawn items.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { extractAttachment } from '../lib/types/tools/sources/attachment-extraction.js'

const PAGES = 'PDF page colours, as the count of pages: '
const TEXT = 'PDF text colours, as the count of characters: '
const SHAPES = 'PDF shape colours, as the covered percent of one page: '

const navy = '0.2 0.2 0.4 rg'
const orange = '1 0.6 0 rg'
const white = '1 1 1 rg'
const whole = '0 0 200 100 re f'

const streamObject = (entries, stream) => `<< ${entries} /Length ${stream.length} >>\nstream\n${stream}\nendstream`

const form = (entries, stream) =>
  streamObject(`/Type /XObject /Subtype /Form /Resources << /ExtGState << /Clear 7 0 R >> >> ${entries}`, stream)

/** A PDF with one page for each stream. Its resources have forms, a gradient and two graphics states. */
function pdf(streams) {
  const first = 11
  const pages = streams.map((_, index) => first + index * 2)
  const resources = [
    '/Font << /F1 3 0 R >>',
    '/XObject << /Half 4 0 R /Cut 5 0 R >>',
    '/ExtGState << /Clear 7 0 R /Masked 8 0 R >>',
    '/Shading << /Fade 9 0 R >>',
    '/Pattern << /FadeFill 10 0 R >>',
  ]
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map(id => id + ' 0 R').join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    form('/BBox [0 0 200 100] /Matrix [0.5 0 0 0.5 0 0]', whole),
    form('/BBox [0 0 50 100]', whole),
    form('/BBox [0 0 200 100] /Group << /S /Transparency /CS /DeviceGray >>', `1 g ${whole}`),
    '<< /Type /ExtGState /ca 0.5 >>',
    '<< /Type /ExtGState /SMask << /Type /Mask /S /Luminosity /G 6 0 R >> >>',
    '<< /ShadingType 2 /ColorSpace /DeviceRGB /Coords [0 0 200 0] /Extend [true true] /Function << /FunctionType 2 /Domain [0 1] /C0 [1 0 0] /C1 [0 0 1] /N 1 >> >>',
    '<< /Type /Pattern /PatternType 2 /Shading 9 0 R >>',
    ...streams.flatMap((stream, index) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Contents ${first + index * 2 + 1} 0 R /Resources << ${resources.join(' ')} >> >>`,
      streamObject('', stream),
    ]),
  ]
  let file = '%PDF-1.4\n'
  const offsets = objects.map((object, index) => {
    const offset = file.length
    file += `${index + 1} 0 obj\n${object}\nendobj\n`
    return offset
  })
  const start = file.length
  const table = offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  const size = objects.length + 1
  file += `xref\n0 ${size}\n0000000000 65535 f \n${table}`
  return Buffer.from(`${file}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`, 'latin1')
}

const write = (words, color) => `${color} BT /F1 12 Tf 10 40 Td (${words}) Tj ET`

/** The lines of the style summary without the line of the fonts. */
async function colorLines(...streams) {
  const { pdf: facts } = await extractAttachment('brand.pdf', pdf(streams), { brandFile: true })
  return (facts.summary ?? '').split('\n').filter(line => line !== '' && !line.startsWith('PDF fonts: '))
}

test('a PDF gives the colors of its pages, its text and its shapes in different lines', async () => {
  const night = `${navy} ${whole} ${write('Night ferry', white)} ${orange} 20 20 50 10 re f`
  const day = `${white} ${whole} ${write('Day', navy)}`
  assert.deepEqual(await colorLines(night, night, day), [
    `${PAGES}#333366: 2; #FFFFFF: 1`,
    `${TEXT}#FFFFFF: 20; #333366: 3`,
    `${SHAPES}#FF9900: 5`,
  ])
})

test('only a rectangle on 90 percent of the page or more gives the color of the page', async () => {
  const rows = [
    ['90 percent', `${navy} 0 0 200 90 re f`, `${PAGES}#333366: 1`],
    ['89 percent', `${navy} 0 0 200 89 re f`, `${SHAPES}#333366: 89`],
    ['a larger box than the page', `${navy} -50 -50 400 300 re f`, `${PAGES}#333366: 1`],
    ['a turned box', `q 0 1 -1 0 200 0 cm ${navy} 0 0 100 200 re f Q`, `${PAGES}#333366: 1`],
    ['a box in a clip of a quarter', `q 0 0 100 50 re W n ${navy} ${whole} Q`, `${SHAPES}#333366: 25`],
    ['a box after the clip', `q 0 0 100 50 re W n Q ${navy} ${whole}`, `${PAGES}#333366: 1`],
    ['a form at half size', `${navy} /Half Do`, `${SHAPES}#333366: 25`],
    ['a form with a small box', `${navy} /Cut Do`, `${SHAPES}#333366: 25`],
    ['a box after a form', `${navy} /Half Do ${whole}`, `${PAGES}#333366: 1`, `${SHAPES}#333366: 25`],
    ['a frame on the edge', `${navy} 0 0 200 100 re 10 10 180 80 re f*`, `${SHAPES}#333366: 100`],
    ['a shape with four other points', `${navy} 0 0 m 200 0 l 150 100 l 50 100 l h f`, `${SHAPES}#333366: 100`],
    ['a triangle', `${navy} 0 0 m 200 0 l 200 100 l h f`, `${SHAPES}#333366: 100`],
  ]
  for (const [name, stream, ...lines] of rows) assert.deepEqual(await colorLines(stream), lines, name)
})

test('the last color that covers the page is the color of the page', async () => {
  assert.deepEqual(await colorLines(`${white} ${whole} ${navy} ${whole}`), [`${PAGES}#333366: 1`])
})

test('a gradient on the page gives no color of the page', async () => {
  const fades = [`${white} ${whole} /Fade sh`, `${white} ${whole} /Pattern cs /FadeFill scn ${whole}`]
  for (const stream of fades) assert.deepEqual(await colorLines(stream), [], stream)
})

test('a color that the reader does not see as it is gives no count', async () => {
  const rows = [
    ['a clear layer', `${navy} ${whole} q /Clear gs 0 0 0 rg ${whole} Q`, [`${PAGES}#333366: 1`]],
    ['a mask', `${navy} ${whole} q /Masked gs ${orange} ${whole} Q`, [`${PAGES}#333366: 1`]],
    ['a box after a clear layer', `q /Clear gs ${whole} Q ${navy} ${whole}`, [`${PAGES}#333366: 1`]],
    ['hidden text', `${navy} ${whole} 0 g BT 3 Tr /F1 12 Tf 10 40 Td (Scan) Tj ET`, [`${PAGES}#333366: 1`]],
    ['text without a color', 'BT /F1 12 Tf 10 40 Td (Guide) Tj ET', [`${TEXT}#000000: 5`]],
  ]
  for (const [name, stream, lines] of rows) assert.deepEqual(await colorLines(stream), lines, name)
})

test('a thin line in an accent color stays in the summary', async () => {
  assert.deepEqual(await colorLines(`${orange} 0 0 5 1 re f ${navy} 0 0 100 10 re f`), [
    `${SHAPES}#333366: 5; #FF9900: 0.1`,
  ])
})
