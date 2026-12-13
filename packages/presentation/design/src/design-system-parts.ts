import type { BrandAsset, ChromeItem, FrameShape, SlideKindStyle, SlideLayout } from './contracts.ts'
import { validPlacement } from './brand-reading.ts'
import { isRecord, only } from './json-values.ts'
import { contrast, MIN_CONTRAST } from './slide-frame.ts'

const MEDIA_TYPES = ['image/png', 'image/jpeg', 'image/svg+xml', 'font/ttf', 'font/otf', 'font/woff2'] as const

/** Checks the logo and fonts of a design system: at most one logo and one font for each role (BR-017.V7). */
export function validBrandAssets(value: readonly unknown[]): BrandAsset[] | undefined {
  const assets: BrandAsset[] = []
  for (const item of value) {
    if (
      !isRecord(item) ||
      !only(item, ['id', 'kind', 'name', 'mediaType', 'role', 'placement']) ||
      typeof item.id !== 'string' ||
      !/^ba-[0-9a-f]{64}$/.test(item.id) ||
      typeof item.name !== 'string' ||
      item.name.length < 1 ||
      item.name.length > 255 ||
      !MEDIA_TYPES.some(type => type === item.mediaType)
    )
      return undefined
    const mediaType = String(item.mediaType) as BrandAsset['mediaType']
    const placement = item.placement === undefined ? undefined : validPlacement(item.placement)
    if (item.kind === 'logo' && item.role === null && mediaType.startsWith('image/')) {
      if (item.placement !== undefined && !placement) return undefined
      assets.push({
        id: item.id,
        kind: 'logo',
        name: item.name,
        mediaType,
        role: null,
        ...(placement ? { placement } : {}),
      })
    } else if (
      item.placement === undefined &&
      item.kind === 'font' &&
      (item.role === 'font.heading' || item.role === 'font.body') &&
      mediaType.startsWith('font/')
    )
      assets.push({ id: item.id, kind: 'font', name: item.name, mediaType, role: item.role })
    else return undefined
  }
  if (new Set(assets.map(asset => asset.role ?? 'logo')).size !== assets.length) return undefined
  return assets
}

const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const
const ROLES = ['page-number', 'deck-title', 'section-title'] as const
const hexColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9A-F]{6}$/.test(value)

function validKindStyle(value: unknown, numbering: boolean): SlideKindStyle | undefined {
  if (
    !isRecord(value) ||
    !only(value, ['background', 'text', 'align', 'frame', 'gradient', 'numbered']) ||
    !hexColor(value.background) ||
    !hexColor(value.text) ||
    (value.align !== 'left' && value.align !== 'center') ||
    (value.gradient !== undefined && !hexColor(value.gradient)) ||
    (value.numbered !== undefined && (!numbering || typeof value.numbered !== 'boolean')) ||
    contrast(value.text, value.background) < MIN_CONTRAST ||
    (hexColor(value.gradient) && contrast(value.text, value.gradient) < MIN_CONTRAST)
  )
    return undefined
  const frame = typeof value.frame === 'boolean' ? value.frame : validFrame(value.frame)
  if (frame === undefined) return undefined
  return {
    background: value.background,
    text: value.text,
    align: value.align,
    frame,
    ...(hexColor(value.gradient) ? { gradient: value.gradient } : {}),
    ...(typeof value.numbered === 'boolean' ? { numbered: value.numbered } : {}),
  }
}

function validChrome(value: unknown): readonly ChromeItem[] | undefined {
  if (!Array.isArray(value) || value.length < 1 || value.length > 3) return undefined
  const items: ChromeItem[] = []
  for (const item of value) {
    if (!isRecord(item) || Object.keys(item).length !== 2 || !only(item, ['role', 'corner'])) return undefined
    const role = ROLES.find(r => r === item.role)
    const corner = CORNERS.find(c => c === item.corner)
    if (!role || !corner) return undefined
    items.push({ role, corner })
  }
  if (new Set(items.map(item => item.role)).size !== items.length) return undefined
  if (new Set(items.map(item => item.corner)).size !== items.length) return undefined
  return items
}

/** Checks a slide layout: a margin of 24 to 96 px, the styles, and 1 to 3 chrome items in other corners (BR-017.V10). */
export function validSlideLayout(value: unknown): SlideLayout | undefined {
  if (!isRecord(value) || Object.keys(value).length < 1) return undefined
  if (!only(value, ['margin', 'titleAlign', 'cover', 'section', 'chrome'])) return undefined
  const { margin, titleAlign } = value
  if (margin !== undefined && (!Number.isSafeInteger(margin) || Number(margin) < 24 || Number(margin) > 96))
    return undefined
  if (titleAlign !== undefined && titleAlign !== 'left' && titleAlign !== 'center') return undefined
  const cover = value.cover === undefined ? undefined : validKindStyle(value.cover, false)
  const section = value.section === undefined ? undefined : validKindStyle(value.section, true)
  const chrome = value.chrome === undefined ? undefined : validChrome(value.chrome)
  if ((value.cover !== undefined && !cover) || (value.section !== undefined && !section)) return undefined
  if (value.chrome !== undefined && !chrome) return undefined
  return {
    ...(margin !== undefined ? { margin: Number(margin) } : {}),
    ...(titleAlign !== undefined ? { titleAlign } : {}),
    ...(cover ? { cover } : {}),
    ...(section ? { section } : {}),
    ...(chrome ? { chrome } : {}),
  }
}

const copyStyle = (style: SlideKindStyle): SlideKindStyle => ({
  ...style,
  frame: typeof style.frame === 'boolean' ? style.frame : style.frame.map(shape => copyShape(shape)),
})

export function copySlideLayout(layout: SlideLayout): SlideLayout {
  return {
    ...layout,
    ...(layout.cover ? { cover: copyStyle(layout.cover) } : {}),
    ...(layout.section ? { section: copyStyle(layout.section) } : {}),
    ...(layout.chrome ? { chrome: layout.chrome.map(item => ({ ...item })) } : {}),
  }
}

const isFrameKind = (value: unknown): value is FrameShape['kind'] =>
  value === 'rect' || value === 'roundRect' || value === 'ellipse'

export const copyShape = (shape: FrameShape): FrameShape => ({
  ...shape,
  ...(shape.stroke ? { stroke: { ...shape.stroke } } : {}),
})

function validStroke(value: unknown): FrameShape['stroke'] | null {
  if (value === undefined) return undefined
  if (
    !isRecord(value) ||
    Object.keys(value).length !== 2 ||
    !only(value, ['color', 'width']) ||
    !hexColor(value.color) ||
    !Number.isSafeInteger(value.width) ||
    Number(value.width) < 1 ||
    Number(value.width) > 8
  )
    return null
  return { color: value.color, width: Number(value.width) }
}

/** Checks a slide frame: 1 to 12 shapes with a finite box, a fill or a stroke, and an opacity (BR-017.V9). */
export function validFrame(value: unknown): readonly FrameShape[] | undefined {
  if (!Array.isArray(value) || value.length < 1 || value.length > 12) return undefined
  const shapes: FrameShape[] = []
  for (const item of value) {
    if (!isRecord(item)) return undefined
    const stroke = validStroke(item.stroke)
    const fill = item.fill === null ? null : hexColor(item.fill) ? item.fill : undefined
    const { opacity } = item
    if (
      stroke === null ||
      (opacity !== undefined && (typeof opacity !== 'number' || !(opacity >= 0.05 && opacity <= 1))) ||
      !only(item, ['kind', 'x', 'y', 'width', 'height', 'fill', 'opacity', 'stroke']) ||
      !isFrameKind(item.kind) ||
      typeof item.x !== 'number' ||
      !Number.isFinite(item.x) ||
      typeof item.y !== 'number' ||
      !Number.isFinite(item.y) ||
      typeof item.width !== 'number' ||
      !Number.isFinite(item.width) ||
      item.width <= 0 ||
      typeof item.height !== 'number' ||
      !Number.isFinite(item.height) ||
      item.height <= 0 ||
      fill === undefined ||
      (fill === null && stroke === undefined)
    )
      return undefined
    shapes.push({
      kind: item.kind,
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
      fill,
      ...(typeof opacity === 'number' ? { opacity } : {}),
      ...(stroke ? { stroke } : {}),
    })
  }
  return shapes
}
