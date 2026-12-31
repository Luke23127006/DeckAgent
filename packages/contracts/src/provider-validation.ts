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
const apiVersionSchema = z.string().regex(/^[A-Za-z0-9._-]{1,40}$/)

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

function isIpv6Literal(value: string): boolean {
  if (!value.includes(':') || !/^[0-9a-fA-F:.]+$/.test(value)) return false
  try {
    const url = new URL(`http://[${value}]/`)
    return url.hostname.length > 2
  } catch {
    return false
  }
}

function isIpv4Literal(value: string): boolean {
  const parts = value.split('.')
  if (parts.length !== 4) return false
  return parts.every(part => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)
}

function isHostnameLiteral(value: string): boolean {
  if (value.length === 0 || value.length > 253) return false
  return /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/.test(
    value,
  )
}

/** Exact hostname or IPv4/IPv6 literal allowed for plain `http:` connections; wildcards and schemes are refused. */
export function isAllowedLocalHost(value: string): boolean {
  if (typeof value !== 'string' || value.length === 0 || value.length > 253) return false
  if (value !== value.trim() || /\s/.test(value) || value.includes('*')) return false
  if (/[/\\?#@]/.test(value)) return false
  if (value.startsWith('[')) {
    if (!value.endsWith(']')) return false
    return isIpv6Literal(value.slice(1, -1))
  }
  if (value.includes('[') || value.includes(']')) return false
  if (value.includes(':')) return isIpv6Literal(value)
  const lower = value.toLowerCase()
  if (isIpv4Literal(lower)) return true
  if (/^\d+(?:\.\d+){3}$/.test(lower) || /^\d+$/.test(lower)) return false
  return isHostnameLiteral(lower)
}

function normalizeHost(value: string): string {
  const bare = value.startsWith('[') && value.endsWith(']') ? value.slice(1, -1) : value
  return bare.toLowerCase()
}

function isLoopbackHostname(hostname: string): boolean {
  const host = normalizeHost(hostname)
  return host === '127.0.0.1' || host === '::1' || host === 'localhost'
}

export function isProviderBaseUrl(value: string, allowedLocalHosts: readonly string[] = []): boolean {
  if (value.length === 0 || value.length > 2048) return false
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  if (url.username || url.password || url.search || url.hash) return false
  if (url.protocol === 'https:') return true
  if (url.protocol !== 'http:') return false
  if (isLoopbackHostname(url.hostname)) return true
  const host = normalizeHost(url.hostname)
  return allowedLocalHosts.some(entry => isAllowedLocalHost(entry) && normalizeHost(entry) === host)
}

function baseUrlSchema(allowedLocalHosts: readonly string[] = []) {
  return z
    .string()
    .min(1)
    .max(2048)
    .refine(value => isProviderBaseUrl(value, allowedLocalHosts))
}

const savedTestBodySchema = z.strictObject({
  providerId: providerIdSchema,
  model: modelIdSchema.optional(),
})

function inlineTestBodySchema(allowedLocalHosts: readonly string[]) {
  return z.strictObject({
    protocol: z.enum(providerProtocols),
    baseUrl: baseUrlSchema(allowedLocalHosts),
    apiVersion: apiVersionSchema.optional(),
    key: keySchema.optional(),
    model: modelIdSchema.optional(),
  })
}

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

function inlineCatalogBodySchema(allowedLocalHosts: readonly string[]) {
  return z.strictObject({
    protocol: z.enum(providerProtocols),
    baseUrl: baseUrlSchema(allowedLocalHosts),
    apiVersion: apiVersionSchema.optional(),
    key: keySchema.optional(),
  })
}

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

export function decodeProviderSaveBody(
  value: unknown,
  allowedLocalHosts: readonly string[] = [],
): {
  readonly provider: Readonly<Record<string, unknown>>
  readonly expectedVersion: number
} {
  const parsed = saveProviderBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  const { expectedVersion, ...provider } = parsed.data
  if (
    provider.protocol !== undefined &&
    (typeof provider.protocol !== 'string' || !(providerProtocols as readonly string[]).includes(provider.protocol))
  )
    invalidBody()
  if (
    provider.apiVersion !== undefined &&
    (typeof provider.apiVersion !== 'string' || !apiVersionSchema.safeParse(provider.apiVersion).success)
  )
    invalidBody()
  if (
    provider.baseUrl !== undefined &&
    (typeof provider.baseUrl !== 'string' || !isProviderBaseUrl(provider.baseUrl, allowedLocalHosts))
  )
    invalidBody()
  return { provider, expectedVersion }
}

export function decodeProviderRemoveBody(value: unknown): { readonly expectedVersion: number } {
  const parsed = removeProviderBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return parsed.data
}

export function decodeProviderTestBody(value: unknown, allowedLocalHosts: readonly string[] = []): ProviderTestRequest {
  const providerTestBodySchema = z.union([savedTestBodySchema, inlineTestBodySchema(allowedLocalHosts)])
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
    ...(data.apiVersion !== undefined ? { apiVersion: data.apiVersion } : {}),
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

export function decodeProviderCatalogBody(
  value: unknown,
  allowedLocalHosts: readonly string[] = [],
): ProviderCatalogRequest {
  const providerCatalogBodySchema = z.union([savedCatalogBodySchema, inlineCatalogBodySchema(allowedLocalHosts)])
  const parsed = providerCatalogBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  const data = parsed.data
  if ('providerId' in data) return { providerId: data.providerId }
  return {
    protocol: data.protocol,
    baseUrl: data.baseUrl,
    ...(data.apiVersion !== undefined ? { apiVersion: data.apiVersion } : {}),
    ...(data.key !== undefined ? { key: data.key } : {}),
  }
}

export function decodeProviderCatalogResponse(value: unknown): ProviderCatalogResponse {
  const parsed = providerCatalogResponseSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  return { models: parsed.data.models.map(buildModelDescriptor) }
}
