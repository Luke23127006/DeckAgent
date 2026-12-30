import { z } from 'zod'
import {
  type BackgroundId,
  backgroundIds,
  type NotificationPreferences,
  sendKeyModes,
  type SendKeyMode,
} from './management.ts'
import { reasoningEfforts, type ModelSelection } from './requests.ts'
import { RequestValidationError } from './request-validation.ts'
import { nonNegativeInt } from './validation-primitives.ts'

export type ResearchSaveBody = ({ readonly key: string } | { readonly useEnvironment: true }) & {
  readonly expectedVersion: number
}

/** A write of one or more preferences. A preference that the body does not send keeps its saved value. */
export interface PreferencesSaveBody {
  readonly theme?: 'light' | 'dark' | 'system'
  readonly background?: BackgroundId
  readonly sendKey?: SendKeyMode
  readonly notifications?: NotificationPreferences
  readonly defaultModel?: ModelSelection | null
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

const preferencesSaveBody = z
  .strictObject({
    theme: z.enum(['light', 'dark', 'system']).exactOptional(),
    background: z.enum(backgroundIds).exactOptional(),
    sendKey: z.enum(sendKeyModes).exactOptional(),
    notifications: notificationPreferencesSchema.exactOptional(),
    defaultModel: z.union([z.null(), preferenceModelSelectionSchema]).exactOptional(),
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
      body.onboardingDismissed !== undefined,
  )

const researchSaveBody = z.union([
  z.strictObject({
    key: z
      .string()
      .min(1)
      .max(4096)
      .refine(s => s.trim().length > 0),
    expectedVersion: nonNegativeInt,
  }),
  z.strictObject({ useEnvironment: z.literal(true), expectedVersion: nonNegativeInt }),
])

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
  const { theme, background, sendKey, notifications, defaultModel, onboardingDismissed, expectedVersion } = parsed.data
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
    ...(onboardingDismissed === undefined ? {} : { onboardingDismissed }),
    expectedVersion,
  }
}

export const decodePreferencesWriteBody = decodePreferencesSaveBody

export function decodeResearchSaveBody(value: unknown): ResearchSaveBody {
  const parsed = researchSaveBody.safeParse(value)
  if (!parsed.success) invalidBody()
  return parsed.data
}

export function decodeResearchRemoveBody(value: unknown): { readonly expectedVersion: number } {
  const parsed = researchRemoveBody.safeParse(value)
  if (!parsed.success) invalidBody()
  return parsed.data
}
