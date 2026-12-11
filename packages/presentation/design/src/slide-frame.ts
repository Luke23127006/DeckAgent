import type { FrameShape, PptxShape, PptxShapeFile, SlideFrameReading } from './contracts.ts'

const FRAME_LIMIT = 12
export const MIN_CONTRAST = 4.5

const round = (value: number) => Math.round(value * 100) / 100

const keyOf = (shape: PptxShape) =>
  [shape.kind, shape.fill, shape.text, round(shape.x), round(shape.y), round(shape.width), round(shape.height)].join(
    '|',
  )

/** The WCAG 2 relative luminance of a `#RRGGBB` colour. */
function luminance(hex: string): number {
  const channel = (at: number) => {
    const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].toSorted((x, y) => y - x)
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05)
}

const frameShape = (shape: PptxShape): FrameShape => ({
  kind: shape.kind,
  x: shape.x,
  y: shape.y,
  width: shape.width,
  height: shape.height,
  fill: shape.fill,
})

function fileFrame(file: PptxShapeFile, textColour: string): SlideFrameReading {
  const candidates = new Map<string, PptxShape>()
  for (const shape of file.shapes)
    if (shape.part === 'master' && !shape.text && !candidates.has(keyOf(shape))) candidates.set(keyOf(shape), shape)

  const slides = new Map<string, { readonly first: PptxShape; readonly indexes: Set<number> }>()
  for (const shape of file.shapes) {
    if (shape.part !== 'slide') continue
    const key = keyOf(shape)
    const seen = slides.get(key)
    if (seen) seen.indexes.add(shape.index)
    else slides.set(key, { first: shape, indexes: new Set([shape.index]) })
  }

  let textShapes = 0
  for (const [key, { first, indexes }] of slides) {
    if (indexes.size < 2 || indexes.size * 2 < file.slideCount) continue
    if (first.text) textShapes += 1
    else if (!candidates.has(key)) candidates.set(key, first)
  }

  let lowContrast = 0
  const taken: FrameShape[] = []
  for (const shape of candidates.values()) {
    if (contrast(shape.fill, textColour) < MIN_CONTRAST) lowContrast += 1
    else taken.push(frameShape(shape))
  }
  return {
    frame: taken.slice(0, FRAME_LIMIT),
    from: { file: file.name, location: 'slides' },
    textShapes,
    lowContrast,
    overLimit: Math.max(0, taken.length - FRAME_LIMIT),
  }
}

/**
 * The slide frame of the first sample PPTX that gives one: the filled shapes of its masters and the filled shapes
 * that repeat on half of its slides, without text boxes and shapes that make the text hard to read (FR-099.j).
 */
export function slideFrameFromShapes(files: readonly PptxShapeFile[], textColour: string): SlideFrameReading | null {
  for (const file of files) {
    const reading = fileFrame(file, textColour)
    if (reading.frame.length > 0) return reading
  }
  return null
}

const SLIDE_WIDTH = 1280
const SLIDE_HEIGHT = 720
const ROUND_CORNER = 0.16667

const px = (value: number) => String(Number(value.toFixed(2)))

/** The frame as one SVG of the 1280 x 720 slide, with the shapes in frame order (BR-017.V9). */
export function frameSvg(frame: readonly FrameShape[]): string {
  const shapes = frame.map(shape => {
    const x = shape.x * SLIDE_WIDTH
    const y = shape.y * SLIDE_HEIGHT
    const width = shape.width * SLIDE_WIDTH
    const height = shape.height * SLIDE_HEIGHT
    const paint = `fill="${shape.fill ?? 'none'}"${shape.opacity === undefined ? '' : ` opacity="${shape.opacity}"`}${shape.stroke ? ` stroke="${shape.stroke.color}" stroke-width="${shape.stroke.width}"` : ''}`
    if (shape.kind === 'ellipse')
      return `<ellipse cx="${px(x + width / 2)}" cy="${px(y + height / 2)}" rx="${px(width / 2)}" ry="${px(height / 2)}" ${paint}/>`
    const corner = shape.kind === 'roundRect' ? ` rx="${px(Math.min(width, height) * ROUND_CORNER)}"` : ''
    return `<rect x="${px(x)}" y="${px(y)}" width="${px(width)}" height="${px(height)}"${corner} ${paint}/>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SLIDE_WIDTH}" height="${SLIDE_HEIGHT}" viewBox="0 0 ${SLIDE_WIDTH} ${SLIDE_HEIGHT}">${shapes.join('')}</svg>`
}
