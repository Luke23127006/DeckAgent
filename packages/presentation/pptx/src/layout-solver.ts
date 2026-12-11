import type { DesignSnapshot } from '@deckagent/design'
import { FormatError } from '@deckagent/presentation-document'
import type {
  EditableRegion,
  EditableRegionStyle,
  FormatAsset,
  LayoutWarning,
  NodeBoxOverride,
  SlideDocument,
  SlideNode,
} from '@deckagent/presentation-document'

export const PX_PER_INCH = 96
const STAGE_WIDTH = 1280
const STAGE_HEIGHT = 720
const MARGIN_X = 64
const CONTENT_WIDTH = STAGE_WIDTH - MARGIN_X * 2

export const SUPPORTED_PPTX_LAYOUTS = [
  'cover',
  'section',
  'title-body',
  'two-column',
  'key-figures',
  'image-text',
  'image-pair',
  'agenda',
  'cards',
  'big-number',
  'timeline',
  'quote',
  'table',
  'closing',
] as const

export type SupportedPptxLayout = (typeof SUPPORTED_PPTX_LAYOUTS)[number]

export function pxToInches(px: number): number {
  return Number((px / PX_PER_INCH).toFixed(4))
}

export function pxToPoints(px: number): number {
  return Number((px * 0.75).toFixed(2))
}

/** The theme value of an embedded font: PPTX does not embed it and uses the face of the system font. */
const EMBEDDED_FONT = /^"da-[0-9a-f]{16}", system-ui, sans-serif$/

export function resolveFontFace(themeFont: string, fonts: Readonly<Record<string, string>>): string {
  const face = fonts[EMBEDDED_FONT.test(themeFont) ? 'system-ui, sans-serif' : themeFont]
  if (!face || !/^[\w -]{1,100}$/.test(face)) {
    throw new FormatError('FORMAT_FONT_MAPPING_REQUIRED')
  }
  return face
}

export interface SolvedPptxTextElement {
  readonly kind: 'text'
  readonly nodeId: string
  readonly subPath?: string
  readonly bounds: NodeBoxOverride
  readonly lines: readonly string[]
  readonly wrappedLines: readonly string[]
  readonly fontFace: string
  readonly fontSizePx: number
  readonly lineHeightPx: number
  readonly fontWeight: 'normal' | 'bold'
  readonly textAlign: 'left' | 'center' | 'right'
  readonly color: string
  readonly backgroundColor?: string
  readonly borderColor?: string
}

export interface SolvedPptxImageElement {
  readonly kind: 'image'
  readonly nodeId: string
  readonly bounds: NodeBoxOverride
  readonly assetId: string
  readonly base64Png: string
  readonly naturalWidth: number
  readonly naturalHeight: number
}

export type SolvedPptxElement = SolvedPptxTextElement | SolvedPptxImageElement

export interface SolvedPptxSlide {
  readonly width: 1280
  readonly height: 720
  readonly backgroundColor: string
  readonly elements: readonly SolvedPptxElement[]
  readonly regions: readonly EditableRegion[]
  readonly warnings: readonly LayoutWarning[]
}

function isSupportedLayout(layoutIntent: string): layoutIntent is SupportedPptxLayout {
  return (SUPPORTED_PPTX_LAYOUTS as readonly string[]).includes(layoutIntent)
}

function wrapTextLines(paragraphs: readonly string[], widthPx: number, fontSizePx: number): string[] {
  const charsPerLine = Math.max(1, Math.floor(widthPx / (fontSizePx * 0.56)))
  const wrapped: string[] = []
  for (const paragraph of paragraphs) {
    const rawLines = paragraph.split('\n')
    for (const rawLine of rawLines) {
      const words = rawLine.trim().split(/\s+/).filter(Boolean)
      if (words.length === 0) {
        wrapped.push('')
        continue
      }
      let current = ''
      for (const word of words) {
        if (!current) {
          if (word.length <= charsPerLine) {
            current = word
          } else {
            for (let i = 0; i < word.length; i += charsPerLine) {
              const chunk = word.slice(i, i + charsPerLine)
              if (i + charsPerLine < word.length) wrapped.push(chunk)
              else current = chunk
            }
          }
        } else if (current.length + 1 + word.length <= charsPerLine) {
          current = `${current} ${word}`
        } else {
          wrapped.push(current)
          if (word.length <= charsPerLine) {
            current = word
          } else {
            current = ''
            for (let i = 0; i < word.length; i += charsPerLine) {
              const chunk = word.slice(i, i + charsPerLine)
              if (i + charsPerLine < word.length) wrapped.push(chunk)
              else current = chunk
            }
          }
        }
      }
      if (current) wrapped.push(current)
    }
  }
  return wrapped
}

function clampBounds(bounds: NodeBoxOverride): NodeBoxOverride {
  const x = Math.max(0, Math.min(STAGE_WIDTH - 1, Math.round(bounds.x)))
  const y = Math.max(0, Math.min(STAGE_HEIGHT - 1, Math.round(bounds.y)))
  const width = Math.max(1, Math.min(STAGE_WIDTH - x, Math.round(bounds.width)))
  const height = Math.max(1, Math.min(STAGE_HEIGHT - y, Math.round(bounds.height)))
  return { x, y, width, height }
}

function readPngDimensions(asset: FormatAsset): {
  readonly width: number
  readonly height: number
  readonly base64: string
} {
  if (asset.byteSize !== asset.bytes.length || asset.bytes.length > 256 * 1024) {
    throw new FormatError('ARTIFACT_ASSET_INVALID')
  }
  const png = Buffer.from(asset.bytes)
  if (png.length < 24 || !png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    throw new FormatError('ARTIFACT_ASSET_INVALID')
  }
  const width = png.readUInt32BE(16)
  const height = png.readUInt32BE(20)
  if (!width || !height) {
    throw new FormatError('ARTIFACT_ASSET_INVALID')
  }
  return { width, height, base64: png.toString('base64') }
}

function fitImageBox(container: NodeBoxOverride, naturalWidth: number, naturalHeight: number): NodeBoxOverride {
  const scale = Math.min(container.width / naturalWidth, container.height / naturalHeight)
  const w = Math.max(1, Math.round(naturalWidth * scale))
  const h = Math.max(1, Math.round(naturalHeight * scale))
  return clampBounds({
    x: container.x + Math.round((container.width - w) / 2),
    y: container.y + Math.round((container.height - h) / 2),
    width: w,
    height: h,
  })
}

function toRegionStyle(el: SolvedPptxTextElement): EditableRegionStyle {
  return {
    fontFamily: el.fontFace,
    fontSizePx: el.fontSizePx,
    fontWeight: el.fontWeight,
    lineHeightPx: el.lineHeightPx,
    textAlign: el.textAlign,
    color: el.color,
    ...(el.backgroundColor ? { backgroundColor: el.backgroundColor } : {}),
  }
}

export function solvePptxSlide(
  document: SlideDocument,
  design: DesignSnapshot,
  assets: readonly FormatAsset[],
  fonts: Readonly<Record<string, string>>,
): SolvedPptxSlide {
  if (!isSupportedLayout(document.layoutIntent)) {
    throw new FormatError('FORMAT_CAPABILITY_UNSUPPORTED')
  }

  const theme = design.theme
  const headingFont = resolveFontFace(theme['font.heading'], fonts)
  const bodyFont = resolveFontFace(theme['font.body'], fonts)

  const imageNodes = document.nodes.filter((n): n is Extract<SlideNode, { kind: 'image' }> => n.kind === 'image')
  if (imageNodes.length > 2) {
    throw new FormatError('FORMAT_CAPACITY_EXCEEDED')
  }

  const parsedAssets = new Map<string, { readonly width: number; readonly height: number; readonly base64: string }>()
  for (const imgNode of imageNodes) {
    const asset = assets.find(a => a.assetId === imgNode.assetId)
    if (!asset) throw new FormatError('ARTIFACT_ASSET_UNAVAILABLE')
    parsedAssets.set(imgNode.assetId, readPngDimensions(asset))
  }

  const elements: SolvedPptxElement[] = []
  const regions: EditableRegion[] = []
  const warnings: LayoutWarning[] = []
  const lineHeightRatio = theme['type.lineHeight'] > 0 ? theme['type.lineHeight'] : 1.4

  const pushText = (input: {
    readonly nodeId: string
    readonly subPath?: string
    readonly bounds: NodeBoxOverride
    readonly lines: readonly string[]
    readonly fontFace: string
    readonly fontSizePx: number
    readonly fontWeight?: 'normal' | 'bold'
    readonly textAlign?: 'left' | 'center' | 'right'
    readonly color: string
    readonly backgroundColor?: string
    readonly borderColor?: string
    readonly emitRegion?: boolean
    readonly checkOverflow?: boolean
  }) => {
    const bounds = clampBounds(input.bounds)
    const lineHeightPx = Math.max(1, Math.round(input.fontSizePx * lineHeightRatio))
    const wrappedLines = wrapTextLines(input.lines, bounds.width, input.fontSizePx)
    const el: SolvedPptxTextElement = {
      kind: 'text',
      nodeId: input.nodeId,
      ...(input.subPath !== undefined ? { subPath: input.subPath } : {}),
      bounds,
      lines: input.lines,
      wrappedLines,
      fontFace: input.fontFace,
      fontSizePx: input.fontSizePx,
      lineHeightPx,
      fontWeight: input.fontWeight ?? 'normal',
      textAlign: input.textAlign ?? 'left',
      color: input.color,
      ...(input.backgroundColor ? { backgroundColor: input.backgroundColor } : {}),
      ...(input.borderColor ? { borderColor: input.borderColor } : {}),
    }
    elements.push(el)
    if (input.emitRegion !== false) {
      regions.push({
        nodeId: input.nodeId,
        ...(input.subPath !== undefined ? { subPath: input.subPath } : {}),
        bounds,
        style: toRegionStyle(el),
      })
    }
    if (input.checkOverflow !== false && wrappedLines.length * lineHeightPx > bounds.height) {
      const path = input.nodeId === '__title' ? 'document.title' : `document.${input.nodeId}`
      warnings.push({
        code: 'ARTIFACT_OVERFLOW',
        path,
        message: 'Text exceeds layout box height.',
        expected: `<= ${bounds.height}px`,
      })
    }
    return el
  }

  const isCenteredHero =
    document.layoutIntent === 'cover' || document.layoutIntent === 'section' || document.layoutIntent === 'closing'
  const titleAlign: 'left' | 'center' = design.slideLayout?.titleAlign ?? (isCenteredHero ? 'center' : 'left')
  const titleFontSize = isCenteredHero ? theme['type.display'] : theme['type.heading']
  const titleBounds: NodeBoxOverride = isCenteredHero
    ? { x: MARGIN_X, y: 180, width: CONTENT_WIDTH, height: 120 }
    : { x: MARGIN_X, y: 48, width: CONTENT_WIDTH, height: 76 }

  pushText({
    nodeId: '__title',
    bounds: titleBounds,
    lines: [document.title],
    fontFace: headingFont,
    fontSizePx: titleFontSize,
    fontWeight: 'bold',
    textAlign: titleAlign,
    color: theme['color.text'],
  })

  const placeTextNode = (node: Exclude<SlideNode, { kind: 'image' }>, box: NodeBoxOverride) => {
    const fontSizePx =
      node.kind === 'source-note'
        ? theme['type.caption']
        : node.kind === 'lead' || node.kind === 'subtitle'
          ? Math.round(theme['type.body'] * 1.15)
          : theme['type.body']
    const color = node.kind === 'source-note' || node.kind === 'subtitle' ? theme['color.muted'] : theme['color.text']
    const textAlign: 'left' | 'center' | 'right' = titleAlign

    if (node.kind === 'bullets') {
      const itemCount = Math.max(1, node.items.length)
      const itemHeight = Math.max(24, Math.floor(box.height / itemCount))
      const topStyle: EditableRegionStyle = {
        fontFamily: bodyFont,
        fontSizePx,
        fontWeight: 'normal',
        lineHeightPx: Math.max(1, Math.round(fontSizePx * lineHeightRatio)),
        textAlign,
        color,
      }
      regions.push({ nodeId: node.id, bounds: clampBounds(box), style: topStyle })
      node.items.forEach((item, index) => {
        const itemBox = clampBounds({
          x: box.x,
          y: box.y + index * itemHeight,
          width: box.width,
          height:
            index === itemCount - 1 ? Math.max(24, box.y + box.height - (box.y + index * itemHeight)) : itemHeight,
        })
        pushText({
          nodeId: node.id,
          subPath: `items.${index}`,
          bounds: itemBox,
          lines: [`• ${item}`],
          fontFace: bodyFont,
          fontSizePx,
          textAlign,
          color,
        })
      })
      return
    }

    if (node.kind === 'columns') {
      const colCount = Math.max(1, node.columns.length)
      const gap = 32
      const colWidth = Math.max(48, Math.floor((box.width - gap * (colCount - 1)) / colCount))
      const topStyle: EditableRegionStyle = {
        fontFamily: bodyFont,
        fontSizePx,
        fontWeight: 'normal',
        lineHeightPx: Math.max(1, Math.round(fontSizePx * lineHeightRatio)),
        textAlign: 'left',
        color,
      }
      regions.push({ nodeId: node.id, bounds: clampBounds(box), style: topStyle })
      node.columns.forEach((col, colIndex) => {
        const colX = box.x + colIndex * (colWidth + gap)
        pushText({
          nodeId: node.id,
          subPath: `columns.${colIndex}`,
          bounds: { x: colX, y: box.y, width: colWidth, height: box.height },
          lines: col.bullets.map(b => `• ${b}`),
          fontFace: bodyFont,
          fontSizePx,
          textAlign: 'left',
          color,
          backgroundColor: theme['color.surface'],
          borderColor: theme['color.border'],
        })
      })
      return
    }

    if (node.kind === 'metrics') {
      const count = Math.max(1, node.items.length)
      const gap = 24
      const cardWidth = Math.max(48, Math.floor((box.width - gap * (count - 1)) / count))
      const topStyle: EditableRegionStyle = {
        fontFamily: headingFont,
        fontSizePx: theme['type.heading'],
        fontWeight: 'bold',
        lineHeightPx: Math.max(1, Math.round(theme['type.heading'] * lineHeightRatio)),
        textAlign: 'left',
        color: theme['color.accent'],
      }
      regions.push({ nodeId: node.id, bounds: clampBounds(box), style: topStyle })
      node.items.forEach((metric, index) => {
        const cardX = box.x + index * (cardWidth + gap)
        const valueHeight = Math.max(36, Math.round(box.height * 0.55))
        pushText({
          nodeId: node.id,
          subPath: `items.${index}.value`,
          bounds: { x: cardX, y: box.y, width: cardWidth, height: valueHeight },
          lines: [metric.value],
          fontFace: headingFont,
          fontSizePx: document.layoutIntent === 'big-number' ? theme['type.display'] : theme['type.heading'],
          fontWeight: 'bold',
          textAlign: 'center',
          color: theme['color.accent'],
          backgroundColor: theme['color.surface'],
          borderColor: theme['color.border'],
          emitRegion: false,
        })
        pushText({
          nodeId: node.id,
          subPath: `items.${index}.label`,
          bounds: {
            x: cardX,
            y: box.y + valueHeight,
            width: cardWidth,
            height: Math.max(24, box.height - valueHeight),
          },
          lines: [metric.label],
          fontFace: bodyFont,
          fontSizePx: theme['type.body'],
          textAlign: 'center',
          color: theme['color.muted'],
          backgroundColor: theme['color.surface'],
          emitRegion: false,
        })
      })
      return
    }

    pushText({
      nodeId: node.id,
      bounds: box,
      lines: [node.text],
      fontFace: bodyFont,
      fontSizePx,
      textAlign,
      color,
    })
  }

  const placeImageNode = (node: Extract<SlideNode, { kind: 'image' }>, box: NodeBoxOverride) => {
    const parsed = parsedAssets.get(node.assetId)
    if (!parsed) throw new FormatError('ARTIFACT_ASSET_UNAVAILABLE')
    const captionHeight = node.caption ? 48 : 0
    const imageArea: NodeBoxOverride = clampBounds({
      x: box.x,
      y: box.y,
      width: box.width,
      height: Math.max(48, box.height - (captionHeight ? captionHeight + 12 : 0)),
    })
    const fitted = fitImageBox(imageArea, parsed.width, parsed.height)
    elements.push({
      kind: 'image',
      nodeId: node.id,
      bounds: fitted,
      assetId: node.assetId,
      base64Png: parsed.base64,
      naturalWidth: parsed.width,
      naturalHeight: parsed.height,
    })
    regions.push({ nodeId: node.id, bounds: clampBounds(box) })
    if (node.caption) {
      pushText({
        nodeId: node.id,
        subPath: 'caption',
        bounds: {
          x: box.x,
          y: imageArea.y + imageArea.height + 12,
          width: box.width,
          height: captionHeight,
        },
        lines: [node.caption],
        fontFace: bodyFont,
        fontSizePx: theme['type.caption'],
        textAlign: 'center',
        color: theme['color.muted'],
      })
    }
  }

  const stackVertical = (nodes: readonly SlideNode[], area: NodeBoxOverride) => {
    if (nodes.length === 0) return
    const gap = 16
    const slotHeight = Math.max(48, Math.floor((area.height - gap * (nodes.length - 1)) / nodes.length))
    nodes.forEach((node, index) => {
      const y = area.y + index * (slotHeight + gap)
      const height = index === nodes.length - 1 ? Math.max(48, area.y + area.height - y) : slotHeight
      const box: NodeBoxOverride = { x: area.x, y, width: area.width, height }
      if (node.kind === 'image') placeImageNode(node, box)
      else placeTextNode(node, box)
    })
  }

  const textNodes = document.nodes.filter((n): n is Exclude<SlideNode, { kind: 'image' }> => n.kind !== 'image')

  if (document.layoutIntent === 'image-text') {
    const leftArea: NodeBoxOverride = { x: MARGIN_X, y: 148, width: 556, height: 508 }
    const rightArea: NodeBoxOverride = { x: MARGIN_X + 556 + 40, y: 148, width: 556, height: 508 }
    stackVertical(textNodes, leftArea)
    stackVertical(imageNodes, rightArea)
  } else if (document.layoutIntent === 'image-pair') {
    const topTextHeight = textNodes.length > 0 ? 96 : 0
    if (textNodes.length > 0) {
      stackVertical(textNodes, { x: MARGIN_X, y: 148, width: CONTENT_WIDTH, height: topTextHeight })
    }
    const imgY = 148 + (topTextHeight > 0 ? topTextHeight + 16 : 0)
    const imgH = Math.max(120, 656 - imgY)
    if (imageNodes[0]) {
      placeImageNode(imageNodes[0], { x: MARGIN_X, y: imgY, width: 556, height: imgH })
    }
    if (imageNodes[1]) {
      placeImageNode(imageNodes[1], { x: MARGIN_X + 556 + 40, y: imgY, width: 556, height: imgH })
    }
  } else if (isCenteredHero) {
    stackVertical(document.nodes, { x: MARGIN_X, y: 320, width: CONTENT_WIDTH, height: 336 })
  } else {
    stackVertical(document.nodes, { x: MARGIN_X, y: 148, width: CONTENT_WIDTH, height: 508 })
  }

  return {
    width: STAGE_WIDTH,
    height: STAGE_HEIGHT,
    backgroundColor: theme['color.background'],
    elements,
    regions,
    warnings,
  }
}
