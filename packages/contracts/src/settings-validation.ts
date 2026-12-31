import { z } from 'zod'
import {
  backgroundIds,
  providerProtocols,
  runtimeAuthStatuses,
  searchProviderKinds,
  sendKeyModes,
  type ModelCapabilities,
  type ModelDescriptor,
  type ProviderSettings,
  type ResearchSettings,
  type RuntimeDiagnosticDetail,
  type RuntimeStatusView,
  type WebPreferences,
  type WebSettings,
} from './management.ts'
import {
  allowedLocalHostsSchema,
  notificationPreferencesSchema,
  preferenceModelSelectionSchema,
} from './preferences-validation.ts'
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
  apiVersion: z
    .string()
    .regex(/^[A-Za-z0-9._-]{1,40}$/)
    .optional(),
  defaultBaseUrl: z.string().optional(),
  keyless: z.boolean().optional(),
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

const runtimeStatusSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(['byok', 'cli-subscription']),
  available: z.boolean(),
  authStatus: z.enum(runtimeAuthStatuses),
  authHint: z.string().optional(),
  reason: z.string().optional(),
  detail: runtimeDetailSchema.optional(),
  models: z.array(descriptorSchema).optional(),
})

const mcpSummarySchema = z.object({
  configuredCount: nonNegativeInt,
  enabledCount: nonNegativeInt,
  version: nonNegativeInt,
})

const researchSchema = z.object({
  provider: z.enum(searchProviderKinds).default('tavily'),
  configured: z.boolean(),
  environmentKey: z.boolean(),
  freeOnly: z.boolean().default(true),
  baseUrl: z.string().optional(),
  hasKey: z.boolean().optional(),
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
      apiVersion: z.string().optional(),
      keyless: z.boolean().optional(),
      needs: z.array(z.enum(['key', 'baseUrl', 'apiVersion'])),
    }),
  ),
  runtime: runtimeSchema,
  research: researchSchema.optional(),
  runtimes: z.array(runtimeStatusSchema).optional(),
  allowedLocalHosts: allowedLocalHostsSchema.optional(),
  mcpSummary: mcpSummarySchema.optional(),
})

const preferencesSchema = z.object({
  theme: z.enum(['light', 'dark', 'system']),
  background: z.enum(backgroundIds),
  sendKey: z.enum(sendKeyModes).optional(),
  notifications: notificationPreferencesSchema.optional(),
  defaultModel: z.union([z.null(), preferenceModelSelectionSchema]).optional(),
  utilityModel: z.union([z.null(), preferenceModelSelectionSchema]).optional(),
  allowedLocalHosts: allowedLocalHostsSchema.optional(),
  favoriteModels: z.array(preferenceModelSelectionSchema).max(50).optional(),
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
    ...(data.apiVersion === undefined ? {} : { apiVersion: data.apiVersion }),
    ...(data.defaultBaseUrl === undefined ? {} : { defaultBaseUrl: data.defaultBaseUrl }),
    ...(data.keyless === undefined ? {} : { keyless: data.keyless }),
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

function buildRuntimeStatus(data: z.infer<typeof runtimeStatusSchema>): RuntimeStatusView {
  return {
    id: data.id,
    label: data.label,
    kind: data.kind,
    available: data.available,
    authStatus: data.authStatus,
    ...(data.authHint === undefined ? {} : { authHint: data.authHint }),
    ...(data.reason === undefined ? {} : { reason: data.reason }),
    ...(data.detail === undefined ? {} : { detail: buildRuntimeDetail(data.detail) }),
    ...(data.models === undefined ? {} : { models: data.models.map(buildDescriptor) }),
  }
}

function buildResearch(data: z.infer<typeof researchSchema>): ResearchSettings {
  return {
    provider: data.provider,
    configured: data.configured,
    environmentKey: data.environmentKey,
    freeOnly: data.freeOnly,
    ...(data.baseUrl === undefined ? {} : { baseUrl: data.baseUrl }),
    ...(data.hasKey === undefined ? {} : { hasKey: data.hasKey }),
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
    ...(data.research === undefined ? {} : { research: buildResearch(data.research) }),
    providers: data.providers.map(buildProvider),
    providersVersion: data.providersVersion,
    preferencesVersion: data.preferencesVersion,
    persistentKeys: data.persistentKeys,
    builtIns: data.builtIns.map(template => ({
      id: template.id,
      displayName: template.displayName,
      protocol: template.protocol,
      baseUrl: template.baseUrl,
      ...(template.apiVersion === undefined ? {} : { apiVersion: template.apiVersion }),
      ...(template.keyless === undefined ? {} : { keyless: template.keyless }),
      needs: template.needs,
    })),
    runtime: {
      available: data.runtime.available,
      ...(data.runtime.reason === undefined ? {} : { reason: data.runtime.reason }),
      ...(data.runtime.detail === undefined ? {} : { detail: buildRuntimeDetail(data.runtime.detail) }),
    },
    ...(data.runtimes === undefined ? {} : { runtimes: data.runtimes.map(buildRuntimeStatus) }),
    ...(data.allowedLocalHosts === undefined ? {} : { allowedLocalHosts: data.allowedLocalHosts }),
    ...(data.mcpSummary === undefined
      ? {}
      : {
          mcpSummary: {
            configuredCount: data.mcpSummary.configuredCount,
            enabledCount: data.mcpSummary.enabledCount,
            version: data.mcpSummary.version,
          },
        }),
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
    ...(data.utilityModel === undefined
      ? {}
      : { utilityModel: data.utilityModel === null ? null : buildModelSelection(data.utilityModel) }),
    ...(data.allowedLocalHosts === undefined ? {} : { allowedLocalHosts: data.allowedLocalHosts }),
    ...(data.favoriteModels === undefined ? {} : { favoriteModels: data.favoriteModels.map(buildModelSelection) }),
    ...(data.onboardingDismissed === undefined ? {} : { onboardingDismissed: data.onboardingDismissed }),
  }
}

export function decodeCatalog(value: unknown) {
  return decode(z.array(z.string()), value)
}

export function decodeSettingsSaved(value: unknown) {
  return decode(z.object({ saved: z.literal(true) }), value)
}
