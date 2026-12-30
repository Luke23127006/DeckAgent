import type { ModelSelection, RuntimeDiagnosticDetail, WebPreferences, WebSettings } from '@deckagent/host-contracts'
import type { RuntimeAvailability } from '../../runs/ports.ts'
import type { PreferencesChange, SqliteSettingsStore } from './settings.store.ts'

export interface SettingsProviders {
  selectable(value: ModelSelection): boolean
  providerSettings(): WebSettings['providers']
  version(): number
  readonly persistentKeys: boolean
  readonly builtIns: WebSettings['builtIns']
}

export interface SettingsServiceDependencies {
  readonly providers: SettingsProviders
  readResearch(): NonNullable<WebSettings['research']>
  runtimeAvailability(): Promise<RuntimeAvailability>
  rescanRuntime?: () => Promise<RuntimeAvailability>
}

/** Owns Host settings projection, Browser preferences and last selectable model choice. */
export class SettingsService {
  constructor(
    private readonly store: SqliteSettingsStore,
    private readonly deps: SettingsServiceDependencies,
  ) {}

  preferencesVersion(): number {
    return this.store.preferencesVersion()
  }

  preferences(): WebPreferences {
    return this.store.preferences()
  }

  savePreferences(change: PreferencesChange, expectedVersion: number): WebPreferences {
    return this.store.savePreferences(change, expectedVersion)
  }

  rememberSelection(value: ModelSelection): void {
    this.store.rememberSelection(value)
  }

  /** The most recent choice when it is still selectable; otherwise none. No earlier choice is tried. */
  lastSelection(): ModelSelection | undefined {
    const value = this.store.readLastSelection()
    return value && this.selectable(value) ? value : undefined
  }

  selectable(value: ModelSelection | undefined): boolean {
    return !!value && this.deps.providers.selectable(value)
  }

  async read(): Promise<WebSettings> {
    const availability = await this.deps.runtimeAvailability()
    return {
      research: this.deps.readResearch(),
      providers: this.deps.providers.providerSettings(),
      providersVersion: this.deps.providers.version(),
      preferencesVersion: this.store.preferencesVersion(),
      persistentKeys: this.deps.providers.persistentKeys,
      builtIns: this.deps.providers.builtIns,
      runtime: runtimeView(availability),
    }
  }

  async checkRuntime(): Promise<WebSettings['runtime']> {
    const availability = await (this.deps.rescanRuntime ?? this.deps.runtimeAvailability)()
    return runtimeView(availability)
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function cleanText(value: unknown, maxChars: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (trimmed.length === 0) return undefined
  return trimmed.slice(0, maxChars)
}

function searchLocations(value: unknown): readonly string[] | undefined {
  let candidates: readonly unknown[] | undefined
  if (Array.isArray(value)) candidates = value
  else if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed.length === 0) return undefined
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      parsed = undefined
    }
    candidates = Array.isArray(parsed) ? parsed : trimmed.split(/\r?\n/).map(item => item.trim())
  }
  if (!candidates) return undefined
  const locations: string[] = []
  for (const item of candidates) {
    const location = cleanText(item, 4096)
    if (location !== undefined) locations.push(location)
  }
  return locations.length > 0 ? locations : undefined
}

function runtimeDetail(value: unknown): RuntimeDiagnosticDetail | undefined {
  if (!record(value)) return undefined
  const executablePath = cleanText(value.executablePath, 4096)
  const version = cleanText(value.version, 200)
  const searchedLocations = searchLocations(value.searchedLocations)
  const fixHint = cleanText(value.fixHint, 1000)
  if (executablePath === undefined && version === undefined && searchedLocations === undefined && fixHint === undefined)
    return undefined
  return {
    ...(executablePath === undefined ? {} : { executablePath }),
    ...(version === undefined ? {} : { version }),
    ...(searchedLocations === undefined ? {} : { searchedLocations }),
    ...(fixHint === undefined ? {} : { fixHint }),
  }
}

/** Maps runtime availability and its safe diagnostic fields into the Browser contract. */
export function runtimeView(availability: RuntimeAvailability): WebSettings['runtime'] {
  const raw: unknown = availability
  const detail = record(raw) ? runtimeDetail(raw.detail) : undefined
  if (availability.available) return detail === undefined ? { available: true } : { available: true, detail }
  return {
    available: false,
    reason: availability.code,
    ...(detail === undefined ? {} : { detail }),
  }
}
