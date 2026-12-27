import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { attachmentLimits as limits } from './attachment.types.ts'
import type { PdfFacts, PdfPage } from './attachment.types.ts'
import { pageColours } from './pdf-colours.ts'

const WIDTH = 1280
const HEIGHT = 720
const SUMMARY_ITEMS = 8

type PageCanvas = NonNullable<Parameters<PDFPageProxy['render']>[0]['canvas']>

interface CanvasPair {
  readonly canvas: unknown
  readonly context: unknown
}

interface CanvasFactory {
  create(width: number, height: number): CanvasPair
  destroy(pair: CanvasPair): void
}

const hasMethods = (value: unknown, ...names: readonly string[]) =>
  typeof value === 'object' && value !== null && names.every(name => typeof Reflect.get(value, name) === 'function')

const isCanvasFactory = (value: unknown): value is CanvasFactory => hasMethods(value, 'create', 'destroy')

const isCanvas = (value: unknown): value is PageCanvas & { toBuffer(type: 'image/png'): Uint8Array } =>
  hasMethods(value, 'getContext', 'toBuffer')

const count = (counts: Map<string, number>, key: string, amount = 1) => counts.set(key, (counts.get(key) ?? 0) + amount)

/** A part of a page in percent. A thin line in an accent color stays visible as 0.1. */
const percent = (part: number) => Math.max(0.1, Math.round(part * 1000) / 10)

/** One summary line with the most frequent values first. Equal counts keep the order of the first use. */
function line(label: string, counts: ReadonlyMap<string, number>, show = (uses: number) => uses): string[] {
  const items = [...counts].toSorted((a, b) => b[1] - a[1]).slice(0, SUMMARY_ITEMS)
  return items.length > 0 ? [`${label}: ${items.map(([key, uses]) => `${key}: ${show(uses)}`).join('; ')}`] : []
}

const open = async (bytes: Uint8Array, options: { readonly maxImageSize: number; readonly stopAtErrors: boolean }) => {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  return getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: false,
    disableFontFace: true,
    useWasm: false,
    fontExtraProperties: true,
    verbosity: 0,
    ...options,
  })
}

type Operators = Awaited<ReturnType<PDFPageProxy['getOperatorList']>>

/**
 * The number of text, path and fill operators of a page, or -1 for a page without operators. PDF.js gives a short list
 * without an error when it stops at a page, for example at an image over the pixel limit. The two reads of a complete
 * page have the same number, because an image does not change it.
 */
async function pageMarks({ fnArray }: Operators): Promise<number> {
  const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const marks = new Set([OPS.showText, OPS.constructPath, OPS.setFillRGBColor])
  return fnArray.length === 0 ? -1 : fnArray.filter(operator => marks.has(operator)).length
}

/** The name of a loaded font without the prefix of a font subset. */
async function fontName(page: PDFPageProxy, id: string): Promise<string> {
  const font = await new Promise<unknown>((resolve, reject) => {
    page.commonObjs.get(id, resolve, reject)
  })
  const name = typeof font === 'object' && font !== null && 'name' in font ? font.name : undefined
  return typeof name === 'string' ? name.replace(/^[A-Z]{6}\+/, '').trim() : ''
}

/**
 * The fonts that the pages set, and the colors of the pages, the text and the shapes. This read decodes no image: with
 * images, a scan of 200 pages needs more time than the parser has, and one image over the pixel limit stops its page.
 */
async function readObserved(
  bytes: Uint8Array,
): Promise<Omit<PdfFacts, 'pages'> & { marks: ReadonlyMap<number, number> }> {
  const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = await open(bytes, { maxImageSize: 0, stopAtErrors: false })
  const fonts = new Map<string, number>()
  const colours = {
    pages: new Map<string, number>(),
    text: new Map<string, number>(),
    shapes: new Map<string, number>(),
  }
  const marks = new Map<number, number>()
  const shapes: boolean[] = []
  try {
    const pdf = await task.promise
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index).catch(() => null)
      if (!page) continue
      const { width, height } = page.getViewport({ scale: 1 })
      shapes.push(width > height)
      try {
        const operators = await page.getOperatorList()
        const { fnArray, argsArray } = operators
        marks.set(index, await pageMarks(operators))
        const { page: background, text, shapes: covered } = await pageColours(operators, page.view)
        if (background !== null) count(colours.pages, background)
        for (const [colour, letters] of text) count(colours.text, colour, letters)
        for (const [colour, part] of covered) count(colours.shapes, colour, part)
        for (const [at, operator] of fnArray.entries()) {
          const args: unknown = argsArray[at]
          const value: unknown = Array.isArray(args) ? args[0] : undefined
          if (typeof value !== 'string') continue
          if (operator === OPS.setFont) {
            const name = await fontName(page, value)
            if (name !== '') count(fonts, name)
          }
        }
      } catch {
        // A page that PDF.js cannot read gives no more facts. The other pages stay.
      } finally {
        page.cleanup()
      }
    }
    const lines = [
      ...line('PDF fonts', fonts),
      ...line('PDF page colours, as the count of pages', colours.pages),
      ...line('PDF text colours, as the count of characters', colours.text),
      ...line('PDF shape colours, as the covered percent of one page', colours.shapes, percent),
    ]
    return {
      pageCount: pdf.numPages,
      summary: lines.length > 0 ? lines.join('\n') : null,
      isLandscape: shapes.length > 0 && shapes.every(Boolean),
      marks,
    }
  } finally {
    await task.destroy()
  }
}

/** The PNG of a page in the slide frame, or null when the page does not render completely. */
async function renderPage(
  pdf: PDFDocumentProxy,
  factory: CanvasFactory,
  index: number,
  marks: number | undefined,
): Promise<PdfPage | null> {
  let pair: CanvasPair | undefined
  try {
    const page = await pdf.getPage(index)
    if ((await pageMarks(await page.getOperatorList())) !== marks) return null
    const size = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: Math.min(WIDTH / size.width, HEIGHT / size.height) })
    pair = factory.create(Math.max(1, Math.floor(viewport.width)), Math.max(1, Math.floor(viewport.height)))
    const { canvas } = pair
    if (!isCanvas(canvas)) return null
    await page.render({ canvas, viewport }).promise
    return { page: index, bytes: await fitBytes(new Uint8Array(canvas.toBuffer('image/png'))) }
  } catch {
    return null
  } finally {
    if (pair) factory.destroy(pair)
  }
}

/** The PNG at a smaller size when it has more bytes than an image of an attachment can have. */
async function fitBytes(png: Uint8Array): Promise<Uint8Array> {
  if (png.length <= limits.imageBytes) return png
  const { default: sharp } = await import('sharp')
  let side = WIDTH
  let output: Uint8Array = png
  while (output.length > limits.imageBytes && side > 64) {
    side = Math.max(64, Math.floor(side * 0.75))
    output = await sharp(png).resize({ width: side, height: side, fit: 'inside' }).png().toBuffer()
  }
  return new Uint8Array(output)
}

async function readPages(bytes: Uint8Array, marks: ReadonlyMap<number, number>): Promise<PdfPage[]> {
  const task = await open(bytes, { maxImageSize: limits.pixels, stopAtErrors: true })
  try {
    const pdf = await task.promise
    const factory: unknown = pdf.canvasFactory
    if (!isCanvasFactory(factory)) return []
    const pages: PdfPage[] = []
    for (let index = 1; index <= Math.min(limits.pdfPages, pdf.numPages); index++) {
      const page = await renderPage(pdf, factory, index, marks.get(index))
      if (page) pages.push(page)
    }
    return pages
  } finally {
    await task.destroy()
  }
}

/** The observed style of a brand PDF and the images of its first pages (FR-099.e, FR-162, FR-163). */
export async function readBrandPdf(bytes: Uint8Array): Promise<PdfFacts> {
  const { marks, ...facts } = await readObserved(bytes)
  return { ...facts, pages: await readPages(bytes, marks) }
}
