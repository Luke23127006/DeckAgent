import { z } from 'zod'
import {
  providerProtocols,
  providerTestKinds,
  type ProviderCatalogRequest,
  type ProviderCatalogResponse,
  type ProviderTestRequest,
  type ProviderTestResponse,
  type ModelCapabilities,
  type ModelDescriptor,
} from './management.ts'
import { reasoningEfforts } from './requests.ts'
import { RequestValidationError } from './request-validation.ts'
import { invalidResponse, nonNegativeInt, positiveInt } from './validation-primitives.ts'

const saveProviderBodySchema = z.looseObject({
  expectedVersion: nonNegativeInt,
})

const removeProviderBodySchema = z.strictObject({
  expectedVersion: nonNegativeInt,
})

const providerIdSchema = z.string().regex(/^[\w.-]{1,100}$/)
const modelIdSchema = z.string().regex(/^[\x21-\x7e]{1,200}$/)

const keyEdges = /^[\s\u200B-\u200D\uFEFF]+|[\s\u200B-\u200D\uFEFF]+$/g

const keySchema = z
  .string()
  .transform(value => value.replace(keyEdges, ''))
  .pipe(
    z
      .string()
      .max(4096)
      .refine(value => value === '' || /^[\x21-\x7e]+$/.test(value)),
  )

function isProviderBaseUrl(value: string): boolean {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  return (
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash &&
    value.length <= 2048 &&
    (url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)))
  )
}

const baseUrlSchema = z.string().min(1).max(2048).refine(isProviderBaseUrl)

const savedTestBodySchema = z.strictObject({
  providerId: providerIdSchema,
  model: modelIdSchema.optional(),
})

const inlineTestBodySchema = z.strictObject({
  protocol: z.enum(providerProtocols),
  baseUrl: baseUrlSchema,
  key: keySchema.optional(),
  model: modelIdSchema.optional(),
})

const providerTestBodySchema = z.union([savedTestBodySchema, inlineTestBodySchema])

const providerTestResponseSchema = z.object({
  ok: z.boolean(),
  kind: z.enum(providerTestKinds),
  latencyMs: z.number().refine(value => Number.isFinite(value) && value >= 0),
  httpStatus: z.number().int().min(100).max(599).optional(),
  resolvedModel: modelIdSchema.optional(),
  detail: z.string().max(4096).optional(),
})

const savedCatalogBodySchema = z.strictObject({
  providerId: providerIdSchema,
})

const inlineCatalogBodySchema = z.strictObject({
  protocol: z.enum(providerProtocols),
  baseUrl: baseUrlSchema,
  key: keySchema.optional(),
})

const providerCatalogBodySchema = z.union([savedCatalogBodySchema, inlineCatalogBodySchema])

const modelCapabilitiesSchema = z.object({
  contextWindow: positiveInt.optional(),
  maxOutputTokens: positiveInt.optional(),
  supportsVision: z.boolean().optional(),
  supportsReasoning: z.boolean().optional(),
  reasoningOptions: z.array(z.enum(reasoningEfforts)).max(reasoningEfforts.length).optional(),
  costTier: z.enum(['free', 'low', 'medium', 'high']).optional(),
})

const modelDescriptorSchema = z.object({
  id: modelIdSchema,
  label: z.string().max(200).optional(),
  capabilities: modelCapabilitiesSchema.optional(),
})

export const maxProviderCatalogModels = 5_000

const providerCatalogResponseSchema = z.object({
  models: z.array(modelDescriptorSchema).max(maxProviderCatalogModels),
})

function invalidBody(): never {
  throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
}

function buildModelCapabilities(data: z.infer<typeof modelCapabilitiesSchema>): ModelCapabilities {
  return {
    ...(data.contextWindow !== undefined ? { contextWindow: data.contextWindow } : {}),
    ...(data.maxOutputTokens !== undefined ? { maxOutputTokens: data.maxOutputTokens } : {}),
    ...(data.supportsVision !== undefined ? { supportsVision: data.supportsVision } : {}),
    ...(data.supportsReasoning !== undefined ? { supportsReasoning: data.supportsReasoning } : {}),
    ...(data.reasoningOptions !== undefined ? { reasoningOptions: data.reasoningOptions } : {}),
    ...(data.costTier !== undefined ? { costTier: data.costTier } : {}),
  }
}

function buildModelDescriptor(data: z.infer<typeof modelDescriptorSchema>): ModelDescriptor {
  return {
    id: data.id,
    ...(data.label !== undefined ? { label: data.label } : {}),
    ...(data.capabilities !== undefined ? { capabilities: buildModelCapabilities(data.capabilities) } : {}),
  }
}

export function decodeProviderSaveBody(value: unknown): {
  readonly provider: Readonly<Record<string, unknown>>
  readonly expectedVersion: number
} {
  const parsed = saveProviderBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  const { expectedVersion, ...provider } = parsed.data
  return { provider, expectedVersion }
}

export function decodeProviderRemoveBody(value: unknown): { readonly expectedVersion: number } {
  const parsed = removeProviderBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return parsed.data
}

export function decodeProviderTestBody(value: unknown): ProviderTestRequest {
  const parsed = providerTestBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  const data = parsed.data
  if ('providerId' in data) {
    return {
      providerId: data.providerId,
      ...(data.model !== undefined ? { model: data.model } : {}),
    }
  }
  return {
    protocol: data.protocol,
    baseUrl: data.baseUrl,
    ...(data.key !== undefined ? { key: data.key } : {}),
    ...(data.model !== undefined ? { model: data.model } : {}),
  }
}

export function decodeProviderTestResponse(value: unknown): ProviderTestResponse {
  const parsed = providerTestResponseSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  const data = parsed.data
  return {
    ok: data.ok,
    kind: data.kind,
    latencyMs: data.latencyMs,
    ...(data.httpStatus !== undefined ? { httpStatus: data.httpStatus } : {}),
    ...(data.resolvedModel !== undefined ? { resolvedModel: data.resolvedModel } : {}),
    ...(data.detail !== undefined ? { detail: data.detail } : {}),
  }
}

export function decodeProviderCatalogBody(value: unknown): ProviderCatalogRequest {
  const parsed = providerCatalogBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  const data = parsed.data
  if ('providerId' in data) return { providerId: data.providerId }
  return {
    protocol: data.protocol,
    baseUrl: data.baseUrl,
    ...(data.key !== undefined ? { key: data.key } : {}),
  }
}

export function decodeProviderCatalogResponse(value: unknown): ProviderCatalogResponse {
  const parsed = providerCatalogResponseSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  return { models: parsed.data.models.map(buildModelDescriptor) }
}
