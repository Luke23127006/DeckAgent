import { decodePreferences } from '@deckagent/host-contracts'
import type {
  BackgroundId,
  ModelSelection,
  NotificationPreferences,
  SendKeyMode,
  WebPreferences,
} from '@deckagent/host-contracts'
import { apiJson } from './client.ts'

export const preferencesKeys = { all: ['preferences'] as const }

export interface PreferencesChange {
  readonly theme?: WebPreferences['theme']
  readonly background?: BackgroundId
  readonly sendKey?: SendKeyMode
  readonly notifications?: NotificationPreferences
  readonly defaultModel?: ModelSelection | null
  readonly utilityModel?: ModelSelection | null
  readonly allowedLocalHosts?: readonly string[]
  readonly favoriteModels?: readonly ModelSelection[]
  readonly onboardingDismissed?: boolean
}

export function getPreferences(signal?: AbortSignal) {
  return apiJson('/api/preferences', decodePreferences, { signal: signal ?? null })
}

/** Sends one partial preference write with the version that the client read. */
export function savePreferences(change: PreferencesChange, expectedVersion: number) {
  return apiJson('/api/preferences', decodePreferences, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...change, expectedVersion }),
  })
}

export function saveTheme(theme: WebPreferences['theme'], expectedVersion: number) {
  return savePreferences({ theme }, expectedVersion)
}

export function saveBackground(background: BackgroundId, expectedVersion: number) {
  return savePreferences({ background }, expectedVersion)
}
