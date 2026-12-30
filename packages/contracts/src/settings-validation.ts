import { z } from 'zod'
import {
  backgroundIds,
  providerProtocols,
  sendKeyModes,
  type ModelCapabilities,
  type ModelDescriptor,
  type ProviderSettings,
  type RuntimeDiagnosticDetail,
  type WebPreferences,
  type WebSettings,
} from './management.ts'
import { notificationPreferencesSchema, preferenceModelSelectionSchema } from './preferences-validation.ts'
import { reasoningEfforts, type ModelSelection } from './requests.ts'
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

const runtimeDetailSchema = z.strictObject({
  executablePath: z.string().min(1).max(4096).optional(),
  version: z.string().min(1).max(200).optional(),
  searchedLocations: z.array(z.string().min(1).max(4096)).optional(),
  fixHint: z.string().min(1).max(1000).optional(),
})

const runtimeSchema = z.object({
  available: z.boolean(),
  reason: z.string().optional(),
  detail: runtimeDetailSchema.optional(),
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
  runtime: runtimeSchema,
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
  sendKey: z.enum(sendKeyModes).optional(),
  notifications: notificationPreferencesSchema.optional(),
  defaultModel: z.union([z.null(), preferenceModelSelectionSchema]).optional(),
  onboardingDismissed: z.boolean().optional(),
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

function buildRuntimeDetail(data: z.infer<typeof runtimeDetailSchema>): RuntimeDiagnosticDetail {
  return {
    ...(data.executablePath === undefined ? {} : { executablePath: data.executablePath }),
    ...(data.version === undefined ? {} : { version: data.version }),
    ...(data.searchedLocations === undefined ? {} : { searchedLocations: data.searchedLocations }),
    ...(data.fixHint === undefined ? {} : { fixHint: data.fixHint }),
  }
}

function buildModelSelection(data: z.infer<typeof preferenceModelSelectionSchema>): ModelSelection {
  const { runtimeId, provider, model, reasoningEffort } = data
  return {
    ...(runtimeId === undefined ? {} : { runtimeId }),
    provider,
    model,
    ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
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
      ...(data.runtime.detail === undefined ? {} : { detail: buildRuntimeDetail(data.runtime.detail) }),
    },
  }
}

export function decodePreferences(value: unknown): WebPreferences {
  const data = decode(preferencesSchema, value)
  return {
    theme: data.theme,
    background: data.background,
    version: data.version,
    ...(data.sendKey === undefined ? {} : { sendKey: data.sendKey }),
    ...(data.notifications === undefined
      ? {}
      : { notifications: { desktop: data.notifications.desktop, sound: data.notifications.sound } }),
    ...(data.defaultModel === undefined
      ? {}
      : { defaultModel: data.defaultModel === null ? null : buildModelSelection(data.defaultModel) }),
    ...(data.onboardingDismissed === undefined ? {} : { onboardingDismissed: data.onboardingDismissed }),
  }
}

export function decodeCatalog(value: unknown) {
  return decode(z.array(z.string()), value)
}

export function decodeSettingsSaved(value: unknown) {
  return decode(z.object({ saved: z.literal(true) }), value)
}
