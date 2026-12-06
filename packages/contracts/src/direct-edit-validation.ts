import { z } from 'zod'
import {
  BOX_MIN_HEIGHT,
  BOX_MIN_WIDTH,
  BOX_STAGE_HEIGHT,
  BOX_STAGE_WIDTH,
  STYLE_FONT_FAMILIES,
} from '@deckagent/presentation-document'
import type {
  DeckEditOperation,
  FormatEditCapabilities,
  NodeStyleOverrides,
  SlideEditOperation,
  SlideNode,
  SlidePreviewPayload,
  StyleFontStyle,
  StyleFontWeight,
  StyleTextAlign,
} from '@deckagent/presentation-document'
import type { DeckEditRequest, DeckEditResult, SlideEditRequest, SlideEditResult } from './deck.ts'
import { decodeDeckSnapshot, decodeSlideContent } from './deck-validation.ts'
import { RequestValidationError } from './request-validation.ts'
import { entityId, invalidResponse, nonEmptyText, nonNegativeInt, positiveInt } from './validation-primitives.ts'

const nodeBoxOverrideSchema = z
  .strictObject({
    x: z.number().int().min(0),
    y: z.number().int().min(0),
    width: z.number().int().min(BOX_MIN_WIDTH).max(BOX_STAGE_WIDTH),
    height: z.number().int().min(BOX_MIN_HEIGHT).max(BOX_STAGE_HEIGHT),
  })
  .refine(box => box.x + box.width <= BOX_STAGE_WIDTH && box.y + box.height <= BOX_STAGE_HEIGHT)

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/)

const styleOverridesSchema = z.strictObject({
  color: hexColor.optional(),
  backgroundColor: z.union([hexColor, z.literal('transparent')]).optional(),
  fontFamily: z.enum(STYLE_FONT_FAMILIES).optional(),
  fontSizePx: z.number().int().min(12).max(144).optional(),
  fontWeight: z.enum(['normal', 'medium', 'semibold', 'bold']).optional(),
  fontStyle: z.enum(['normal', 'italic']).optional(),
  textAlign: z.enum(['left', 'center', 'right']).optional(),
})

const nodeBaseFields = {
  id: entityId.refine(value => value !== '__title'),
  styleOverrides: styleOverridesSchema.optional(),
  boxOverride: nodeBoxOverrideSchema.optional(),
}

const slideNodeSchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...nodeBaseFields, kind: z.literal('subtitle'), text: nonEmptyText.max(8000) }),
  z.strictObject({ ...nodeBaseFields, kind: z.literal('lead'), text: nonEmptyText.max(8000) }),
  z.strictObject({ ...nodeBaseFields, kind: z.literal('text'), text: nonEmptyText.max(8000) }),
  z.strictObject({ ...nodeBaseFields, kind: z.literal('source-note'), text: nonEmptyText.max(8000) }),
  z.strictObject({
    ...nodeBaseFields,
    kind: z.literal('bullets'),
    items: z.array(nonEmptyText.max(8000)).min(1).max(100),
  }),
  z.strictObject({
    ...nodeBaseFields,
    kind: z.literal('columns'),
    columns: z
      .array(z.strictObject({ bullets: z.array(nonEmptyText.max(8000)).min(1).max(100) }))
      .min(1)
      .max(6),
  }),
  z.strictObject({
    ...nodeBaseFields,
    kind: z.literal('metrics'),
    items: z
      .array(z.strictObject({ value: nonEmptyText.max(8000), label: nonEmptyText.max(8000) }))
      .min(1)
      .max(20),
  }),
  z.strictObject({
    ...nodeBaseFields,
    kind: z.literal('image'),
    assetId: entityId,
    caption: nonEmptyText.max(8000).optional(),
  }),
])

const slideEditOperationSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('update-title'), title: nonEmptyText.max(1000) }),
  z.strictObject({ kind: z.literal('update-node-text'), nodeId: entityId, text: nonEmptyText.max(8000) }),
  z.strictObject({
    kind: z.literal('update-bullets'),
    nodeId: entityId,
    items: z.array(nonEmptyText.max(8000)).min(1).max(100),
  }),
  z.strictObject({
    kind: z.literal('update-columns'),
    nodeId: entityId,
    columns: z
      .array(z.strictObject({ bullets: z.array(nonEmptyText.max(8000)).min(1).max(100) }))
      .min(1)
      .max(6),
  }),
  z.strictObject({
    kind: z.literal('update-metrics'),
    nodeId: entityId,
    items: z
      .array(z.strictObject({ value: nonEmptyText.max(8000), label: nonEmptyText.max(8000) }))
      .min(1)
      .max(20),
  }),
  z.strictObject({
    kind: z.literal('update-image-caption'),
    nodeId: entityId,
    caption: nonEmptyText.max(8000).optional(),
  }),
  z.strictObject({ kind: z.literal('replace-image'), nodeId: entityId, assetId: entityId }),
  z.strictObject({ kind: z.literal('insert-node'), node: slideNodeSchema, index: nonNegativeInt.optional() }),
  z.strictObject({ kind: z.literal('remove-node'), nodeId: entityId }),
  z.strictObject({ kind: z.literal('reorder-nodes'), nodeIds: z.array(entityId).min(1).max(100) }),
  z.strictObject({ kind: z.literal('change-layout'), layoutIntent: entityId }),
  z.strictObject({ kind: z.literal('update-notes'), notes: nonEmptyText.max(16000).optional() }),
  z.strictObject({
    kind: z.literal('update-node-style'),
    nodeId: entityId,
    styleOverrides: styleOverridesSchema.optional(),
  }),
  z.strictObject({
    kind: z.literal('update-node-box'),
    nodeId: entityId,
    boxOverride: nodeBoxOverrideSchema.optional(),
  }),
])

const deckEditOperationSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('insert-slide'),
    slideId: entityId,
    title: nonEmptyText.max(300),
    layoutIntent: entityId,
    index: nonNegativeInt.optional(),
  }),
  z.strictObject({ kind: z.literal('delete-slide'), slideId: entityId }),
  z.strictObject({
    kind: z.literal('reorder-slides'),
    slideIds: z
      .array(entityId)
      .min(1)
      .max(100)
      .refine(ids => new Set(ids).size === ids.length),
  }),
])

export const formatEditCapabilitiesSchema = z.strictObject({
  text: z.boolean(),
  notes: z.boolean(),
  layoutSwitch: z.boolean(),
  nodeStyleOverrides: z.boolean(),
  freeformGeometry: z.boolean(),
})

export const slidePreviewPayloadSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('html'), html: z.string().max(4 * 1024 * 1024) }),
  z.strictObject({
    kind: z.literal('image'),
    mediaType: z.enum(['image/svg+xml', 'image/png']),
    dataUrl: z.string().max(4 * 1024 * 1024),
  }),
])

export const slideEditRequestSchema = z.strictObject({
  editId: entityId,
  expectedVersion: positiveInt,
  expectedRevision: nonNegativeInt,
  operations: z.array(slideEditOperationSchema).min(1).max(50),
})

export const deckEditRequestSchema = z.strictObject({
  editId: entityId,
  expectedVersion: positiveInt,
  operations: z.array(deckEditOperationSchema).min(1).max(50),
})

function buildStyleOverrides(raw: z.infer<typeof styleOverridesSchema> | undefined): NodeStyleOverrides | undefined {
  if (!raw) return undefined
  const result: {
    color?: string
    backgroundColor?: string
    fontFamily?: string
    fontSizePx?: number
    fontWeight?: StyleFontWeight
    fontStyle?: StyleFontStyle
    textAlign?: StyleTextAlign
  } = {}
  if (raw.color !== undefined) result.color = raw.color
  if (raw.backgroundColor !== undefined) result.backgroundColor = raw.backgroundColor
  if (raw.fontFamily !== undefined) result.fontFamily = raw.fontFamily
  if (raw.fontSizePx !== undefined) result.fontSizePx = raw.fontSizePx
  if (raw.fontWeight !== undefined) result.fontWeight = raw.fontWeight
  if (raw.fontStyle !== undefined) result.fontStyle = raw.fontStyle
  if (raw.textAlign !== undefined) result.textAlign = raw.textAlign
  return Object.keys(result).length > 0 ? result : undefined
}

function buildSlideNode(data: z.infer<typeof slideNodeSchema>): SlideNode {
  const styleOverrides = buildStyleOverrides(data.styleOverrides)
  const meta = {
    id: data.id,
    ...(styleOverrides !== undefined ? { styleOverrides } : {}),
    ...(data.boxOverride !== undefined ? { boxOverride: data.boxOverride } : {}),
  }

  if (data.kind === 'bullets') return { ...meta, kind: 'bullets', items: data.items }
  if (data.kind === 'columns') return { ...meta, kind: 'columns', columns: data.columns }
  if (data.kind === 'metrics') return { ...meta, kind: 'metrics', items: data.items }
  if (data.kind === 'image') {
    return {
      ...meta,
      kind: 'image',
      assetId: data.assetId,
      ...(data.caption !== undefined ? { caption: data.caption } : {}),
    }
  }
  return { ...meta, kind: data.kind, text: data.text }
}

function buildSlideEditOperation(op: z.infer<typeof slideEditOperationSchema>): SlideEditOperation {
  if (op.kind === 'update-image-caption') {
    return {
      kind: 'update-image-caption',
      nodeId: op.nodeId,
      ...(op.caption !== undefined ? { caption: op.caption } : {}),
    }
  }

  if (op.kind === 'insert-node') {
    return {
      kind: 'insert-node',
      node: buildSlideNode(op.node),
      ...(op.index !== undefined ? { index: op.index } : {}),
    }
  }

  if (op.kind === 'update-notes') {
    return {
      kind: 'update-notes',
      ...(op.notes !== undefined ? { notes: op.notes } : {}),
    }
  }

  if (op.kind === 'update-node-style') {
    const styleOverrides = buildStyleOverrides(op.styleOverrides)
    return {
      kind: 'update-node-style',
      nodeId: op.nodeId,
      ...(styleOverrides !== undefined ? { styleOverrides } : {}),
    }
  }

  if (op.kind === 'update-node-box') {
    return {
      kind: 'update-node-box',
      nodeId: op.nodeId,
      ...(op.boxOverride !== undefined ? { boxOverride: op.boxOverride } : {}),
    }
  }

  return op
}

function buildDeckEditOperation(op: z.infer<typeof deckEditOperationSchema>): DeckEditOperation {
  if (op.kind === 'insert-slide') {
    return {
      kind: 'insert-slide',
      slideId: op.slideId,
      title: op.title,
      layoutIntent: op.layoutIntent,
      ...(op.index !== undefined ? { index: op.index } : {}),
    }
  }

  return op
}

export function decodeFormatEditCapabilities(value: unknown): FormatEditCapabilities {
  const parsed = formatEditCapabilitiesSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  return parsed.data
}

export function decodeSlidePreviewPayload(value: unknown): SlidePreviewPayload {
  const parsed = slidePreviewPayloadSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  return parsed.data
}

export function decodeSlideEditRequest(value: unknown): SlideEditRequest {
  const parsed = slideEditRequestSchema.safeParse(value)
  if (!parsed.success) throw new RequestValidationError('INVALID_REQUEST', 'Slide edit payload is invalid')
  return {
    editId: parsed.data.editId,
    expectedVersion: parsed.data.expectedVersion,
    expectedRevision: parsed.data.expectedRevision,
    operations: parsed.data.operations.map(buildSlideEditOperation),
  }
}

export function decodeDeckEditRequest(value: unknown): DeckEditRequest {
  const parsed = deckEditRequestSchema.safeParse(value)
  if (!parsed.success) throw new RequestValidationError('INVALID_REQUEST', 'Deck edit payload is invalid')
  return {
    editId: parsed.data.editId,
    expectedVersion: parsed.data.expectedVersion,
    operations: parsed.data.operations.map(buildDeckEditOperation),
  }
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function decodeSlideEditResult(value: unknown, sessionId?: string, slideId?: string): SlideEditResult {
  if (!isObjectRecord(value) || !positiveInt.safeParse(value.version).success || !isObjectRecord(value.slide)) {
    return invalidResponse()
  }

  const rawSlide = value.slide
  const resolvedSessionId = sessionId ?? (typeof rawSlide.sessionId === 'string' ? rawSlide.sessionId : '')
  const resolvedSlideId = slideId ?? (typeof rawSlide.slideId === 'string' ? rawSlide.slideId : '')
  const resolvedRevision = typeof rawSlide.revision === 'number' ? rawSlide.revision : -1
  if (!resolvedSessionId || !resolvedSlideId || !positiveInt.safeParse(resolvedRevision).success) {
    return invalidResponse()
  }

  return {
    version: Number(value.version),
    slide: decodeSlideContent(rawSlide, resolvedSessionId, resolvedSlideId, resolvedRevision),
  }
}

export function decodeDeckEditResult(value: unknown, sessionId?: string): DeckEditResult {
  if (!isObjectRecord(value) || !isObjectRecord(value.deck)) return invalidResponse()

  const resolvedSessionId = sessionId ?? (typeof value.deck.sessionId === 'string' ? value.deck.sessionId : '')
  if (!resolvedSessionId) return invalidResponse()

  return { deck: decodeDeckSnapshot(value.deck, resolvedSessionId) }
}
