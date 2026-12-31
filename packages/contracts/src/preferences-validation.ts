import { z } from 'zod'
import {
  type BackgroundId,
  backgroundIds,
  type NotificationPreferences,
  searchProviderKinds,
  type SearchProviderKind,
  sendKeyModes,
  type SendKeyMode,
} from './management.ts'
import { isAllowedLocalHost, isProviderBaseUrl } from './provider-validation.ts'
import { reasoningEfforts, type ModelSelection } from './requests.ts'
import { RequestValidationError } from './request-validation.ts'
import { nonNegativeInt } from './validation-primitives.ts'

export interface ResearchSaveBody {
  readonly provider?: SearchProviderKind
  readonly key?: string
  readonly useEnvironment?: true
  readonly freeOnly?: boolean
  readonly baseUrl?: string
  readonly expectedVersion: number
}

/** A write of one or more preferences. A preference that the body does not send keeps its saved value. */
export interface PreferencesSaveBody {
  readonly theme?: 'light' | 'dark' | 'system'
  readonly background?: BackgroundId
  readonly sendKey?: SendKeyMode
  readonly notifications?: NotificationPreferences
  readonly defaultModel?: ModelSelection | null
  readonly utilityModel?: ModelSelection | null
  readonly allowedLocalHosts?: readonly string[]
  readonly favoriteModels?: readonly ModelSelection[]
  readonly onboardingDismissed?: boolean
  readonly expectedVersion: number
}

export type PreferencesWriteBody = PreferencesSaveBody

export const notificationPreferencesSchema = z.strictObject({
  desktop: z.boolean(),
  sound: z.boolean(),
})

export const preferenceModelSelectionSchema = z.strictObject({
  runtimeId: z
    .string()
    .regex(/^[\w.-]{1,100}$/)
    .optional(),
  provider: z.string().regex(/^[\w.-]{1,100}$/),
  model: z
    .string()
    .max(200)
    .refine(value => value.trim().length > 0),
  reasoningEffort: z.enum(reasoningEfforts).optional(),
})

export const allowedLocalHostsSchema = z.array(z.string().refine(isAllowedLocalHost)).max(20)

export const favoriteModelsSchema = z.array(preferenceModelSelectionSchema).max(50)

const preferencesSaveBody = z
  .strictObject({
    theme: z.enum(['light', 'dark', 'system']).exactOptional(),
    background: z.enum(backgroundIds).exactOptional(),
    sendKey: z.enum(sendKeyModes).exactOptional(),
    notifications: notificationPreferencesSchema.exactOptional(),
    defaultModel: z.union([z.null(), preferenceModelSelectionSchema]).exactOptional(),
    utilityModel: z.union([z.null(), preferenceModelSelectionSchema]).exactOptional(),
    allowedLocalHosts: allowedLocalHostsSchema.exactOptional(),
    favoriteModels: favoriteModelsSchema.exactOptional(),
    onboardingDismissed: z.boolean().exactOptional(),
    expectedVersion: nonNegativeInt,
  })
  .refine(
    body =>
      body.theme !== undefined ||
      body.background !== undefined ||
      body.sendKey !== undefined ||
      body.notifications !== undefined ||
      body.defaultModel !== undefined ||
      body.utilityModel !== undefined ||
      body.allowedLocalHosts !== undefined ||
      body.favoriteModels !== undefined ||
      body.onboardingDismissed !== undefined,
  )

const researchSaveBodySchema = z
  .strictObject({
    provider: z.enum(searchProviderKinds).optional(),
    key: z
      .string()
      .min(1)
      .max(4096)
      .refine(s => s.trim().length > 0)
      .optional(),
    useEnvironment: z.literal(true).optional(),
    freeOnly: z.boolean().optional(),
    baseUrl: z.string().min(1).max(2048).optional(),
    expectedVersion: nonNegativeInt,
  })
  .refine(body => !(body.key !== undefined && body.useEnvironment !== undefined))

const researchRemoveBody = z.strictObject({ expectedVersion: nonNegativeInt })

function invalidBody(): never {
  throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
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

export function decodePreferencesSaveBody(value: unknown): PreferencesSaveBody {
  const parsed = preferencesSaveBody.safeParse(value)
  if (!parsed.success) invalidBody()
  const {
    theme,
    background,
    sendKey,
    notifications,
    defaultModel,
    utilityModel,
    allowedLocalHosts,
    favoriteModels,
    onboardingDismissed,
    expectedVersion,
  } = parsed.data
  return {
    ...(theme === undefined ? {} : { theme }),
    ...(background === undefined ? {} : { background }),
    ...(sendKey === undefined ? {} : { sendKey }),
    ...(notifications === undefined
      ? {}
      : { notifications: { desktop: notifications.desktop, sound: notifications.sound } }),
    ...(defaultModel === undefined
      ? {}
      : { defaultModel: defaultModel === null ? null : buildModelSelection(defaultModel) }),
    ...(utilityModel === undefined
      ? {}
      : { utilityModel: utilityModel === null ? null : buildModelSelection(utilityModel) }),
    ...(allowedLocalHosts === undefined ? {} : { allowedLocalHosts }),
    ...(favoriteModels === undefined ? {} : { favoriteModels: favoriteModels.map(buildModelSelection) }),
    ...(onboardingDismissed === undefined ? {} : { onboardingDismissed }),
    expectedVersion,
  }
}

export const decodePreferencesWriteBody = decodePreferencesSaveBody

export function decodeResearchSaveBody(value: unknown, allowedLocalHosts: readonly string[] = []): ResearchSaveBody {
  const parsed = researchSaveBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  const { provider, key, useEnvironment, freeOnly, baseUrl, expectedVersion } = parsed.data
  const selectedProvider = provider ?? 'tavily'
  if (selectedProvider === 'searxng') {
    if (baseUrl === undefined) invalidBody()
  } else if (key === undefined && useEnvironment === undefined) {
    invalidBody()
  }
  if (baseUrl !== undefined && !isProviderBaseUrl(baseUrl, allowedLocalHosts)) invalidBody()
  return {
    ...(provider === undefined ? {} : { provider }),
    ...(key === undefined ? {} : { key }),
    ...(useEnvironment === undefined ? {} : { useEnvironment }),
    ...(freeOnly === undefined ? {} : { freeOnly }),
    ...(baseUrl === undefined ? {} : { baseUrl }),
    expectedVersion,
  }
}

export function decodeResearchRemoveBody(value: unknown): { readonly expectedVersion: number } {
  const parsed = researchRemoveBody.safeParse(value)
  if (!parsed.success) invalidBody()
  return parsed.data
}
