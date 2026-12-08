import { z } from 'zod'
import type {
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

const themeSchema = z.strictObject({
  'color.background': color,
  'color.surface': color,
  'color.text': color,
  'color.muted': color,
  'color.accent': color,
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

const designSystemViewSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9-]{1,100}$/),
    version: z.number().int().min(1),
    name: z.string().min(1).max(200),
    origin: z.enum(['built-in', 'custom']),
    theme: themeSchema,
    rules: z.array(z.string()),
    brandAssets: z.array(z.string()),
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

const proposalStartSchema = z.strictObject({
  setupId: wordId,
  selection: selectionSchema,
  words: z.string().refine(words => words.trim().length > 0 && [...words].length <= WORDS_LIMIT),
  from: designSystemRefSchema,
  change: z.boolean(),
})

const proposalSchema = z.strictObject({
  from: namedRefSchema,
  target: namedRefSchema.nullable(),
  theme: themeSchema,
  sources: z.record(themeSchema.keyof(), z.enum(['kept', 'words'])),
  rules: z.array(z.string().min(1)),
  notUsed: z.array(
    z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('font'),
        role: z.enum(['font.heading', 'font.body']),
        value: z.string().min(1),
      }),
      z.strictObject({ kind: z.literal('other'), text: z.string().min(1), reason: z.string().min(1) }),
    ]),
  ),
  conflicts: z.array(z.strictObject({ subject: z.string().min(1), values: z.array(z.string().min(1)).min(2) })),
})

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

const saveBodySchema = z.strictObject({
  requestId: wordId,
  name: z.string().nullable(),
  expectedVersion: nonNegativeInt,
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
