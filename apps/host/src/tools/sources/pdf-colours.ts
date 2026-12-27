import type { PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'

type Operators = Awaited<ReturnType<PDFPageProxy['getOperatorList']>>

type Matrix = readonly [number, number, number, number, number, number]

/** The left, the lower, the right and the upper side of a box. */
type Box = readonly [number, number, number, number]

/** The colors of one page by their use. */
export interface PageColours {
  /** The color of the last rectangle that covers the page, or null for a page without one. */
  readonly page: string | null
  /** The number of characters in each color. */
  readonly text: ReadonlyMap<string, number>
  /** The covered part of the page in each color, from 0 to 1 for each shape. */
  readonly shapes: ReadonlyMap<string, number>
}

interface Paint {
  readonly matrix: Matrix
  readonly clip: Box
  /** The fill color, or null for a gradient or a pattern. */
  readonly colour: string | null
  readonly isTextFilled: boolean
  /** The settings that mix a fill with the items below it. */
  readonly mixes: ReadonlySet<string>
}

// A fill from this part of the page is its background, as on the slides of a PPTX file.
const BACKGROUND_PART = 0.9

// The settings of a graphics state that show a fill in its own color.
const PLAIN = new Map<unknown, unknown>([
  ['ca', 1],
  ['BM', 'source-over'],
  ['SMask', false],
])

const DRAW = { move: 0, line: 1, close: 4 }

const hasNumbers = (value: unknown, length: number) =>
  (Array.isArray(value) || value instanceof Float32Array) &&
  value.length === length &&
  Array.from<unknown>(value).every(item => typeof item === 'number')

const isMatrix = (value: unknown): value is Matrix => hasNumbers(value, 6)

const isBox = (value: unknown): value is Box => hasNumbers(value, 4)

const multiply = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix => [
  a * g + c * h,
  b * g + d * h,
  a * i + c * j,
  b * i + d * j,
  a * k + c * l + e,
  b * k + d * l + f,
]

/** The box around a box after the matrix. */
function place([a, b, c, d, e, f]: Matrix, [left, low, right, high]: Box): Box {
  const xs = [a * left + c * low, a * left + c * high, a * right + c * low, a * right + c * high]
  const ys = [b * left + d * low, b * left + d * high, b * right + d * low, b * right + d * high]
  return [Math.min(...xs) + e, Math.min(...ys) + f, Math.max(...xs) + e, Math.max(...ys) + f]
}

const intersect = (a: Box, b: Box): Box => [
  Math.max(a[0], b[0]),
  Math.max(a[1], b[1]),
  Math.min(a[2], b[2]),
  Math.min(a[3], b[3]),
]

const areaOf = ([left, low, right, high]: Box) => Math.max(0, right - left) * Math.max(0, high - low)

/** True when a path has the four corners of its box and no other point. A frame and a triangle are no rectangle. */
function isRectangle(path: unknown, [left, low, right, high]: Box): boolean {
  if (!(path instanceof Float32Array)) return false

  const corners = new Set<string>()
  for (let at = 0; at < path.length; at += path[at] === DRAW.close ? 1 : 3) {
    if (path[at] === DRAW.close) continue
    const x = path[at + 1]
    const y = path[at + 2]
    if (path[at] !== DRAW.move && path[at] !== DRAW.line) return false
    if ((x !== left && x !== right) || (y !== low && y !== high)) return false
    corners.add(`${x} ${y}`)
  }
  return corners.size === 4
}

const isMaskGroup = (value: unknown) =>
  typeof value === 'object' && value !== null && 'smask' in value && Boolean(value.smask)

const isLetter = (glyph: unknown) =>
  typeof glyph === 'object' &&
  glyph !== null &&
  'unicode' in glyph &&
  typeof glyph.unicode === 'string' &&
  glyph.unicode.trim() !== ''

/** The settings that mix a fill after a change of the graphics state. */
function mixesAfter(mixes: ReadonlySet<string>, changes: unknown): ReadonlySet<string> {
  const result = new Set(mixes)
  for (const change of Array.isArray(changes) ? changes : []) {
    const [key, value]: unknown[] = Array.isArray(change) ? change : []
    if (typeof key !== 'string' || !PLAIN.has(key)) continue
    if (value === PLAIN.get(key)) result.delete(key)
    else result.add(key)
  }
  return result
}

const add = (counts: Map<string, number>, key: string, amount: number) =>
  counts.set(key, (counts.get(key) ?? 0) + amount)

/**
 * The colors that a reader sees on a page, from its drawing operators. `view` is the visible box of the page. The area
 * of a shape is the area of its box in the clip box. A transparent fill, a mask and hidden text give no color.
 */
export async function pageColours({ fnArray, argsArray }: Operators, view: readonly number[]): Promise<PageColours> {
  if (!isBox(view)) return { page: null, text: new Map(), shapes: new Map() }

  const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const fills = new Set<unknown>([
    OPS.fill,
    OPS.eoFill,
    OPS.fillStroke,
    OPS.eoFillStroke,
    OPS.closeFillStroke,
    OPS.closeEOFillStroke,
  ])
  const text = new Map<string, number>()
  const shapes = new Map<string, number>()
  const saved: Paint[] = []
  let page: string | null = null
  let paint: Paint = {
    matrix: [1, 0, 0, 1, 0, 0],
    clip: view,
    colour: '#000000',
    isTextFilled: true,
    mixes: new Set(),
  }
  let isClipNext = false
  let masks = 0

  /** Counts a fill of a box, or of the clip box for a gradient. */
  const fill = (box: Box, colour: string | null, isWhole: boolean) => {
    if (masks > 0 || paint.mixes.size > 0) return
    const part = areaOf(intersect(paint.clip, box)) / areaOf(view)
    if (part >= BACKGROUND_PART && isWhole) page = colour
    else if (part > 0 && colour !== null) add(shapes, colour, part)
  }

  for (const [at, operator] of fnArray.entries()) {
    const value: unknown = argsArray[at]
    const args: unknown[] = Array.isArray(value) ? value : []
    switch (operator) {
      case OPS.save:
        saved.push(paint)
        break
      case OPS.beginGroup:
        saved.push(paint)
        if (masks > 0 || isMaskGroup(args[0])) masks += 1
        break
      case OPS.paintFormXObjectBegin:
        saved.push(paint)
        if (isMatrix(args[0])) paint = { ...paint, matrix: multiply(paint.matrix, args[0]) }
        if (isBox(args[1])) paint = { ...paint, clip: intersect(paint.clip, place(paint.matrix, args[1])) }
        break
      case OPS.endGroup:
        masks = Math.max(0, masks - 1)
        paint = saved.pop() ?? paint
        break
      case OPS.restore:
      case OPS.paintFormXObjectEnd:
        paint = saved.pop() ?? paint
        break
      case OPS.transform:
        if (isMatrix(value)) paint = { ...paint, matrix: multiply(paint.matrix, value) }
        break
      case OPS.setGState:
        paint = { ...paint, mixes: mixesAfter(paint.mixes, args[0]) }
        break
      case OPS.setTextRenderingMode:
        // The even modes fill the text. The odd modes only draw its outline or hide it.
        paint = { ...paint, isTextFilled: Number(args[0]) % 2 === 0 }
        break
      case OPS.setFillRGBColor:
        paint = { ...paint, colour: typeof args[0] === 'string' ? args[0].toUpperCase() : null }
        break
      case OPS.setFillColorN:
      case OPS.setFillTransparent:
        paint = { ...paint, colour: null }
        break
      case OPS.showText:
        if (masks === 0 && paint.isTextFilled && paint.colour !== null && Array.isArray(args[0])) {
          const letters = args[0].filter(isLetter).length
          if (letters > 0) add(text, paint.colour, letters)
        }
        break
      case OPS.shadingFill:
        fill(paint.clip, null, true)
        break
      case OPS.clip:
      case OPS.eoClip:
        isClipNext = true
        break
      case OPS.constructPath: {
        const [action, paths, bounds] = args
        if (isBox(bounds)) {
          const box = place(paint.matrix, bounds)
          if (fills.has(action)) fill(box, paint.colour, Array.isArray(paths) && isRectangle(paths[0], bounds))
          if (isClipNext) paint = { ...paint, clip: intersect(paint.clip, box) }
        }
        isClipNext = false
        break
      }
    }
  }
  return { page, text, shapes }
}
