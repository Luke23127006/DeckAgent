import type {
  ModelDescriptor,
  ModelSelection,
  RuntimeDiagnosticDetail,
  RuntimeStatusView,
  WebPreferences,
  WebSettings,
} from '@deckagent/host-contracts'
import type { AgentRuntime, RuntimeAuthProbe, RuntimeAvailability, RuntimeRegistry } from '../../runs/ports.ts'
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
  readonly runtimes?: RuntimeRegistry
  readonly readMcpSummary?: () => WebSettings['mcpSummary']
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

  allowedLocalHosts(): readonly string[] {
    return this.store.preferences().allowedLocalHosts ?? []
  }

  /** A selectable default model wins over the last chat selection; neither is guessed or replaced. */
  resolveInitialSelection(
    isSelectable: (selection: ModelSelection) => boolean = value => this.selectable(value),
  ): ModelSelection | undefined {
    const preferred = this.store.preferences().defaultModel
    if (preferred && isSelectable(preferred)) return preferred
    const value = this.store.readLastSelection()
    return value && isSelectable(value) ? value : undefined
  }

  /** The most recent choice when it is still selectable; otherwise none. No earlier choice is tried. */
  lastSelection(): ModelSelection | undefined {
    return this.resolveInitialSelection()
  }

  selectable(value: ModelSelection | undefined): boolean {
    return !!value && this.deps.providers.selectable(value)
  }

  async read(): Promise<WebSettings> {
    const preferences = this.store.preferences()
    let runtime: WebSettings['runtime']
    let runtimes: readonly RuntimeStatusView[] | undefined
    if (this.deps.runtimes) {
      const registry = this.deps.runtimes
      const views = await Promise.all(registry.list().map(runtime => probeRuntime(runtime)))
      runtimes = views
      runtime = defaultRuntimeView(registry.defaultId, views)
    } else {
      runtime = runtimeView(await this.deps.runtimeAvailability())
    }
    const mcpSummary = this.deps.readMcpSummary?.()
    return {
      research: this.deps.readResearch(),
      providers: this.deps.providers.providerSettings(),
      providersVersion: this.deps.providers.version(),
      preferencesVersion: this.store.preferencesVersion(),
      persistentKeys: this.deps.providers.persistentKeys,
      builtIns: this.deps.providers.builtIns,
      runtime,
      runtimes: runtimes ?? [],
      allowedLocalHosts: preferences.allowedLocalHosts ?? [],
      ...(mcpSummary === undefined ? {} : { mcpSummary }),
    }
  }

  async checkRuntime(runtimeId?: string): Promise<{
    readonly runtime: WebSettings['runtime']
    readonly runtimes: readonly RuntimeStatusView[]
  }> {
    if (!this.deps.runtimes) {
      const availability = await (this.deps.rescanRuntime ?? this.deps.runtimeAvailability)()
      return { runtime: runtimeView(availability), runtimes: [] }
    }
    const registry = this.deps.runtimes
    const all = registry.list()
    const targets =
      runtimeId === undefined
        ? all
        : (() => {
            const target = registry.get(runtimeId)
            return target ? [target] : []
          })()
    const rescanned = new Map<AgentRuntime, RuntimeAvailability>()
    for (const target of targets) {
      try {
        rescanned.set(target, await (target.rescan ? target.rescan() : target.availability()))
      } catch {
        // The following probe reports the current availability of the runtime.
      }
    }
    const views = await Promise.all(all.map(runtime => probeRuntime(runtime, rescanned.get(runtime))))
    return { runtime: defaultRuntimeView(registry.defaultId, views), runtimes: views }
  }
}

async function probeAvailability(runtime: AgentRuntime): Promise<RuntimeAvailability> {
  try {
    return await runtime.availability()
  } catch {
    return { available: false, code: 'RUNTIME_UNAVAILABLE' }
  }
}

async function probeAuth(runtime: AgentRuntime): Promise<RuntimeAuthProbe | undefined> {
  if (!runtime.authProbe) return undefined
  try {
    return await runtime.authProbe()
  } catch {
    return undefined
  }
}

async function probeModels(runtime: AgentRuntime): Promise<readonly ModelDescriptor[] | undefined> {
  if (!runtime.listModels) return undefined
  try {
    return await runtime.listModels()
  } catch {
    return undefined
  }
}

async function probeRuntime(
  runtime: AgentRuntime,
  availabilityOverride?: RuntimeAvailability,
): Promise<RuntimeStatusView> {
  const [availability, auth, models] = await Promise.all([
    availabilityOverride === undefined ? probeAvailability(runtime) : Promise.resolve(availabilityOverride),
    probeAuth(runtime),
    probeModels(runtime),
  ])
  const view = runtimeView(availability)
  const detail = mergeRuntimeDetail(view.detail, auth)
  return {
    id: runtime.name,
    label: runtime.label ?? runtime.name,
    kind: runtime.kind ?? 'cli-subscription',
    available: view.available,
    authStatus: auth?.status ?? 'unknown',
    ...(auth?.hint === undefined ? {} : { authHint: auth.hint }),
    ...(view.available ? {} : { reason: view.reason }),
    ...(detail === undefined ? {} : { detail }),
    ...(models === undefined ? {} : { models: [...models] }),
  }
}

function mergeRuntimeDetail(
  base: RuntimeDiagnosticDetail | undefined,
  probe: RuntimeAuthProbe | undefined,
): RuntimeDiagnosticDetail | undefined {
  const executablePath = base?.executablePath ?? cleanText(probe?.executablePath, 4096)
  const version = base?.version ?? cleanText(probe?.version, 200)
  if (base === undefined && executablePath === undefined && version === undefined) return undefined
  return {
    ...base,
    ...(executablePath === undefined ? {} : { executablePath }),
    ...(version === undefined ? {} : { version }),
  }
}

function defaultRuntimeView(defaultId: string, views: readonly RuntimeStatusView[]): WebSettings['runtime'] {
  const selected = views.find(view => view.id === defaultId) ?? views[0]
  if (!selected) return { available: false, reason: 'RUNTIME_UNAVAILABLE' }
  return {
    available: selected.available,
    ...(selected.available || selected.reason === undefined ? {} : { reason: selected.reason }),
    ...(selected.detail === undefined ? {} : { detail: selected.detail }),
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
