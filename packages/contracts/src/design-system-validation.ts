import { z } from 'zod'
import type {
  BrandFileList,
  DeckStartList,
  BrandFileUseBody,
  BrandFileView,
  DesignSystemDeleteBody,
  DesignSystemList,
  DesignSystemProposalStart,
  DesignSystemProposalView,
  DesignSystemSaveBody,
  DesignSystemSaveResult,
} from './design-systems.ts'
import { RequestValidationError } from './request-validation.ts'
import { invalidResponse, nonNegativeInt } from './validation-primitives.ts'

const color = z.string().regex(/^#[0-9a-f]{6}$/i)
const font = z.string().min(1).max(200)
const size = z.number().positive().finite()

const themeFields = z.strictObject({
  'color.background': color,
  'color.surface': color,
  'color.text': color,
  'color.muted': color,
  'color.accent': color,
  'color.accent2': color.exactOptional(),
  'color.accent3': color.exactOptional(),
  'color.onAccent': color,
  'color.border': color,
  'font.heading': font,
  'font.body': font,
  'type.display': size,
  'type.heading': size,
  'type.body': size,
  'type.caption': size,
  'space.unit': size,
  'type.lineHeight': size,
})

const themeSchema = themeFields.transform(withAccentRoles)

/** A theme of Revision 10 has no `color.accent2` and `color.accent3`. Each takes the value of `color.accent` (BR-017.V1). */
function withAccentRoles<
  T extends { readonly 'color.accent': string; readonly 'color.accent2'?: string; readonly 'color.accent3'?: string },
>(theme: T): T & { readonly 'color.accent2': string; readonly 'color.accent3': string } {
  return {
    ...theme,
    'color.accent2': theme['color.accent2'] ?? theme['color.accent'],
    'color.accent3': theme['color.accent3'] ?? theme['color.accent'],
  }
}

const logoPlacementSchema = z.strictObject({
  corner: z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right']),
  size: z.enum(['small', 'medium', 'large']),
})

const brandAssetSchema = z
  .strictObject({
    id: z.string().regex(/^ba-[0-9a-f]{64}$/),
    kind: z.enum(['logo', 'font']),
    name: z.string().min(1).max(255),
    mediaType: z.enum(['image/png', 'image/jpeg', 'image/svg+xml', 'font/ttf', 'font/otf', 'font/woff2']),
    role: z.enum(['font.heading', 'font.body']).nullable(),
    placement: logoPlacementSchema.exactOptional(),
  })
  .refine(asset =>
    asset.kind === 'logo'
      ? asset.role === null && asset.mediaType.startsWith('image/')
      : asset.role !== null && asset.mediaType.startsWith('font/') && asset.placement === undefined,
  )

/** The logo and fonts of a design system: at most one logo and at most one font for each role (BR-017.V7). */
export const brandAssetsSchema = z
  .array(brandAssetSchema)
  .refine(assets => new Set(assets.map(asset => asset.role ?? 'logo')).size === assets.length)

const frameShapeSchema = z
  .strictObject({
    kind: z.enum(['rect', 'roundRect', 'ellipse']),
    x: z.number().finite(),
    y: z.number().finite(),
    width: z.number().finite().positive(),
    height: z.number().finite().positive(),
    fill: z
      .string()
      .regex(/^#[0-9A-F]{6}$/)
      .nullable(),
    opacity: z.number().min(0.05).max(1).exactOptional(),
    stroke: z
      .strictObject({ color: z.string().regex(/^#[0-9A-F]{6}$/), width: z.number().int().min(1).max(8) })
      .exactOptional(),
  })
  .refine(shape => shape.fill !== null || shape.stroke !== undefined)

/** A slide frame: 1 to 12 filled shapes behind the content of each slide (BR-017.V9). */
export const frameSchema = z.array(frameShapeSchema).min(1).max(12)

const hexColorSchema = z.string().regex(/^#[0-9A-F]{6}$/)

const slideKindStyleSchema = z.strictObject({
  background: hexColorSchema,
  text: hexColorSchema,
  align: z.enum(['left', 'center']),
  frame: z.union([z.boolean(), frameSchema]),
  gradient: hexColorSchema.exactOptional(),
  numbered: z.boolean().exactOptional(),
})

const chromeSchema = z
  .array(
    z.strictObject({
      role: z.enum(['page-number', 'deck-title', 'section-title']),
      corner: z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right']),
    }),
  )
  .min(1)
  .max(3)
  .refine(
    items =>
      new Set(items.map(item => item.role)).size === items.length &&
      new Set(items.map(item => item.corner)).size === items.length,
  )

/** A slide layout: a margin of 24 to 96 px, the styles, and 1 to 3 chrome items in other corners (BR-017.V10). */
export const slideLayoutSchema = z
  .strictObject({
    margin: z.number().int().min(24).max(96).exactOptional(),
    titleAlign: z.enum(['left', 'center']).exactOptional(),
    cover: slideKindStyleSchema.exactOptional(),
    section: slideKindStyleSchema.exactOptional(),
    chrome: chromeSchema.exactOptional(),
  })
  .refine(layout => Object.keys(layout).length > 0)

/** The frame of a proposal or a deck start: empty when there is no frame. */
const frameListSchema = z.array(frameShapeSchema).max(12)

const designSystemViewSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9-]{1,100}$/),
    version: z.number().int().min(1),
    name: z.string().min(1).max(200),
    origin: z.enum(['built-in', 'custom']),
    theme: themeSchema,
    rules: z.array(z.string()),
    brandAssets: brandAssetsSchema,
    frame: frameListSchema,
    deckKind: z.enum(['pitch', 'lecture', 'student', 'business']).exactOptional(),
    savedAt: z.iso.datetime().nullable(),
  })
  .refine(view => (view.origin === 'built-in') === (view.savedAt === null))

const designSystemListSchema = z.strictObject({
  version: nonNegativeInt,
  designSystems: z.array(designSystemViewSchema),
})

const designSystemDeleteBodySchema = z.strictObject({ expectedVersion: nonNegativeInt })

export function decodeDesignSystemDeleteBody(value: unknown): DesignSystemDeleteBody {
  const parsed = designSystemDeleteBodySchema.safeParse(value)
  if (!parsed.success) throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
  return parsed.data
}

export function decodeDesignSystemList(value: unknown): DesignSystemList {
  const parsed = designSystemListSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  return parsed.data
}

const WORDS_LIMIT = 16000
const wordId = z.string().regex(/^[\w-]{1,100}$/)

const designSystemRefSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]{1,100}$/),
  version: z.number().int().min(1),
})

const namedRefSchema = designSystemRefSchema.extend({ name: z.string().min(1).max(200) })
const selectionSchema = z.strictObject({ provider: z.string().min(1), model: z.string().min(1) })

const proposalStartSchema = z
  .strictObject({
    setupId: wordId,
    selection: selectionSchema,
    words: z.string().refine(words => [...words].length <= WORDS_LIMIT),
    from: designSystemRefSchema,
    change: z.boolean(),
    deck: wordId.exactOptional(),
    deckKind: z.enum(['pitch', 'lecture', 'student', 'business']).exactOptional(),
    content: z.string().max(2000).exactOptional(),
  })
  .refine(start => start.deck === undefined || !start.change)

const brandSourceSchema = z.strictObject({ file: z.string().min(1).max(255), location: z.string().min(1).max(100) })

const proposalSchema = z
  .strictObject({
    from: namedRefSchema,
    target: namedRefSchema.nullable(),
    theme: themeSchema,
    sources: z.record(themeFields.keyof(), z.enum(['kept', 'words', 'file'])),
    fileSources: z.partialRecord(themeFields.keyof(), brandSourceSchema),
    ruleSources: z.array(brandSourceSchema.nullable()),
    rules: z.array(z.string().min(1)),
    notUsed: z.array(
      z.discriminatedUnion('kind', [
        z.strictObject({
          kind: z.literal('font'),
          role: z.enum(['font.heading', 'font.body']),
          value: z.string().min(1),
        }),
        z.strictObject({
          kind: z.literal('other'),
          text: z.string().min(1),
          reason: z.string().min(1),
          from: brandSourceSchema.nullable(),
        }),
      ]),
    ),
    conflicts: z.array(z.strictObject({ subject: z.string().min(1), values: z.array(z.string().min(1)).min(2) })),
    brandAssets: brandAssetsSchema,
    deck: wordId.nullable(),
    logoPlacementFrom: z.enum(['kept', 'words', 'file']).nullable(),
    logoPlacementFile: brandSourceSchema.nullable(),
    frame: frameListSchema,
    frameFrom: z.enum(['kept', 'file']).nullable(),
    frameFile: brandSourceSchema.nullable(),
    slideLayout: slideLayoutSchema.nullable(),
    slideLayoutFrom: z.enum(['kept', 'file']).nullable(),
    slideLayoutFile: brandSourceSchema.nullable(),
    deckKind: z.enum(['pitch', 'lecture', 'student', 'business']).nullable(),
    preferredLayouts: z.array(z.string().min(1)),
    uncoveredContent: z.array(z.string().min(1)),
  })
  .refine(
    proposal =>
      (proposal.logoPlacementFile !== null) === (proposal.logoPlacementFrom === 'file') &&
      (proposal.logoPlacementFrom !== null) ===
        proposal.brandAssets.some(asset => asset.kind === 'logo' && asset.placement !== undefined),
  )

const proposalViewSchema = z
  .strictObject({
    requestId: wordId,
    setupId: wordId,
    status: z.enum(['reading', 'proposed', 'failed', 'stopped']),
    selection: selectionSchema,
    errorCode: z.string().min(1).nullable(),
    proposal: proposalSchema.nullable(),
  })
  .refine(
    view =>
      (view.status === 'proposed') === (view.proposal !== null) &&
      (view.status === 'failed') === (view.errorCode !== null),
  )

const brandFileSchema = z
  .strictObject({
    fileId: z.string().regex(/^bf-[\w-]{1,100}$/),
    name: z.string().min(1).max(255),
    byteSize: nonNegativeInt,
    state: z.enum(['ready', 'rejected']),
    rejectionCode: z.string().min(1).nullable(),
    read: z.boolean(),
    kind: z.enum(['text', 'image', 'font']).nullable(),
    use: z.enum(['logo', 'font.heading', 'font.body']).nullable(),
  })
  .refine(
    file =>
      (file.state === 'rejected') === (file.rejectionCode !== null) &&
      !(file.state === 'rejected' && file.read) &&
      (file.kind === null) === (file.rejectionCode === 'ATTACHMENT_TYPE_UNSUPPORTED') &&
      (file.use === null ||
        (file.state === 'ready' && (file.use === 'logo' ? file.kind === 'image' : file.kind === 'font'))),
  )

const useBodySchema = z.strictObject({ use: z.enum(['logo', 'font.heading', 'font.body']).nullable() })

/** Decodes the use of a brand file. */
export function decodeBrandFileUseBody(value: unknown): BrandFileUseBody {
  const parsed = useBodySchema.safeParse(value)
  if (!parsed.success) throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
  return parsed.data
}

const brandFileListSchema = z.strictObject({ setupId: wordId, files: z.array(brandFileSchema) })

const saveBodySchema = z.strictObject({
  requestId: wordId,
  name: z.string().nullable(),
  expectedVersion: nonNegativeInt,
  logoPlacement: logoPlacementSchema.nullable().exactOptional(),
})

const saveResultSchema = z.strictObject({ saved: designSystemRefSchema, list: designSystemListSchema })

/** Decodes the start of a reading of brand rules. The words stay as the user typed them (FR-135.d). */
export function decodeDesignSystemProposalStart(value: unknown): DesignSystemProposalStart {
  const parsed = proposalStartSchema.safeParse(value)
  if (!parsed.success) throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
  return parsed.data
}

/** Decodes a save. The Host checks the name rules, so this decoder does not. */
export function decodeDesignSystemSaveBody(value: unknown): DesignSystemSaveBody {
  const parsed = saveBodySchema.safeParse(value)
  if (!parsed.success) throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
  return parsed.data
}

export function decodeDesignSystemProposalView(value: unknown): DesignSystemProposalView {
  const parsed = proposalViewSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  return parsed.data
}

export function decodeDesignSystemSaveResult(value: unknown): DesignSystemSaveResult {
  const parsed = saveResultSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  return parsed.data
}

export function decodeBrandFileView(value: unknown): BrandFileView {
  const parsed = brandFileSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  return parsed.data
}

export function decodeBrandFileList(value: unknown): BrandFileList {
  const parsed = brandFileListSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  return parsed.data
}

const deckStartListSchema = z.strictObject({
  decks: z.array(
    z.strictObject({
      sessionId: wordId,
      title: z.string().min(1).max(300).nullable(),
      workspaceId: wordId,
      updatedAt: z.iso.datetime(),
      designSystem: designSystemRefSchema,
      theme: themeSchema,
      rules: z.array(z.string()),
      brandAssets: brandAssetsSchema,
      frame: frameListSchema,
      slideLayout: slideLayoutSchema.nullable(),
    }),
  ),
})

/** Decodes the decks that a setup can start from (FR-097.h). */
export function decodeDeckStartList(value: unknown): DeckStartList {
  const parsed = deckStartListSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  return parsed.data
}
