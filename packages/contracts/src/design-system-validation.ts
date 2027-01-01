import { z } from 'zod'
import type {
  BrandFileList,
  DeckStartList,
  BrandFileUseBody,
  BrandFileView,
  DesignSystemDeleteBody,
  DesignSystemList,
  DesignImportReport,
  DesignSystemProposalStart,
  DesignSystemProposalView,
  DesignSystemSaveBody,
  DesignSystemSaveResult,
} from './design-systems.ts'
import { RequestValidationError } from './request-validation.ts'
import { invalidResponse, nonEmptyText, nonNegativeInt, positiveInt, sha256Hex } from './validation-primitives.ts'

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

export const themeSchema = themeFields.transform(withAccentRoles)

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

/** The largest whole numbers for the surfaces and the grid of a profile. They follow the canvas and spacing range. */
export const surfaceLimits = { radius: 96, gap: 96, border: 8, gridColumns: 24 } as const

const surfaceSchema = z.strictObject({
  radius: z.int().min(0).max(surfaceLimits.radius).exactOptional(),
  gap: z.int().min(0).max(surfaceLimits.gap).exactOptional(),
  border: z.int().min(0).max(surfaceLimits.border).exactOptional(),
})

const layoutId = z.enum([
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
])

export const designLayoutIds = layoutId.options
export type DesignLayoutId = z.infer<typeof layoutId>

const shortText = z.string().trim().min(1).max(200)
export const questionLimit = 500

const designIntent = z.strictObject({
  purpose: shortText.exactOptional(),
  audience: shortText.exactOptional(),
  direction: shortText.exactOptional(),
})

const insightsSchema = designIntent.extend({
  questions: z.array(z.string().trim().min(1).max(questionLimit)).exactOptional(),
  inferred: z.array(themeFields.keyof()).exactOptional(),
  excludedLayouts: z.array(layoutId).exactOptional(),
  requiredLayouts: z.array(layoutId).exactOptional(),
})

export type DesignInsights = z.infer<typeof insightsSchema>

/** A part of a value that its schema refuses. The path of an item of a list has no index. */
export interface RemovedPart {
  readonly path: string
  readonly value: unknown
}

/** A value without the parts that its schema refuses, or null when the value has no correct form. */
export interface PartialValue<T> {
  readonly data: T | null
  readonly removed: readonly RemovedPart[]
}

const partAt = (value: unknown, path: readonly PropertyKey[]): unknown =>
  path.reduce<unknown>(
    (item, key) => (typeof item === 'object' && item !== null ? Reflect.get(item, key) : undefined),
    value,
  )

function withoutPart(value: unknown, [key, ...rest]: readonly PropertyKey[]): unknown {
  if (typeof value !== 'object' || value === null) return value
  const entries = Object.entries(value).flatMap(([name, item]) =>
    name !== String(key) ? [[name, item]] : rest.length > 0 ? [[name, withoutPart(item, rest)]] : [],
  )
  return Array.isArray(value) ? entries.map(([, item]) => item) : Object.fromEntries(entries)
}

const REMOVE_LIMIT = 50

/** Reads a value whose parts are optional. A part with a wrong form is removed, so it does not refuse the value. */
function readParts<T>(schema: z.ZodType<T>, value: unknown, field: string): PartialValue<T> {
  const removed: RemovedPart[] = []
  let rest = value
  let last = ''
  for (let round = 0; round < REMOVE_LIMIT; round += 1) {
    const parsed = schema.safeParse(rest)
    if (parsed.success) return { data: parsed.data, removed }
    const [issue] = parsed.error.issues
    let path = issue?.code === 'unrecognized_keys' ? [...issue.path, ...issue.keys.slice(0, 1)] : (issue?.path ?? [])
    let part = partAt(rest, path)
    // An item of a list without a necessary part, as a layout without its ID, goes away as a complete item.
    if (path.join('.') === last && typeof path.at(-1) === 'string') {
      path = path.slice(0, -1)
      part = removed.pop()?.value
    }
    if (path.length === 0) break
    last = path.join('.')
    rest = withoutPart(rest, path)
    removed.push({ path: [field, ...path.filter(key => typeof key === 'string')].join('.'), value: part })
  }
  return { data: null, removed }
}

/** The insights of a reading. A part with a wrong form is removed. */
export const readDesignInsights = (value: unknown): PartialValue<DesignInsights> =>
  readParts(insightsSchema, value, 'insights')

const brandFileName = z.string().min(1).max(255)
const brandFileUse = z.enum(['reference', 'logo', 'font.heading', 'font.body'])
const useSource = z.enum(['words', 'file'])

// The location has the path of a file in a ZIP file, with at most 512 characters.
const brandSourceSchema = z.strictObject({ file: z.string().min(1).max(255), location: z.string().min(1).max(600) })

const coverageFields = {
  sample: positiveInt,
  file: brandFileName,
  unit: z.enum(['layout', 'slide', 'page']),
  index: positiveInt,
  read: z.array(positiveInt),
}

/**
 * The layouts, slides and pages of the sample files, and the layout of the draft for each one (FR-169). Only a layout
 * can have more than one slide or none, and more than one row with different targets. One slide or page is in one row of
 * its sample.
 */
const layoutCoverageSchema = z
  .array(
    z.discriminatedUnion('status', [
      z.strictObject({ ...coverageFields, status: z.enum(['mapped', 'approximated']), target: layoutId }),
      z.strictObject({ ...coverageFields, status: z.literal('unmapped'), target: z.null() }),
    ]),
  )
  .refine(rows =>
    rows.every(
      ({ unit, index, read, status }) =>
        read.every((value, at) => at === 0 || value > (read[at - 1] ?? 0)) &&
        (unit === 'layout' ? read.length > 0 || status === 'unmapped' : read.length === 1 && read[0] === index),
    ),
  )
  .refine(rows => {
    const units = rows.map(row => [row.sample, row.unit, row.index, row.target].join())
    const reads = rows.flatMap(row => row.read.map(value => [row.sample, value].join()))
    return new Set(units).size === units.length && new Set(reads).size === reads.length
  })

export type LayoutCoverage = z.infer<typeof layoutCoverageSchema>

const reviewSchema = insightsSchema.extend({
  layoutCoverage: layoutCoverageSchema.exactOptional(),
  layoutSources: z.array(z.strictObject({ field: nonEmptyText, from: brandSourceSchema })).exactOptional(),
  fileUses: z.array(z.strictObject({ file: brandFileName, use: brandFileUse, source: useSource })).exactOptional(),
  needsConfirmation: z.boolean().exactOptional(),
  blocking: z.array(z.string()),
  warnings: z.array(z.string()),
  inheritedRules: z.array(nonNegativeInt),
  references: z.array(z.string()).exactOptional(),
  edited: z.array(z.string()).exactOptional(),
  methods: z.partialRecord(themeFields.keyof(), nonEmptyText.max(100)).exactOptional(),
})

export type DesignReview = z.infer<typeof reviewSchema>

const provenanceSchema = z.strictObject({
  kind: z.enum(['user', 'guideline', 'declared', 'observed', 'screenshot', 'logo', 'base']),
  file: nonEmptyText.max(255).nullable(),
  locator: nonEmptyText.max(100).nullable(),
  method: nonEmptyText.max(100),
  scope: nonEmptyText.max(100),
  hash: sha256Hex.nullable(),
})

const characteristicSchema = z
  .strictObject({
    key: z
      .string()
      .regex(
        /^(type|color|geometry|layout|table|chart|card|callout|image|icon|logo|chrome|voice)(\.[a-z0-9-]{1,40}){1,4}$/,
      ),
    status: z.enum(['known', 'unknown', 'unsupported', 'unmapped']),
    value: z.union([nonEmptyText.max(200), z.number().finite(), z.boolean()]).nullable(),
    provenance: provenanceSchema.nullable(),
  })
  .refine(item => (item.status === 'known' ? item.value !== null && item.provenance !== null : item.value === null))

const designCharacteristicsSchema = z.strictObject({
  version: z.literal(1),
  items: z
    .array(characteristicSchema)
    .max(500)
    .refine(items => new Set(items.map(item => item.key)).size === items.length),
})

export const designProfileSchema = z.strictObject({
  characteristics: designCharacteristicsSchema.exactOptional(),
  components: z
    .partialRecord(z.enum(['card', 'table', 'chart', 'badge', 'callout', 'quote']), surfaceSchema)
    .exactOptional(),
  layouts: z
    .array(
      surfaceSchema.extend({
        id: layoutId,
        source: z.enum(['agent', 'sample', 'deck', 'user']),
      }),
    )
    .refine(items => new Set(items.map(item => item.id)).size === items.length),
  tokens: surfaceSchema.extend({
    gridColumns: z.int().positive().max(surfaceLimits.gridColumns).exactOptional(),
    shadow: z.enum(['none', 'soft', 'strong']).exactOptional(),
  }),
  visual: z.partialRecord(
    z.enum(['image', 'icon', 'illustration', 'chart', 'table', 'motion', 'staticFallback']),
    z.string().trim().min(1),
  ),
  ruleKinds: z.array(z.enum(['required', 'preferred', 'forbidden'])),
})

/** The largest sizes that a user can give in the editor of a draft: text, spacing unit and line height of a slide. */
export const editedSizeLimits = {
  'type.display': 200,
  'type.heading': 200,
  'type.body': 200,
  'type.caption': 200,
  'space.unit': 96,
  'type.lineHeight': 3,
} as const

const editedThemeSchema = themeFields
  .omit({ 'font.body': true, 'font.heading': true })
  .extend({
    'type.display': size.max(editedSizeLimits['type.display']),
    'type.heading': size.max(editedSizeLimits['type.heading']),
    'type.body': size.max(editedSizeLimits['type.body']),
    'type.caption': size.max(editedSizeLimits['type.caption']),
    'space.unit': size.max(editedSizeLimits['space.unit']),
    'type.lineHeight': size.max(editedSizeLimits['type.lineHeight']),
  })
  .partial()

const patchSchema = z.strictObject({
  keepBase: z.literal(true).exactOptional(),
  direction: shortText.exactOptional(),
  theme: editedThemeSchema.exactOptional(),
  tokens: designProfileSchema.shape.tokens.exactOptional(),
  visual: designProfileSchema.shape.visual.exactOptional(),
  components: designProfileSchema.shape.components,
  layout: layoutId.exactOptional(),
  rule: z.strictObject({ text: shortText, kind: z.enum(['forbidden', 'preferred', 'required']) }).exactOptional(),
  // A change of one rule of the draft, which its text identifies.
  changeRule: z
    .strictObject({
      text: z.string().min(1).max(16000),
      kind: z.enum(['forbidden', 'preferred', 'required', 'removed']),
    })
    .exactOptional(),
})

export type DesignReviewPatch = z.infer<typeof patchSchema>

export function decodeDesignReviewPatch(value: unknown): DesignReviewPatch {
  const result = patchSchema.safeParse(value)
  if (!result.success) throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
  return result.data
}

const designGuidanceSchema = designProfileSchema
  .omit({ characteristics: true })
  .partial()
  .extend({
    layouts: z
      .array(surfaceSchema.extend({ id: layoutId }))
      .refine(rows => new Set(rows.map(r => r.id)).size === rows.length)
      .exactOptional(),
  })

export type DesignGuidance = z.infer<typeof designGuidanceSchema>

/** The profile of a reading. A part with a wrong form is removed. */
export const readDesignGuidance = (value: unknown): PartialValue<DesignGuidance> =>
  readParts(designGuidanceSchema, value, 'profile')

// The values that one slide kind of a resolved design shows. A response gives it, and no write request takes it.
const slidePreviewSchema = z.strictObject({
  theme: themeSchema,
  brandAssets: brandAssetsSchema,
  frame: frameListSchema,
  slideLayout: slideLayoutSchema.nullable(),
})

const draftPreviewSchema = z.strictObject({ cover: slidePreviewSchema, content: slidePreviewSchema })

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
    slideLayout: slideLayoutSchema.exactOptional(),
    profile: designProfileSchema.exactOptional(),
    savedAt: z.iso.datetime().nullable(),
    preview: draftPreviewSchema.exactOptional(),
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
    intent: designIntent.exactOptional(),
    inspectVisuals: z.boolean().exactOptional(),
    previousRequestId: wordId.exactOptional(),
    logoPlacement: logoPlacementSchema.exactOptional(),
  })
  .refine(start => start.deck === undefined || !start.change)
  .refine(start => start.logoPlacement === undefined || start.previousRequestId !== undefined)

const proposalFields = z.strictObject({
  review: reviewSchema.exactOptional(),
  from: namedRefSchema,
  target: namedRefSchema.nullable(),
  theme: themeSchema,
  sources: z.record(themeFields.keyof(), z.enum(['kept', 'words', 'file', 'inferred'])),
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
  conflicts: z.array(
    z.strictObject({
      subject: z.string().min(1),
      values: z.array(z.string().min(1)).min(2),
      scope: nonEmptyText.max(100).exactOptional(),
    }),
  ),
  brandAssets: brandAssetsSchema,
  deck: wordId.nullable(),
  logoPlacementFrom: z.enum(['kept', 'words', 'file']).nullable(),
  logoPlacementFile: brandSourceSchema.nullable(),
  frame: frameListSchema,
  frameFrom: z.enum(['kept', 'file']).nullable(),
  frameFile: brandSourceSchema.nullable(),
  profile: designProfileSchema.exactOptional(),
  slideLayout: slideLayoutSchema.nullable(),
  slideLayoutFrom: z.enum(['kept', 'file']).nullable(),
  slideLayoutFile: brandSourceSchema.nullable(),
  preview: draftPreviewSchema.exactOptional(),
  readFiles: z.array(z.strictObject({ file: nonEmptyText, kind: z.enum(['guideline', 'document']) })).exactOptional(),
  linesAbove: z.array(z.string().min(1).nullable()).exactOptional(),
})

const proposalSchema = proposalFields.refine(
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
    name: brandFileName,
    byteSize: nonNegativeInt,
    state: z.enum(['ready', 'rejected']),
    rejectionCode: z.string().min(1).nullable(),
    read: z.boolean(),
    kind: z.enum(['text', 'image', 'font']).nullable(),
    use: brandFileUse.nullable(),
    useSource: useSource.nullable().exactOptional(),
  })
  .refine(
    file =>
      (file.state === 'rejected') === (file.rejectionCode !== null) &&
      !(file.state === 'rejected' && file.read) &&
      (file.kind === null) === (file.rejectionCode === 'ATTACHMENT_TYPE_UNSUPPORTED') &&
      (file.use === null ||
        (file.state === 'ready' &&
          (file.use === 'logo' || file.use === 'reference' ? file.kind === 'image' : file.kind === 'font'))),
  )

const useBodySchema = z.strictObject({ use: brandFileUse.nullable() })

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
      profile: designProfileSchema.exactOptional(),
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

const reportSchema = proposalFields.omit({
  theme: true,
  rules: true,
  brandAssets: true,
  frame: true,
  slideLayout: true,
  profile: true,
  preview: true,
})

export function decodeDesignReport(value: unknown): DesignImportReport | null {
  const result = reportSchema.nullable().safeParse(value)
  if (!result.success) return invalidResponse()
  return result.data
}
