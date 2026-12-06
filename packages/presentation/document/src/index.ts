import type { ContentBlock } from '@deckagent/design'
import { FormatError } from './contracts.ts'
import type {
  ArtifactDescriptor,
  ContentOrigin,
  EditableRegion,
  EditableRegionStyle,
  LayoutWarning,
  LayoutWarningCode,
  NodeBoxOverride,
  NodeStyleOverrides,
  SlideDocument,
  SlideNode,
  SlidePreviewPayload,
} from './contracts.ts'

export { FormatError } from './contracts.ts'
export { applySlideEditOperations } from './edit.ts'

export const BOX_STAGE_WIDTH = 1280
export const BOX_STAGE_HEIGHT = 720
export const BOX_MIN_WIDTH = 48
export const BOX_MIN_HEIGHT = 24

export const STYLE_FONT_FAMILIES = [
  'Inter, system-ui, sans-serif',
  'Georgia, serif',
  'Merriweather, Georgia, serif',
  'JetBrains Mono, ui-monospace, monospace',
  'system-ui, sans-serif',
] as const

export type {
  ArtifactDescriptor,
  BuiltArtifact,
  ContentOrigin,
  DeckEditOperation,
  EditableRegion,
  EditableRegionStyle,
  FormatAdapter,
  FormatAsset,
  FormatContext,
  FormatEditCapabilities,
  FormatReadPreviewInput,
  LayoutWarning,
  LayoutWarningCode,
  MarkedSlideRegion,
  NodeBoxOverride,
  NodeStyleOverrides,
  SlideDocument,
  SlideEditOperation,
  SlideNode,
  SlideNodeMetadata,
  SlidePreviewPayload,
  SourceReference,
  StyleFontStyle,
  StyleFontWeight,
  StyleTextAlign,
  ValidationIssue,
} from './contracts.ts'

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

const text = (v: unknown, limit = 8000): v is string =>
  typeof v === 'string' && !!v.trim() && v.length <= limit && v.isWellFormed() && !v.includes('\0')

const id = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,100}$/.test(v)
const only = (v: Record<string, unknown>, keys: readonly string[]) => Object.keys(v).every(k => keys.includes(k))

const strings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length > 0 && v.length <= 100 && v.every(s => text(s))

const finiteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

const fail = (path: string, expected: string): never => {
  throw new FormatError('SLIDE_DOCUMENT_INVALID', [
    { code: 'SLIDE_DOCUMENT_INVALID', path, message: 'Invalid portable content.', expected },
  ])
}

function isBoxOverride(value: unknown): value is NodeBoxOverride {
  return (
    object(value) &&
    only(value, ['x', 'y', 'width', 'height']) &&
    finiteNumber(value.x) &&
    finiteNumber(value.y) &&
    finiteNumber(value.width) &&
    finiteNumber(value.height) &&
    value.width > 0 &&
    value.height > 0
  )
}

function isNodeBoxOverride(value: unknown): value is NodeBoxOverride {
  return (
    isBoxOverride(value) &&
    Number.isSafeInteger(value.x) &&
    Number.isSafeInteger(value.y) &&
    Number.isSafeInteger(value.width) &&
    Number.isSafeInteger(value.height) &&
    value.x >= 0 &&
    value.y >= 0 &&
    value.width >= BOX_MIN_WIDTH &&
    value.height >= BOX_MIN_HEIGHT &&
    value.x + value.width <= BOX_STAGE_WIDTH &&
    value.y + value.height <= BOX_STAGE_HEIGHT
  )
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

const ALLOWED_STYLE_KEYS = [
  'color',
  'backgroundColor',
  'fontFamily',
  'fontSizePx',
  'fontWeight',
  'fontStyle',
  'textAlign',
] as const

const ALLOWED_FONT_WEIGHTS = new Set(['normal', 'medium', 'semibold', 'bold'])
const ALLOWED_FONT_STYLES = new Set(['normal', 'italic'])
const ALLOWED_TEXT_ALIGNS = new Set(['left', 'center', 'right'])
const ALLOWED_FONT_FAMILY_SET = new Set<string>(STYLE_FONT_FAMILIES)

function isStyleOverrides(value: unknown): value is NodeStyleOverrides {
  if (!object(value) || !only(value, ALLOWED_STYLE_KEYS)) return false
  if (value.color !== undefined && (typeof value.color !== 'string' || !HEX_COLOR.test(value.color))) return false
  if (
    value.backgroundColor !== undefined &&
    (typeof value.backgroundColor !== 'string' ||
      (value.backgroundColor !== 'transparent' && !HEX_COLOR.test(value.backgroundColor)))
  ) {
    return false
  }
  if (
    value.fontFamily !== undefined &&
    (typeof value.fontFamily !== 'string' || !ALLOWED_FONT_FAMILY_SET.has(value.fontFamily))
  ) {
    return false
  }
  if (
    value.fontSizePx !== undefined &&
    (typeof value.fontSizePx !== 'number' ||
      !Number.isSafeInteger(value.fontSizePx) ||
      value.fontSizePx < 12 ||
      value.fontSizePx > 144)
  ) {
    return false
  }
  if (
    value.fontWeight !== undefined &&
    (typeof value.fontWeight !== 'string' || !ALLOWED_FONT_WEIGHTS.has(value.fontWeight))
  ) {
    return false
  }
  if (
    value.fontStyle !== undefined &&
    (typeof value.fontStyle !== 'string' || !ALLOWED_FONT_STYLES.has(value.fontStyle))
  ) {
    return false
  }
  if (
    value.textAlign !== undefined &&
    (typeof value.textAlign !== 'string' || !ALLOWED_TEXT_ALIGNS.has(value.textAlign))
  ) {
    return false
  }
  return true
}

export function decodeContentOrigins(value: unknown): readonly ContentOrigin[] {
  const invalid = (): never => {
    throw new FormatError('PROVENANCE_INVALID')
  }
  if (!Array.isArray(value) || value.length > 100 || new TextEncoder().encode(JSON.stringify(value)).length > 65536)
    return invalid()
  for (const p of value) {
    if (
      !object(p) ||
      !only(p, ['text', 'kind', 'origin', 'source', 'label', 'location', 'quote']) ||
      !text(p.text) ||
      !['fact', 'wording', 'placeholder'].includes(String(p.kind)) ||
      !['material', 'research', 'general-knowledge', 'unknown', 'user'].includes(String(p.origin)) ||
      (p.kind === 'fact' && !['material', 'research'].includes(String(p.origin))) ||
      ['label', 'location', 'quote'].some(key => p[key] !== undefined && !text(p[key]))
    )
      return invalid()
    if (p.origin === 'material' || p.origin === 'research') {
      const ref = p.source
      if (
        !object(ref) ||
        !only(ref, ['sourceId', 'version', 'kind']) ||
        !id(ref.sourceId) ||
        !Number.isSafeInteger(ref.version) ||
        Number(ref.version) < 1 ||
        !['attachment', 'project-file', 'approved-file', 'research'].includes(String(ref.kind)) ||
        (p.origin === 'research') !== (ref.kind === 'research') ||
        !['label', 'location', 'quote'].every(key => text(p[key]))
      )
        return invalid()
    } else if (p.source !== undefined) return invalid()
  }
  return structuredClone(value) as ContentOrigin[]
}

export function decodeSlideDocument(value: unknown): SlideDocument {
  if (
    !object(value) ||
    !only(value, [
      'schemaVersion',
      'slideId',
      'title',
      'titleStyleOverrides',
      'titleBoxOverride',
      'layoutIntent',
      'nodes',
      'provenance',
      'notes',
    ]) ||
    value.schemaVersion !== 1 ||
    !id(value.slideId) ||
    !text(value.title, 1000) ||
    (value.titleStyleOverrides !== undefined && !isStyleOverrides(value.titleStyleOverrides)) ||
    (value.titleBoxOverride !== undefined && !isNodeBoxOverride(value.titleBoxOverride)) ||
    !id(value.layoutIntent) ||
    !Array.isArray(value.nodes) ||
    value.nodes.length > 100 ||
    (value.notes !== undefined && !text(value.notes, 16000))
  )
    return fail('document', 'A versioned SlideDocument without native-format fields')
  if (new TextEncoder().encode(JSON.stringify(value)).length > 256 * 1024) return fail('document', 'At most 256 KiB')

  const seen = new Set<string>()
  const optionalMetaKeys = ['styleOverrides', 'boxOverride']

  for (const [index, node] of value.nodes.entries()) {
    const path = `nodes[${index}]`
    if (!object(node) || !id(node.id) || node.id === '__title' || seen.has(node.id))
      return fail(`${path}.id`, 'A unique non-reserved node ID')
    if (node.styleOverrides !== undefined && !isStyleOverrides(node.styleOverrides))
      return fail(`${path}.styleOverrides`, 'A bounded map of string or finite number style overrides')
    if (node.boxOverride !== undefined && !isNodeBoxOverride(node.boxOverride))
      return fail(`${path}.boxOverride`, 'An integer box within the 1280x720 slide stage (minimum 48x24)')
    seen.add(node.id)
    const kind = node.kind
    if (
      ['subtitle', 'lead', 'text', 'source-note'].includes(String(kind)) &&
      only(node, ['id', 'kind', 'text', ...optionalMetaKeys]) &&
      text(node.text)
    )
      continue
    if (kind === 'bullets' && only(node, ['id', 'kind', 'items', ...optionalMetaKeys]) && strings(node.items)) continue
    if (
      kind === 'columns' &&
      only(node, ['id', 'kind', 'columns', ...optionalMetaKeys]) &&
      Array.isArray(node.columns) &&
      node.columns.length > 0 &&
      node.columns.length <= 6 &&
      node.columns.every(c => object(c) && only(c, ['bullets']) && strings(c.bullets))
    )
      continue
    if (
      kind === 'metrics' &&
      only(node, ['id', 'kind', 'items', ...optionalMetaKeys]) &&
      Array.isArray(node.items) &&
      node.items.length > 0 &&
      node.items.length <= 20 &&
      node.items.every(m => object(m) && only(m, ['value', 'label']) && text(m.value) && text(m.label))
    )
      continue
    if (
      kind === 'image' &&
      only(node, ['id', 'kind', 'assetId', 'caption', ...optionalMetaKeys]) &&
      id(node.assetId) &&
      (node.caption === undefined || text(node.caption))
    )
      continue
    return fail(path, 'A structured text, columns, metrics or prepared-image node')
  }

  const provenance = decodeContentOrigins(value.provenance)
  const titleStyleOverrides =
    value.titleStyleOverrides !== undefined && Object.keys(value.titleStyleOverrides).length > 0
      ? structuredClone(value.titleStyleOverrides)
      : undefined
  const titleBoxOverride = value.titleBoxOverride !== undefined ? structuredClone(value.titleBoxOverride) : undefined
  return {
    schemaVersion: 1,
    slideId: value.slideId,
    title: value.title,
    ...(titleStyleOverrides ? { titleStyleOverrides } : {}),
    ...(titleBoxOverride ? { titleBoxOverride } : {}),
    layoutIntent: value.layoutIntent,
    nodes: structuredClone(value.nodes) as SlideNode[],
    provenance,
    ...(typeof value.notes === 'string' ? { notes: value.notes } : {}),
  }
}

export function documentText(value: SlideDocument): readonly string[] {
  const d = decodeSlideDocument(value)
  return [
    d.title,
    ...d.nodes.flatMap(n =>
      n.kind === 'bullets'
        ? [...n.items]
        : n.kind === 'columns'
          ? n.columns.flatMap(c => [...c.bullets])
          : n.kind === 'metrics'
            ? n.items.flatMap(m => [m.value, m.label])
            : n.kind === 'image'
              ? n.caption
                ? [n.caption]
                : []
              : [n.text],
    ),
  ]
}

function decodeRegionStyle(value: unknown, path: string): EditableRegionStyle {
  if (
    !object(value) ||
    !only(value, ['fontFamily', 'fontSizePx', 'fontWeight', 'lineHeightPx', 'textAlign', 'color', 'backgroundColor'])
  ) {
    return fail(path, 'A valid EditableRegionStyle object')
  }

  const style: {
    fontFamily?: string
    fontSizePx?: number
    fontWeight?: string
    lineHeightPx?: number
    textAlign?: 'left' | 'center' | 'right'
    color?: string
    backgroundColor?: string
  } = {}

  if (value.fontFamily !== undefined) {
    if (!text(value.fontFamily, 200)) return fail(`${path}.fontFamily`, 'A non-empty font family string')
    style.fontFamily = value.fontFamily
  }

  if (value.fontSizePx !== undefined) {
    if (!finiteNumber(value.fontSizePx) || value.fontSizePx <= 0) return fail(`${path}.fontSizePx`, 'A positive number')
    style.fontSizePx = value.fontSizePx
  }

  if (value.fontWeight !== undefined) {
    if (!text(value.fontWeight, 40)) return fail(`${path}.fontWeight`, 'A font weight string')
    style.fontWeight = value.fontWeight
  }

  if (value.lineHeightPx !== undefined) {
    if (!finiteNumber(value.lineHeightPx) || value.lineHeightPx <= 0)
      return fail(`${path}.lineHeightPx`, 'A positive number')
    style.lineHeightPx = value.lineHeightPx
  }

  if (value.textAlign !== undefined) {
    if (value.textAlign !== 'left' && value.textAlign !== 'center' && value.textAlign !== 'right') {
      return fail(`${path}.textAlign`, 'left, center, or right')
    }
    style.textAlign = value.textAlign
  }

  if (value.color !== undefined) {
    if (!text(value.color, 64)) return fail(`${path}.color`, 'A color string')
    style.color = value.color
  }

  if (value.backgroundColor !== undefined) {
    if (!text(value.backgroundColor, 64)) return fail(`${path}.backgroundColor`, 'A color string')
    style.backgroundColor = value.backgroundColor
  }

  return style
}

export function decodeEditableRegions(value: unknown): readonly EditableRegion[] {
  if (!Array.isArray(value) || value.length > 200)
    return fail('regions', 'An array of at most 200 EditableRegion items')

  return value.map((item: unknown, index) => {
    const path = `regions[${index}]`
    if (
      !object(item) ||
      !only(item, ['nodeId', 'subPath', 'bounds', 'style']) ||
      !id(item.nodeId) ||
      (item.subPath !== undefined && (!text(item.subPath, 100) || !/^[\w.-]{1,100}$/.test(item.subPath))) ||
      !isBoxOverride(item.bounds)
    ) {
      return fail(path, 'A valid EditableRegion with positive bounds')
    }

    return {
      nodeId: item.nodeId,
      ...(typeof item.subPath === 'string' ? { subPath: item.subPath } : {}),
      bounds: { ...item.bounds },
      ...(item.style !== undefined ? { style: decodeRegionStyle(item.style, `${path}.style`) } : {}),
    }
  })
}

function isLayoutWarningCode(value: unknown): value is LayoutWarningCode {
  return value === 'ARTIFACT_OVERFLOW' || value === 'ARTIFACT_LAYOUT_GEOMETRY'
}

export function decodeLayoutWarnings(value: unknown): readonly LayoutWarning[] {
  if (!Array.isArray(value) || value.length > 100)
    return fail('layoutWarnings', 'An array of at most 100 LayoutWarning items')

  return value.map((item: unknown, index) => {
    const path = `layoutWarnings[${index}]`
    if (
      !object(item) ||
      !only(item, ['code', 'path', 'message', 'expected']) ||
      !isLayoutWarningCode(item.code) ||
      !text(item.path, 130) ||
      !text(item.message, 500) ||
      (item.expected !== undefined && !text(item.expected, 500))
    ) {
      return fail(path, 'A valid LayoutWarning with code ARTIFACT_OVERFLOW or ARTIFACT_LAYOUT_GEOMETRY')
    }

    return {
      code: item.code,
      path: item.path,
      message: item.message,
      ...(typeof item.expected === 'string' ? { expected: item.expected } : {}),
    }
  })
}

const MAX_PREVIEW_PAYLOAD_LENGTH = 4 * 1024 * 1024

export function decodeSlidePreviewPayload(value: unknown): SlidePreviewPayload {
  if (!object(value)) throw new FormatError('ARTIFACT_PREVIEW_INVALID')

  if (value.kind === 'html') {
    if (
      !only(value, ['kind', 'html']) ||
      typeof value.html !== 'string' ||
      value.html.length > MAX_PREVIEW_PAYLOAD_LENGTH
    ) {
      throw new FormatError('ARTIFACT_PREVIEW_INVALID')
    }
    return { kind: 'html', html: value.html }
  }

  if (value.kind === 'image') {
    if (
      !only(value, ['kind', 'mediaType', 'dataUrl']) ||
      (value.mediaType !== 'image/svg+xml' && value.mediaType !== 'image/png') ||
      typeof value.dataUrl !== 'string' ||
      value.dataUrl.length > MAX_PREVIEW_PAYLOAD_LENGTH
    ) {
      throw new FormatError('ARTIFACT_PREVIEW_INVALID')
    }
    const prefix = `data:${value.mediaType};base64,`
    if (!value.dataUrl.startsWith(prefix)) throw new FormatError('ARTIFACT_PREVIEW_INVALID')
    const base64 = value.dataUrl.slice(prefix.length)
    if (base64.length === 0 || !/^[A-Za-z0-9+/=]+$/.test(base64)) {
      throw new FormatError('ARTIFACT_PREVIEW_INVALID')
    }
    return { kind: 'image', mediaType: value.mediaType, dataUrl: value.dataUrl }
  }

  throw new FormatError('ARTIFACT_PREVIEW_INVALID')
}

export function decodeArtifactDescriptor(value: unknown): ArtifactDescriptor {
  if (
    !object(value) ||
    !only(value, ['format', 'mediaType', 'extension', 'policyVersion', 'documentVersion', 'template']) ||
    !id(value.format) ||
    typeof value.extension !== 'string' ||
    !/^[a-z0-9]{1,10}$/.test(value.extension) ||
    typeof value.mediaType !== 'string' ||
    !/^[a-z][a-z0-9.+-]*\/[a-z][a-z0-9.+-]*$/.test(value.mediaType) ||
    !id(value.policyVersion) ||
    (value.documentVersion !== undefined && value.documentVersion !== 1) ||
    !object(value.template) ||
    !only(value.template, ['id', 'version']) ||
    !id(value.template.id) ||
    !Number.isSafeInteger(value.template.version) ||
    Number(value.template.version) < 1
  )
    throw new FormatError('ARTIFACT_DESCRIPTOR_INVALID')
  return structuredClone(value) as unknown as ArtifactDescriptor
}

export function requiredSlideText(slide: {
  readonly title: string
  readonly blocks?: readonly ContentBlock[]
}): string[] {
  return [
    slide.title,
    ...(slide.blocks ?? []).flatMap(b =>
      b.kind === 'web-image' && b.required === false
        ? []
        : b.kind === 'bullets'
          ? b.items
          : b.kind === 'columns'
            ? b.columns.flatMap(c => c.bullets)
            : b.kind === 'metrics'
              ? b.items.flatMap(m => [m.value, m.label])
              : 'text' in b
                ? [b.text]
                : b.caption
                  ? [b.caption]
                  : [],
    ),
  ]
}
