import { z } from 'zod'
import {
  backgroundIds,
  providerProtocols,
  type ModelCapabilities,
  type ModelDescriptor,
  type ProviderSettings,
  type WebSettings,
} from './management.ts'
import { reasoningEfforts } from './requests.ts'
import { nonNegativeInt, positiveInt } from './validation-primitives.ts'

const capabilitiesSchema = z.object({
  contextWindow: positiveInt.optional(),
  maxOutputTokens: positiveInt.optional(),
  supportsVision: z.boolean().optional(),
  supportsReasoning: z.boolean().optional(),
  reasoningOptions: z.array(z.enum(reasoningEfforts)).max(reasoningEfforts.length).optional(),
  costTier: z.enum(['free', 'low', 'medium', 'high']).optional(),
})

const descriptorSchema = z.object({
  id: z.string(),
  label: z.string().optional(),
  capabilities: capabilitiesSchema.optional(),
})

const providerSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  protocol: z.enum(providerProtocols),
  baseUrl: z.string(),
  models: z.array(z.string()),
  modelDescriptors: z.array(descriptorSchema).optional(),
  hasKey: z.boolean(),
  keyAvailable: z.boolean(),
  builtIn: z.boolean(),
})

const settingsSchema = z.object({
  providers: z.array(providerSchema),
  providersVersion: nonNegativeInt,
  preferencesVersion: nonNegativeInt,
  persistentKeys: z.boolean(),
  builtIns: z.array(
    z.object({
      id: z.string(),
      displayName: z.string(),
      protocol: z.enum(providerProtocols),
      baseUrl: z.string(),
      needs: z.array(z.enum(['key', 'baseUrl'])),
    }),
  ),
  runtime: z.object({ available: z.boolean(), reason: z.string().optional() }),
  research: z
    .object({
      provider: z.literal('tavily'),
      configured: z.boolean(),
      environmentKey: z.boolean(),
      freeOnly: z.literal(true),
    })
    .optional(),
})

const preferencesSchema = z.object({
  theme: z.enum(['light', 'dark', 'system']),
  background: z.enum(backgroundIds),
  version: nonNegativeInt,
})

function decode<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value)
  if (!result.success) throw new Error('INVALID_RESPONSE')
  return result.data
}

function buildCapabilities(data: z.infer<typeof capabilitiesSchema>): ModelCapabilities {
  return {
    ...(data.contextWindow === undefined ? {} : { contextWindow: data.contextWindow }),
    ...(data.maxOutputTokens === undefined ? {} : { maxOutputTokens: data.maxOutputTokens }),
    ...(data.supportsVision === undefined ? {} : { supportsVision: data.supportsVision }),
    ...(data.supportsReasoning === undefined ? {} : { supportsReasoning: data.supportsReasoning }),
    ...(data.reasoningOptions === undefined ? {} : { reasoningOptions: data.reasoningOptions }),
    ...(data.costTier === undefined ? {} : { costTier: data.costTier }),
  }
}

function buildDescriptor(data: z.infer<typeof descriptorSchema>): ModelDescriptor {
  return {
    id: data.id,
    ...(data.label === undefined ? {} : { label: data.label }),
    ...(data.capabilities === undefined ? {} : { capabilities: buildCapabilities(data.capabilities) }),
  }
}

function buildProvider(data: z.infer<typeof providerSchema>): ProviderSettings {
  return {
    id: data.id,
    displayName: data.displayName,
    protocol: data.protocol,
    baseUrl: data.baseUrl,
    models: data.models,
    ...(data.modelDescriptors === undefined ? {} : { modelDescriptors: data.modelDescriptors.map(buildDescriptor) }),
    hasKey: data.hasKey,
    keyAvailable: data.keyAvailable,
    builtIn: data.builtIn,
  }
}

export function decodeSettings(value: unknown): WebSettings {
  const data = decode(settingsSchema, value)
  return {
    ...(data.research === undefined ? {} : { research: data.research }),
    providers: data.providers.map(buildProvider),
    providersVersion: data.providersVersion,
    preferencesVersion: data.preferencesVersion,
    persistentKeys: data.persistentKeys,
    builtIns: data.builtIns,
    runtime: {
      available: data.runtime.available,
      ...(data.runtime.reason === undefined ? {} : { reason: data.runtime.reason }),
    },
  }
}

export function decodePreferences(value: unknown) {
  return decode(preferencesSchema, value)
}

export function decodeCatalog(value: unknown) {
  return decode(z.array(z.string()), value)
}

export function decodeSettingsSaved(value: unknown) {
  return decode(z.object({ saved: z.literal(true) }), value)
}
