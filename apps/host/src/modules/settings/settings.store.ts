import type { DatabaseSync } from 'node:sqlite'
import {
  type BackgroundId,
  backgroundIds,
  decodeModelSelection,
  decodePreferencesSaveBody,
  type ModelSelection,
  type NotificationPreferences,
  type SendKeyMode,
  sendKeyModes,
  type WebPreferences,
} from '@deckagent/host-contracts'
import { SettingsError } from './settings.errors.ts'

/** The preferences that one write changes. */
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

const preferenceKeys =
  "'theme', 'background', 'sendKey', 'notifications', 'defaultModel', 'utilityModel', 'allowedLocalHosts', 'favoriteModels', 'onboardingDismissed'"

function isBackground(value: unknown): value is BackgroundId {
  return typeof value === 'string' && (backgroundIds as readonly string[]).includes(value)
}

function isSendKey(value: unknown): value is SendKeyMode {
  return typeof value === 'string' && (sendKeyModes as readonly string[]).includes(value)
}

function isNotifications(value: unknown): value is NotificationPreferences {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof (value as { desktop?: unknown }).desktop === 'boolean' &&
    typeof (value as { sound?: unknown }).sound === 'boolean'
  )
}

function parseNotifications(value: unknown): NotificationPreferences {
  if (typeof value !== 'string') return { desktop: false, sound: false }
  try {
    const parsed: unknown = JSON.parse(value)
    if (isNotifications(parsed)) return { desktop: parsed.desktop, sound: parsed.sound }
  } catch {
    // Damaged values fall back to the documented defaults.
  }
  return { desktop: false, sound: false }
}

function parseModelSelection(value: unknown): ModelSelection | null {
  if (typeof value !== 'string') return null
  try {
    return decodeModelSelection(JSON.parse(value))
  } catch {
    return null
  }
}

function parseAllowedLocalHosts(value: unknown): readonly string[] {
  if (typeof value !== 'string') return []
  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) return []
    const decoded = decodePreferencesSaveBody({ allowedLocalHosts: parsed, expectedVersion: 0 })
    return decoded.allowedLocalHosts ?? []
  } catch {
    return []
  }
}

function parseFavoriteModels(value: unknown): readonly ModelSelection[] {
  if (typeof value !== 'string') return []
  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) return []
    const decoded = decodePreferencesSaveBody({ favoriteModels: parsed, expectedVersion: 0 })
    return decoded.favoriteModels ?? []
  } catch {
    return []
  }
}

function storedModelSelection(value: ModelSelection): ModelSelection {
  return {
    ...(value.runtimeId === undefined ? {} : { runtimeId: value.runtimeId }),
    provider: value.provider,
    model: value.model,
    ...(value.reasoningEffort === undefined ? {} : { reasoningEffort: value.reasoningEffort }),
  }
}

function modelSelectionPayload(value: ModelSelection): string {
  return JSON.stringify(storedModelSelection(value))
}

function invalidPreference(): never {
  throw new Error('Invalid preference value')
}

function validateModelPreference(value: unknown): void {
  try {
    decodePreferencesSaveBody({ utilityModel: value, expectedVersion: 0 })
  } catch {
    invalidPreference()
  }
}

function validateAllowedLocalHosts(value: unknown): void {
  try {
    decodePreferencesSaveBody({ allowedLocalHosts: value, expectedVersion: 0 })
  } catch {
    invalidPreference()
  }
}

function validateFavoriteModels(value: unknown): void {
  try {
    decodePreferencesSaveBody({ favoriteModels: value, expectedVersion: 0 })
  } catch {
    invalidPreference()
  }
}

/** Durable SQLite store for Host preferences and last model selection in `web.sqlite`. */
export class SqliteSettingsStore {
  constructor(
    private readonly db: DatabaseSync,
    private readonly onPreferencesChanged?: (version: number) => void,
  ) {}

  preferencesVersion(): number {
    const row = this.db
      .prepare("SELECT version FROM change_versions WHERE topic = 'preferences' AND key = 'host'")
      .get()
    return row ? Number(row.version) : 0
  }

  preferences(): WebPreferences {
    const rows = this.db.prepare(`SELECT key, value FROM preferences WHERE key IN (${preferenceKeys})`).all()
    const stored = (key: string): unknown => rows.find(row => row.key === key)?.value
    const theme = stored('theme')
    const background = stored('background')
    const sendKey = stored('sendKey')
    const onboardingDismissed = stored('onboardingDismissed')
    return {
      theme: theme === 'light' || theme === 'dark' ? theme : 'system',
      // `/theme.js` writes this value into the page, so a stored value outside the list is never returned.
      background: isBackground(background) ? background : 'none',
      sendKey: isSendKey(sendKey) ? sendKey : 'enter',
      notifications: parseNotifications(stored('notifications')),
      defaultModel: parseModelSelection(stored('defaultModel')),
      utilityModel: parseModelSelection(stored('utilityModel')),
      allowedLocalHosts: parseAllowedLocalHosts(stored('allowedLocalHosts')),
      favoriteModels: parseFavoriteModels(stored('favoriteModels')),
      onboardingDismissed: onboardingDismissed === '1',
      version: this.preferencesVersion(),
    }
  }

  /** Saves the preferences that `change` contains. The other preferences keep their saved values. */
  savePreferences(change: PreferencesChange, expectedVersion: number): WebPreferences {
    if (change.sendKey !== undefined && !isSendKey(change.sendKey)) invalidPreference()
    if (change.notifications !== undefined && !isNotifications(change.notifications)) invalidPreference()
    if (
      change.defaultModel !== undefined &&
      change.defaultModel !== null &&
      (typeof change.defaultModel !== 'object' ||
        typeof change.defaultModel.provider !== 'string' ||
        typeof change.defaultModel.model !== 'string')
    )
      invalidPreference()
    if (change.utilityModel !== undefined && change.utilityModel !== null) validateModelPreference(change.utilityModel)
    if (change.allowedLocalHosts !== undefined) validateAllowedLocalHosts(change.allowedLocalHosts)
    if (change.favoriteModels !== undefined) validateFavoriteModels(change.favoriteModels)
    if (change.onboardingDismissed !== undefined && typeof change.onboardingDismissed !== 'boolean') invalidPreference()

    this.db.exec('BEGIN IMMEDIATE')
    let version: number
    try {
      if (this.preferencesVersion() !== expectedVersion) throw new SettingsError('PREFERENCES_STALE')
      const save = this.db.prepare(
        'INSERT INTO preferences (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
      )
      if (change.theme !== undefined) save.run('theme', change.theme)
      if (change.background !== undefined) save.run('background', change.background)
      if (change.sendKey !== undefined) save.run('sendKey', change.sendKey)
      if (change.notifications !== undefined)
        save.run(
          'notifications',
          JSON.stringify({ desktop: change.notifications.desktop, sound: change.notifications.sound }),
        )
      if (change.defaultModel === null) this.db.prepare("DELETE FROM preferences WHERE key = 'defaultModel'").run()
      else if (change.defaultModel !== undefined) save.run('defaultModel', modelSelectionPayload(change.defaultModel))
      if (change.utilityModel === null) this.db.prepare("DELETE FROM preferences WHERE key = 'utilityModel'").run()
      else if (change.utilityModel !== undefined) save.run('utilityModel', modelSelectionPayload(change.utilityModel))
      if (change.allowedLocalHosts !== undefined)
        save.run('allowedLocalHosts', JSON.stringify(change.allowedLocalHosts))
      if (change.favoriteModels !== undefined)
        save.run('favoriteModels', JSON.stringify(change.favoriteModels.map(storedModelSelection)))
      if (change.onboardingDismissed !== undefined)
        save.run('onboardingDismissed', change.onboardingDismissed ? '1' : '0')
      this.db
        .prepare("UPDATE change_versions SET version = version + 1 WHERE topic = 'preferences' AND key = 'host'")
        .run()
      version = this.preferencesVersion()
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
    this.onPreferencesChanged?.(version)
    return this.preferences()
  }

  /** FR-053: the most recent choice of a model in any chat, kept across restarts. */
  rememberSelection(value: ModelSelection): void {
    this.db
      .prepare(
        "INSERT INTO preferences (key, value) VALUES ('lastSelection', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      )
      .run(modelSelectionPayload(value))
  }

  readLastSelection(): ModelSelection | undefined {
    const row = this.db.prepare("SELECT value FROM preferences WHERE key='lastSelection'").get()
    if (!row) return undefined
    try {
      return decodeModelSelection(JSON.parse(String(row.value)))
    } catch {
      return undefined
    }
  }
}
