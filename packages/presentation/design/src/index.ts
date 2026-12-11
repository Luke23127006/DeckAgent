import { createHash } from 'node:crypto'
import { DesignError } from './contracts.ts'
import type {
  BrandAsset,
  CatalogRef,
  ContentBlock,
  DesignCatalog,
  DesignSnapshot,
  DeckKind,
  DesignSystem,
  FrameShape,
  SlideContentPlan,
  SlideKindStyle,
  SlideLayout,
  ChromeItem,
  Template,
  ThemeValues,
  LayoutIssue,
} from './contracts.ts'

export {
  applyBrandReading,
  readLogoPlacement,
  logoPlacementFromPictures,
  removeBrandAsset,
  brandFontFamily,
  brandFontValue,
  normalizeDesignSystemName,
  sameDesignSystemName,
  withBrandAssets,
} from './brand-reading.ts'

import { brandFontValue, validLayoutIds, validPlacement } from './brand-reading.ts'
import { contrast, MIN_CONTRAST } from './slide-frame.ts'
import { kindDesignSystems } from './built-in-design-systems.ts'
export { frameSvg, slideFrameFromShapes } from './slide-frame.ts'
export { slideLayoutFromSlides } from './slide-layout.ts'
export { DesignError } from './contracts.ts'
export type { WebImageIntent } from './contracts.ts'

export type {
  DeckKind,
  BrandAsset,
  BrandReading,
  CatalogRef,
  ContentBlock,
  DeckFormat,
  DesignCatalog,
  DesignSnapshot,
  DesignSystem,
  FrameShape,
  Layout,
  LogoPlacement,
  PptxLogoPlacement,
  PptxPicture,
  PptxPictureFile,
  PptxShape,
  PptxShapeFile,
  SlideFrameReading,
  SlideContentPlan,
  SlideKindStyle,
  SlideLayoutReading,
  PptxSlideFacts,
  PptxSlideText,
  SlideLayout,
  ChromeItem,
  ChromeRole,
  Template,
  ThemeValues,
  LayoutIssue,
  BrandSource,
  NotUsedRule,
  RuleConflict,
  ThemeRole,
  ThemeValueSource,
} from './contracts.ts'

function immutable<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) immutable(child)
    Object.freeze(value)
  }
  return value
}

const system: DesignSystem = immutable({
  id: 'deckagent-neutral',
  version: 1,
  name: 'DeckAgent Neutral',
  theme: {
    'color.background': '#FFFFFF',
    'color.surface': '#F1F5F9',
    'color.text': '#0F172A',
    'color.muted': '#475569',
    'color.accent': '#2563EB',
    'color.accent2': '#0D9488',
    'color.accent3': '#D97706',
    'color.onAccent': '#FFFFFF',
    'color.border': '#CBD5E1',
    'font.heading': 'system-ui, sans-serif',
    'font.body': 'system-ui, sans-serif',
    'type.display': 48,
    'type.heading': 36,
    'type.body': 24,
    'type.caption': 16,
    'space.unit': 8,
    'type.lineHeight': 1.35,
  },
  rules: [
    'Keep content readable with little decoration.',
    'Use accent colour deliberately.',
    'Do not invent theme roles or conceal missing content.',
  ],
  brandAssets: [],
})

const template: Template = immutable({
  id: 'html-basic',
  version: 1,
  name: 'HTML Basic',
  format: 'html',
  layouts: [
    { id: 'cover', contentKinds: ['subtitle'], capacity: { title: 80, subtitle: 160 } },
    { id: 'section', contentKinds: ['lead'], capacity: { title: 80, lead: 240 } },
    { id: 'title-body', contentKinds: ['bullets'], capacity: { title: 80, minBullets: 1, maxBullets: 5, bullet: 140 } },
    {
      id: 'two-column',
      contentKinds: ['columns'],
      capacity: { title: 80, columns: 2, minBullets: 1, maxBullets: 3, bullet: 120 },
    },
    {
      id: 'key-figures',
      contentKinds: ['metrics', 'source-note'],
      capacity: { title: 80, minMetrics: 1, maxMetrics: 3, value: 24, label: 80, note: 160 },
    },
    {
      id: 'image-text',
      contentKinds: ['image', 'bullets'],
      capacity: { title: 80, images: 1, minBullets: 1, maxBullets: 3, bullet: 140, caption: 160 },
    },
  ],
})

const templateV2: Template = immutable({
  ...template,
  version: 2,
  layouts: [
    ...template.layouts,
    {
      id: 'image-pair',
      contentKinds: ['image', 'bullets'],
      capacity: { title: 80, images: 2, minBullets: 1, maxBullets: 2, bullet: 140, caption: 160 },
    },
  ],
})

const templateV3: Template = immutable({
  ...templateV2,
  version: 3,
  layouts: templateV2.layouts.map(layout => ({
    ...layout,
    contentKinds: layout.id === 'section' ? ['lead', 'text'] : layout.contentKinds,
    capacity: {
      ...layout.capacity,
      ...(layout.id === 'section' ? { lead: 180, text: 300 } : {}),
      ...(layout.id === 'image-text' ? { bullet: 100, caption: 120 } : {}),
      ...(layout.id === 'image-pair' ? { bullet: 90, caption: 100 } : {}),
    },
  })),
})

const templateV4: Template = immutable({
  ...templateV3,
  version: 4,
  layouts: [
    ...templateV3.layouts,
    { id: 'agenda', contentKinds: ['bullets'], capacity: { title: 80, minBullets: 2, maxBullets: 6, bullet: 60 } },
    {
      id: 'cards',
      contentKinds: ['columns'],
      capacity: { title: 80, minColumns: 2, maxColumns: 3, minBullets: 1, maxBullets: 3, bullet: 90 },
    },
    {
      id: 'big-number',
      contentKinds: ['metrics', 'source-note'],
      capacity: { title: 80, minMetrics: 1, maxMetrics: 1, value: 12, label: 120, note: 160 },
    },
    {
      id: 'timeline',
      contentKinds: ['metrics'],
      capacity: { title: 80, minMetrics: 3, maxMetrics: 5, value: 16, label: 70 },
    },
    { id: 'quote', contentKinds: ['lead', 'source-note'], capacity: { title: 80, lead: 220, note: 80 } },
    {
      id: 'table',
      contentKinds: ['columns'],
      capacity: { title: 80, minColumns: 2, maxColumns: 4, minBullets: 3, maxBullets: 6, bullet: 40 },
    },
    { id: 'closing', contentKinds: ['subtitle'], capacity: { title: 80, subtitle: 160 } },
  ],
})

function selectedTemplate(value: unknown): Template {
  if (value === undefined) return templateV4
  if (isRecord(value) && only(value, ['id', 'version']) && value.id === template.id) {
    if (value.version === 1) return template
    if (value.version === 2) return templateV2
    if (value.version === 3) return templateV3
    if (value.version === 4) return templateV4
  }
  throw new DesignError('DESIGN_TEMPLATE_NOT_FOUND')
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

export const builtInDesignCatalog: DesignCatalog = immutable({ designSystems: [system, ...kindDesignSystems] })

export function createDesignCatalog(custom: readonly unknown[]): DesignCatalog {
  const ids = new Set(builtInDesignCatalog.designSystems.map(item => item.id))
  const items = custom.map(item => {
    const valid = validDesignSystem(item)
    if (ids.has(valid.id)) throw new DesignError('DESIGN_CATALOG_INVALID')
    ids.add(valid.id)
    return valid
  })
  return immutable({ designSystems: [...builtInDesignCatalog.designSystems, ...items] })
}

function validDesignSystem(value: unknown): DesignSystem {
  const invalid = (): never => {
    throw new DesignError('DESIGN_CATALOG_INVALID')
  }
  if (
    !isRecord(value) ||
    !only(value, [
      'id',
      'version',
      'name',
      'deckKind',
      'preferredLayouts',
      'theme',
      'rules',
      'brandAssets',
      'frame',
      'slideLayout',
    ]) ||
    (value.deckKind !== undefined && !deckKinds.some(kind => kind.id === value.deckKind)) ||
    typeof value.id !== 'string' ||
    !/^[a-z0-9-]{1,100}$/.test(value.id) ||
    !Number.isSafeInteger(value.version) ||
    Number(value.version) < 1 ||
    typeof value.name !== 'string' ||
    !value.name.trim() ||
    !Array.isArray(value.rules) ||
    !value.rules.every(text) ||
    !Array.isArray(value.brandAssets)
  )
    return invalid()

  const brandAssets = validBrandAssets(value.brandAssets)
  if (!brandAssets) return invalid()
  const frame = Object.hasOwn(value, 'frame') ? (validFrame(value.frame) ?? invalid()) : undefined
  const slideLayout = Object.hasOwn(value, 'slideLayout')
    ? (validSlideLayout(value.slideLayout) ?? invalid())
    : undefined
  const preferredLayouts = Object.hasOwn(value, 'preferredLayouts')
    ? (validLayoutIds(value.preferredLayouts) ?? invalid())
    : undefined
  let theme: ThemeValues
  try {
    theme = validateTheme(value.theme, brandAssets)
  } catch (error) {
    if (error instanceof DesignError) return invalid()
    throw error
  }
  return {
    id: value.id,
    version: Number(value.version),
    name: value.name,
    ...(value.deckKind !== undefined ? { deckKind: deckKindOf(value.deckKind) } : {}),
    ...(preferredLayouts ? { preferredLayouts } : {}),
    theme,
    rules: value.rules.map(String),
    brandAssets,
    ...(frame ? { frame } : {}),
    ...(slideLayout ? { slideLayout } : {}),
  }
}

/** The kinds of deck and the main parts of the outline of each kind (FR-008.d). */
export const deckKinds: readonly {
  readonly id: DeckKind
  readonly name: string
  readonly outlineParts: readonly string[]
}[] = immutable([
  {
    id: 'pitch',
    name: 'Pitching',
    outlineParts: [
      'Problem',
      'Solution',
      'Market',
      'Product',
      'Business model',
      'Traction',
      'Competition',
      'Team',
      'Ask',
    ],
  },
  {
    id: 'lecture',
    name: 'Lecture',
    outlineParts: [
      'Learning objectives',
      'What you already know',
      'Key concepts',
      'Worked examples',
      'Practice',
      'Summary',
      'Next lesson',
    ],
  },
  {
    id: 'student',
    name: 'Student report',
    outlineParts: ['Introduction', 'Objectives', 'Method', 'Results', 'Discussion', 'Conclusion', 'References'],
  },
  {
    id: 'business',
    name: 'Business report',
    outlineParts: ['Executive summary', 'Context', 'Results', 'Analysis', 'Risks', 'Plan', 'Decisions needed'],
  },
])

function deckKindOf(value: unknown): DeckKind {
  const kind = deckKinds.find(entry => entry.id === value)
  if (!kind) throw new DesignError('DESIGN_CATALOG_INVALID')
  return kind.id
}

export function listDesignSystems(catalog: DesignCatalog = builtInDesignCatalog): readonly DesignSystem[] {
  return catalog.designSystems
}

export function listTemplates(format: string): readonly Template[] {
  if (format !== 'html') throw new DesignError('DESIGN_FORMAT_UNAVAILABLE')
  return [templateV4, templateV3, templateV2, template]
}

function selectedDesignSystem(value: unknown, catalog: DesignCatalog): DesignSystem {
  if (value === undefined) return system
  const found =
    isRecord(value) && only(value, ['id', 'version'])
      ? catalog.designSystems.find(item => item.id === value.id && item.version === value.version)
      : undefined
  if (!found) throw new DesignError('DESIGN_SYSTEM_NOT_FOUND')
  return found
}

/** Roles that a theme of Revision 10 does not have. Each takes the value of `color.accent` (BR-017.V1). */
const LATER_ROLES: readonly (keyof ThemeValues)[] = ['color.accent2', 'color.accent3']

export function validateTheme(value: unknown, assets: readonly BrandAsset[] = []): ThemeValues {
  if (!isRecord(value) || Object.keys(value).some(key => !Object.hasOwn(system.theme, key)))
    throw new DesignError('DESIGN_THEME_INVALID')
  const result = { ...system.theme }
  for (const role of Object.keys(system.theme) as (keyof ThemeValues)[]) {
    const item = !Object.hasOwn(value, role) && LATER_ROLES.includes(role) ? value['color.accent'] : value[role]
    if (!Object.hasOwn(value, role) && !LATER_ROLES.includes(role)) throw new DesignError('DESIGN_THEME_INVALID')
    if (role.startsWith('color.')) {
      if (typeof item !== 'string' || !/^#[a-f0-9]{6}$/i.test(item)) throw new DesignError('DESIGN_THEME_INVALID')
    } else if (role.startsWith('font.')) {
      if (
        item !== 'system-ui, sans-serif' &&
        !assets.some(asset => asset.kind === 'font' && asset.role === role && brandFontValue(asset) === item)
      )
        throw new DesignError('DESIGN_FONT_UNAVAILABLE')
    } else if (typeof item !== 'number' || !Number.isFinite(item) || item <= 0)
      throw new DesignError('DESIGN_THEME_INVALID')
    Object.assign(result, { [role]: item })
  }
  return immutable(result)
}

export function resolveDesign(value: unknown = {}, catalog: DesignCatalog = builtInDesignCatalog): DesignSnapshot {
  if (
    !isRecord(value) ||
    Object.keys(value).some(k => !['format', 'designSystem', 'template', 'overrides'].includes(k))
  )
    throw new DesignError('DESIGN_SELECTION_INVALID')
  if (value.format !== undefined && value.format !== 'html') throw new DesignError('DESIGN_FORMAT_UNAVAILABLE')

  const chosenSystem = selectedDesignSystem(value.designSystem, catalog)
  const chosenTemplate = selectedTemplate(value.template)
  if (
    value.overrides !== undefined &&
    (!isRecord(value.overrides) || Object.keys(value.overrides).some(k => !Object.hasOwn(system.theme, k)))
  )
    throw new DesignError('DESIGN_THEME_INVALID')

  const theme = validateTheme(
    { ...chosenSystem.theme, ...(isRecord(value.overrides) ? value.overrides : {}) },
    chosenSystem.brandAssets,
  )
  const snapshot = {
    format: 'html' as const,
    designSystem: { id: chosenSystem.id, version: chosenSystem.version },
    template: { id: chosenTemplate.id, version: chosenTemplate.version },
    theme,
    rules: [...chosenSystem.rules],
    brandAssets: chosenSystem.brandAssets.map(asset => ({ ...asset })),
    ...(chosenSystem.frame ? { frame: chosenSystem.frame.map(shape => copyShape(shape)) } : {}),
    ...(chosenSystem.slideLayout ? { slideLayout: copySlideLayout(chosenSystem.slideLayout) } : {}),
    viewport: { width: 1280 as const, height: 720 as const },
  }
  return immutable({ ...snapshot, fingerprint: createHash('sha256').update(JSON.stringify(snapshot)).digest('hex') })
}

/** Decode an existing snapshot without resolving it against today's mutable selection. */
export function decodeDesignSnapshot(value: unknown): DesignSnapshot {
  const invalid = (): never => {
    throw new DesignError('DESIGN_SNAPSHOT_INVALID')
  }
  if (
    !isRecord(value) ||
    !only(value, [
      'format',
      'designSystem',
      'template',
      'theme',
      'rules',
      'brandAssets',
      'frame',
      'slideLayout',
      'viewport',
      'fingerprint',
    ]) ||
    value.format !== 'html' ||
    !isRecord(value.designSystem) ||
    !isRecord(value.template) ||
    !isRecord(value.viewport) ||
    value.viewport.width !== 1280 ||
    value.viewport.height !== 720 ||
    !only(value.viewport, ['width', 'height']) ||
    !Array.isArray(value.rules) ||
    !value.rules.every(text) ||
    !Array.isArray(value.brandAssets)
  )
    return invalid()

  const brandAssets = validBrandAssets(value.brandAssets) ?? invalid()
  const frame = Object.hasOwn(value, 'frame') ? (validFrame(value.frame) ?? invalid()) : undefined
  const slideLayout = Object.hasOwn(value, 'slideLayout')
    ? (validSlideLayout(value.slideLayout) ?? invalid())
    : undefined
  let theme: ThemeValues
  try {
    theme = validateTheme(value.theme, brandAssets)
  } catch (error) {
    if (error instanceof DesignError && error.code === 'DESIGN_FONT_UNAVAILABLE' && brandAssets.length > 0)
      return invalid()
    throw error
  }

  const ref = (v: Record<string, unknown>): CatalogRef => {
    if (
      !only(v, ['id', 'version']) ||
      typeof v.id !== 'string' ||
      !/^[a-z0-9-]{1,100}$/.test(v.id) ||
      !Number.isSafeInteger(v.version) ||
      Number(v.version) < 1
    )
      return invalid()
    return { id: v.id, version: Number(v.version) }
  }
  const snapshot = {
    format: 'html' as const,
    designSystem: ref(value.designSystem),
    template: ref(value.template),
    theme,
    rules: value.rules.map(String),
    brandAssets,
    ...(frame ? { frame } : {}),
    ...(slideLayout ? { slideLayout } : {}),
    viewport: { width: 1280 as const, height: 720 as const },
  }
  const fingerprint = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex')
  if (value.fingerprint !== fingerprint) return invalid()

  return immutable({ ...snapshot, fingerprint })
}

const MEDIA_TYPES = ['image/png', 'image/jpeg', 'image/svg+xml', 'font/ttf', 'font/otf', 'font/woff2'] as const

/** Checks the logo and fonts of a design system: at most one logo and one font for each role (BR-017.V7). */
function validBrandAssets(value: readonly unknown[]): BrandAsset[] | undefined {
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
function validSlideLayout(value: unknown): SlideLayout | undefined {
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

function copySlideLayout(layout: SlideLayout): SlideLayout {
  return {
    ...layout,
    ...(layout.cover ? { cover: copyStyle(layout.cover) } : {}),
    ...(layout.section ? { section: copyStyle(layout.section) } : {}),
    ...(layout.chrome ? { chrome: layout.chrome.map(item => ({ ...item })) } : {}),
  }
}

/** The design that a slide of this layout shows: the style of cover and section slides (BR-017.V10). */
/** The style of the slides of this layout: `cover` and `closing` take the cover style (BR-017.V10). */
export function slideKindStyle(design: DesignSnapshot, layoutId: string): SlideKindStyle | undefined {
  if (layoutId === 'cover' || layoutId === 'closing') return design.slideLayout?.cover
  return layoutId === 'section' ? design.slideLayout?.section : undefined
}

export function designForLayout(design: DesignSnapshot, layoutId: string): DesignSnapshot {
  const style = slideKindStyle(design, layoutId)
  if (!style || !design.slideLayout) return design
  const { frame, ...rest } = design
  return immutable({
    ...rest,
    theme: {
      ...design.theme,
      'color.background': style.background,
      'color.text': style.text,
      'color.muted': style.text,
    },
    ...(typeof style.frame !== 'boolean' ? { frame: style.frame } : frame && style.frame ? { frame } : {}),
    slideLayout: { ...design.slideLayout, titleAlign: style.align },
  })
}

const isFrameKind = (value: unknown): value is FrameShape['kind'] =>
  value === 'rect' || value === 'roundRect' || value === 'ellipse'

const copyShape = (shape: FrameShape): FrameShape => ({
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
function validFrame(value: unknown): readonly FrameShape[] | undefined {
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

const only = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).every(key => keys.includes(key))

const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim() && value.isWellFormed()
const texts = (value: unknown): value is string[] => Array.isArray(value) && value.length > 0 && value.every(text)

export function validateContentPlan(value: unknown): SlideContentPlan {
  const invalid = (): never => {
    throw new DesignError('DESIGN_CONTENT_INVALID')
  }
  if (!isRecord(value) || !only(value, ['title', 'blocks']) || !text(value.title) || !Array.isArray(value.blocks))
    return invalid()
  try {
    if (Buffer.byteLength(JSON.stringify(value)) > 256 * 1024) return invalid()
  } catch {
    return invalid()
  }
  const blocks = value.blocks.map((block: unknown): ContentBlock => {
    if (!isRecord(block)) return invalid()

    if (block.kind === 'subtitle' || block.kind === 'lead' || block.kind === 'text' || block.kind === 'source-note') {
      if (!only(block, ['kind', 'text']) || !text(block.text)) return invalid()
      return { kind: block.kind, text: block.text }
    }

    if (block.kind === 'bullets') {
      if (!only(block, ['kind', 'items']) || !texts(block.items)) return invalid()
      return { kind: block.kind, items: [...block.items] }
    }

    if (block.kind === 'columns') {
      if (!only(block, ['kind', 'columns']) || !Array.isArray(block.columns) || !block.columns.length) return invalid()
      return {
        kind: block.kind,
        columns: block.columns.map((column: unknown) => {
          if (!isRecord(column) || !only(column, ['bullets']) || !texts(column.bullets)) return invalid()
          return { bullets: [...column.bullets] }
        }),
      }
    }

    if (block.kind === 'metrics') {
      if (!only(block, ['kind', 'items']) || !Array.isArray(block.items) || !block.items.length) return invalid()
      return {
        kind: block.kind,
        items: block.items.map((item: unknown) => {
          if (!isRecord(item) || !only(item, ['value', 'label']) || !text(item.value) || !text(item.label))
            return invalid()
          return { value: item.value, label: item.label }
        }),
      }
    }

    if (block.kind === 'web-image') {
      if (
        !only(block, ['kind', 'query', 'caption', 'required', 'intent', 'provider', 'replace']) ||
        !text(block.query) ||
        block.query.length > 500 ||
        (block.caption !== undefined && !text(block.caption)) ||
        (block.required !== undefined && typeof block.required !== 'boolean') ||
        (block.replace !== undefined && typeof block.replace !== 'boolean') ||
        (block.provider !== undefined && !['tavily', 'commons'].includes(String(block.provider))) ||
        (block.intent !== undefined &&
          (!isRecord(block.intent) ||
            !only(block.intent, ['subject', 'role', 'mustInclude', 'mustAvoid', 'aspect']) ||
            !text(block.intent.subject) ||
            block.intent.subject.length > 500 ||
            !text(block.intent.role) ||
            block.intent.role.length > 500 ||
            !Array.isArray(block.intent.mustInclude) ||
            block.intent.mustInclude.length > 10 ||
            !block.intent.mustInclude.every((v: unknown) => text(v) && v.length <= 300) ||
            !Array.isArray(block.intent.mustAvoid) ||
            block.intent.mustAvoid.length > 10 ||
            !block.intent.mustAvoid.every((v: unknown) => text(v) && v.length <= 300) ||
            !['landscape', 'portrait', 'square', 'any'].includes(String(block.intent.aspect))))
      )
        return invalid()
      return {
        kind: 'web-image' as const,
        query: block.query,
        ...(typeof block.caption === 'string' ? { caption: block.caption } : {}),
        ...(typeof block.required === 'boolean' ? { required: block.required } : {}),
        ...(typeof block.replace === 'boolean' ? { replace: block.replace } : {}),
        ...(block.provider === 'tavily' || block.provider === 'commons' ? { provider: block.provider } : {}),
        ...(block.intent ? { intent: block.intent as unknown as import('./contracts.ts').WebImageIntent } : {}),
      }
    }

    if (block.kind === 'image') {
      if (
        !only(block, ['kind', 'attachmentId', 'caption']) ||
        typeof block.attachmentId !== 'string' ||
        !/^att-[a-f0-9-]{36}$/.test(block.attachmentId) ||
        (block.caption !== undefined && !text(block.caption))
      )
        return invalid()
      return {
        kind: block.kind,
        attachmentId: block.attachmentId,
        ...(typeof block.caption === 'string' ? { caption: block.caption } : {}),
      }
    }

    return invalid()
  })
  return immutable({ title: value.title, blocks })
}

export function findCompatibleLayouts(
  input: unknown,
  templateRef?: CatalogRef,
): { readonly candidates: readonly Template['layouts'][number][]; readonly fallbackAllowed: boolean } {
  const template = selectedTemplate(templateRef)
  const plan = validateContentPlan(input)
  const length = (value: string) => [...value].length
  const candidates = template.layouts.filter(layout => {
    const c = layout.capacity
    if (
      length(plan.title) > c.title! ||
      plan.blocks.some(block => !layout.contentKinds.includes(block.kind === 'web-image' ? 'image' : block.kind))
    )
      return false

    const count = (kind: ContentBlock['kind']) =>
      plan.blocks.filter(b => (b.kind === 'web-image' ? 'image' : b.kind) === kind).length
    const bulletsFit = (items: readonly string[]) =>
      items.length >= c.minBullets! && items.length <= c.maxBullets! && items.every(item => length(item) <= c.bullet!)
    const columnsFit = (columns: readonly { readonly bullets: readonly string[] }[]) =>
      columns.length >= (c.minColumns ?? 0) &&
      columns.length <= (c.maxColumns ?? 0) &&
      columns.every(col => bulletsFit(col.bullets))
    const metricsFit = (items: readonly { readonly value: string; readonly label: string }[]) =>
      items.length >= (c.minMetrics ?? 0) &&
      items.length <= (c.maxMetrics ?? 0) &&
      items.every(item => length(item.value) <= (c.value ?? 0) && length(item.label) <= (c.label ?? 0))
    if (layout.id === 'agenda')
      return plan.blocks.length === 1 && plan.blocks.every(b => b.kind === 'bullets' && bulletsFit(b.items))
    if (layout.id === 'cards')
      return plan.blocks.length === 1 && plan.blocks.every(b => b.kind === 'columns' && columnsFit(b.columns))
    if (layout.id === 'table')
      return (
        plan.blocks.length === 1 &&
        plan.blocks.every(
          b =>
            b.kind === 'columns' &&
            columnsFit(b.columns) &&
            b.columns.every(col => col.bullets.length === b.columns[0]?.bullets.length),
        )
      )
    if (layout.id === 'big-number' || layout.id === 'timeline')
      return (
        count('metrics') === 1 &&
        count('source-note') <= 1 &&
        plan.blocks.every(b =>
          b.kind === 'metrics' ? metricsFit(b.items) : 'text' in b && length(b.text) <= (c.note ?? 0),
        )
      )
    if (layout.id === 'quote')
      return (
        count('lead') === 1 &&
        count('source-note') <= 1 &&
        plan.blocks.every(b => 'text' in b && length(b.text) <= (b.kind === 'lead' ? (c.lead ?? 0) : (c.note ?? 0)))
      )
    if (layout.id === 'cover' || layout.id === 'closing')
      return count('subtitle') <= 1 && plan.blocks.every(b => 'text' in b && length(b.text) <= c.subtitle!)

    if (layout.id === 'section')
      if (template.version >= 3)
        return (
          count('lead') <= 1 &&
          count('text') <= 1 &&
          plan.blocks.length >= 1 &&
          plan.blocks.every(b => 'text' in b && length(b.text) <= (b.kind === 'lead' ? c.lead! : c.text!))
        )

    if (layout.id === 'section')
      return plan.blocks.length === 1 && plan.blocks.every(b => 'text' in b && length(b.text) <= c.lead!)
    if (layout.id === 'title-body')
      return plan.blocks.length === 1 && plan.blocks.every(b => b.kind === 'bullets' && bulletsFit(b.items))
    if (layout.id === 'two-column')
      return (
        plan.blocks.length === 1 &&
        plan.blocks.every(
          b =>
            b.kind === 'columns' && b.columns.length === c.columns && b.columns.every(col => bulletsFit(col.bullets)),
        )
      )
    if (layout.id === 'key-figures')
      return (
        count('metrics') === 1 &&
        count('source-note') <= 1 &&
        plan.blocks.every(b =>
          b.kind === 'metrics'
            ? b.items.length >= c.minMetrics! &&
              b.items.length <= c.maxMetrics! &&
              b.items.every(item => length(item.value) <= c.value! && length(item.label) <= c.label!)
            : 'text' in b && length(b.text) <= c.note!,
        )
      )

    return (
      count('image') === c.images &&
      (layout.id === 'image-pair' ? count('bullets') <= 1 : count('bullets') === 1) &&
      plan.blocks.every(b =>
        b.kind === 'image' || b.kind === 'web-image'
          ? !b.caption || length(b.caption) <= c.caption!
          : b.kind === 'bullets' && bulletsFit(b.items),
      )
    )
  })
  return immutable({ candidates, fallbackAllowed: candidates.length === 0 && template.version < 3 })
}

export function resolveLayout(plan: unknown, id: string, templateRef?: CatalogRef) {
  const result = findCompatibleLayouts(plan, templateRef)
  if (id === 'custom' && result.fallbackAllowed) return immutable({ kind: 'custom' as const })
  const layout = result.candidates.find(layout => layout.id === id)
  if (!layout) throw new DesignError('DESIGN_LAYOUT_INCOMPATIBLE')
  return immutable({ kind: 'built-in' as const, layout })
}

/** One catalog assessment serves model staging, confirmation and browser review. No rejected text is returned. */
export function reviewLayouts(slides: readonly SlideContentPlan[], templateRef?: CatalogRef): readonly LayoutIssue[] {
  if (selectedTemplate(templateRef).version < 3) return []
  const issues: LayoutIssue[] = []
  for (const [slideIndex, input] of slides.entries()) {
    const plan = validateContentPlan({ title: input.title, blocks: input.blocks })
    const result = findCompatibleLayouts(plan, templateRef)
    if (result.candidates.length || result.fallbackAllowed) continue
    // Project only content shape to find the layout whose field capacities explain the rejection.
    const shape: SlideContentPlan = {
      title: 'X',
      blocks: plan.blocks.map(block => {
        if (block.kind === 'bullets') return { ...block, items: block.items.map(() => 'X') }
        if (block.kind === 'columns')
          return { ...block, columns: block.columns.map(c => ({ bullets: c.bullets.map(() => 'X') })) }
        if (block.kind === 'metrics') return { ...block, items: block.items.map(() => ({ value: 'X', label: 'X' })) }
        if (block.kind === 'image' || block.kind === 'web-image')
          return { ...block, ...(block.caption ? { caption: 'X' } : {}) }
        return { ...block, text: 'X' }
      }),
    }
    const matches = findCompatibleLayouts(shape, templateRef)
      .candidates.map(layout => {
        const found: LayoutIssue[] = [],
          capacity = layout.capacity
        const check = (text: string, limit: number | undefined, path: string) => {
          const actual = [...text].length
          if (limit !== undefined && actual > limit)
            found.push({
              code: 'DESIGN_LAYOUT_INCOMPATIBLE',
              slideIndex,
              layoutId: layout.id,
              path: `slides[${slideIndex}].${path}`,
              actual,
              limit,
              message: 'The content exceeds the selected layout field capacity.',
              expected: `At most ${limit} Unicode characters. Rephrase while preserving required meaning; do not truncate or change image/source choices.`,
            })
        }
        check(plan.title, capacity.title, 'title')
        for (const [i, block] of plan.blocks.entries()) {
          const path = `blocks[${i}]`
          if (block.kind === 'bullets') {
            for (const [j, text] of block.items.entries()) check(text, capacity.bullet, `${path}.items[${j}]`)
          } else if (block.kind === 'columns') {
            for (const [j, col] of block.columns.entries())
              for (const [k, text] of col.bullets.entries())
                check(text, capacity.bullet, `${path}.columns[${j}].bullets[${k}]`)
          } else if (block.kind === 'metrics')
            block.items.forEach((item, j) => {
              check(item.value, capacity.value, `${path}.items[${j}].value`)
              check(item.label, capacity.label, `${path}.items[${j}].label`)
            })
          else if (block.kind === 'image' || block.kind === 'web-image') {
            if (block.caption) check(block.caption, capacity.caption, `${path}.caption`)
          } else check(block.text, capacity[block.kind === 'source-note' ? 'note' : block.kind], `${path}.text`)
        }
        return found
      })
      .toSorted((a, b) => a.length - b.length)
    issues.push(
      ...(matches[0]?.length
        ? matches[0]
        : [
            {
              code: 'DESIGN_LAYOUT_INCOMPATIBLE' as const,
              slideIndex,
              path: `slides[${slideIndex}].blocks`,
              message: 'No controlled layout fits these content kinds or counts.',
              expected:
                'Use the supplied catalog content kinds and counts. Preserve required content, images and slide count.',
            },
          ]),
    )
    if (issues.length >= 32) break
  }
  return immutable(issues.slice(0, 32))
}
