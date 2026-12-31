import { createHash, randomUUID } from 'node:crypto'
import { isProviderBaseUrl, searchProviderKinds } from '@deckagent/host-contracts'
import type { ResearchSettings, ResearchSourceProvider, SearchProviderKind } from '@deckagent/host-contracts'
import type { CredentialStore } from '../../storage/index.ts'
import { BraveSearchClient } from './brave.ts'
import { ExaSearchClient } from './exa.ts'
import { SearxngSearchClient } from './searxng.ts'
import { SearchProviderError } from './search-provider.ts'
import type { SearchProvider, SearchProviderConfig } from './search-provider.ts'
import { TavilyClient, TavilyError } from './tavily.ts'
import type { ResearchResult } from './tavily.ts'
import type { SqliteResearchStore } from './research.store.ts'
import { ResearchError } from './research.errors.ts'
import type { ResearchErrorCode } from './research.errors.ts'

export interface ResearchSourceRecord {
  readonly sourceId: string
  readonly version: 1
  readonly kind: 'research'
  readonly provider: ResearchSourceProvider
  readonly query: string
  readonly title: string
  readonly url: string
  readonly content: string
  readonly partial: true
  readonly fingerprint: string
  readonly retrievedAt: string
  readonly providerRequestId?: string
  readonly location: { readonly kind: 'research-result'; readonly start: 0; readonly end: number }
}

export interface ResearchChats {
  getInfo(sessionId: string): Promise<unknown>
}

export interface ResearchRuns {
  reserveResearch(requestId: string, sessionId: string): void
  recordResearch(
    requestId: string,
    sessionId: string,
    query: string,
    result: ResearchResult,
    provider?: ResearchSourceProvider,
  ): readonly ResearchSourceRecord[]
  researchSources(sessionId: string): readonly ResearchSourceRecord[]
}

export interface ResearchSaveInput {
  readonly provider?: SearchProviderKind
  readonly key?: string
  readonly useEnvironment?: true
  readonly freeOnly?: boolean
  readonly baseUrl?: string
  readonly expectedVersion?: number
}

export interface ResearchTestResult {
  readonly ok: boolean
  readonly latencyMs: number
  readonly errorCode?: ResearchErrorCode
  readonly detail?: string
}

type TavilyClientLike = Pick<TavilyClient, 'check' | 'search' | 'images'>

export interface ResearchProviderClients {
  readonly tavily?: TavilyClientLike
  readonly brave?: Pick<BraveSearchClient, 'check' | 'search'>
  readonly exa?: Pick<ExaSearchClient, 'check' | 'search'>
  readonly searxng?: Pick<SearxngSearchClient, 'check' | 'search'>
}

export interface ResearchServiceOptions {
  readonly onPreferencesChanged?: (version: number) => void
  readonly readAllowedLocalHosts?: () => readonly string[]
  readonly fetch?: typeof fetch
  readonly fetcher?: typeof fetch
  readonly clients?: ResearchProviderClients
  readonly tavily?: TavilyClientLike
  readonly brave?: Pick<BraveSearchClient, 'check' | 'search'>
  readonly exa?: Pick<ExaSearchClient, 'check' | 'search'>
  readonly searxng?: Pick<SearxngSearchClient, 'check' | 'search'>
}

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

function isProviderKind(value: unknown): value is SearchProviderKind {
  return typeof value === 'string' && searchProviderKinds.some(kind => kind === value)
}

interface Configuration {
  readonly revision: string
  readonly provider: SearchProviderKind
  readonly freeOnly: boolean
  readonly reference?: string
  readonly disabled?: true
  readonly environment?: true
  readonly baseUrl?: string
}

/** Web configuration owns references only; immutable request capabilities retain the admitted key. */
export class ResearchService {
  private queue: Promise<void> = Promise.resolve()
  private settingsQueue: Promise<void> = Promise.resolve()
  private readonly onPreferencesChanged: ((version: number) => void) | undefined
  private readonly readAllowedLocalHosts: () => readonly string[]
  private readonly providers: Readonly<Record<SearchProviderKind, SearchProvider>>
  private readonly tavilyClient: TavilyClientLike

  constructor(
    private readonly store: SqliteResearchStore,
    private readonly credentials: CredentialStore,
    private readonly chats: ResearchChats,
    private readonly runs: ResearchRuns,
    private readonly environmentKey: string | undefined,
    client?: TavilyClientLike,
    onPreferencesChangedOrOptions?: ((version: number) => void) | ResearchServiceOptions,
    options?: ResearchServiceOptions,
  ) {
    const resolved: ResearchServiceOptions =
      typeof onPreferencesChangedOrOptions === 'function'
        ? { ...options, onPreferencesChanged: onPreferencesChangedOrOptions }
        : onPreferencesChangedOrOptions
          ? { ...onPreferencesChangedOrOptions, ...options }
          : { ...options }
    this.onPreferencesChanged = resolved.onPreferencesChanged
    this.readAllowedLocalHosts = resolved.readAllowedLocalHosts ?? (() => [])
    const fetchOverride = resolved.fetch ?? resolved.fetcher
    this.tavilyClient = resolved.clients?.tavily ?? resolved.tavily ?? client ?? new TavilyClient(fetchOverride)
    const brave = resolved.clients?.brave ?? resolved.brave ?? new BraveSearchClient(fetchOverride)
    const exa = resolved.clients?.exa ?? resolved.exa ?? new ExaSearchClient(fetchOverride)
    const searxng = resolved.clients?.searxng ?? resolved.searxng ?? new SearxngSearchClient(fetchOverride)
    this.providers = {
      tavily: this.tavilyProvider(),
      brave: {
        kind: 'brave',
        check: async (config, signal) => {
          await brave.check(this.requiredKey(config), signal)
        },
        search: (config, query, signal) => brave.search(this.requiredKey(config), query, signal),
      },
      exa: {
        kind: 'exa',
        check: async (config, signal) => {
          await exa.check(this.requiredKey(config), signal)
        },
        search: (config, query, signal) => exa.search(this.requiredKey(config), query, signal),
      },
      searxng: {
        kind: 'searxng',
        check: async (config, signal) => {
          await searxng.check(this.searxngConfig(config), signal)
        },
        search: (config, query, signal) => searxng.search(this.searxngConfig(config), query, signal),
      },
    }
  }

  private tavilyProvider(): SearchProvider {
    return {
      kind: 'tavily',
      check: async (config, signal) => {
        await this.tavilyClient.check(this.requiredKey(config), signal, { freeOnly: config.freeOnly ?? true })
      },
      search: (config, query, signal) =>
        this.tavilyClient.search(this.requiredKey(config), query, signal, { freeOnly: config.freeOnly ?? true }),
    }
  }

  private requiredKey(config: SearchProviderConfig): string {
    if (!config.key) throw new SearchProviderError('RESEARCH_UNAVAILABLE')
    return config.key
  }

  private searxngConfig(config: SearchProviderConfig) {
    if (!config.baseUrl || !isProviderBaseUrl(config.baseUrl, config.allowedLocalHosts ?? []))
      throw new SearchProviderError('RESEARCH_UNAVAILABLE')
    return {
      baseUrl: config.baseUrl,
      ...(config.key === undefined ? {} : { key: config.key }),
      ...(config.allowedLocalHosts === undefined ? {} : { allowedLocalHosts: config.allowedLocalHosts }),
    }
  }

  private configuration(): Configuration {
    const payload = this.store.read()
    if (payload !== undefined) {
      try {
        const value: unknown = JSON.parse(payload)
        if (record(value) && typeof value.revision === 'string') {
          const declaredProvider = value.provider
          const hasProvider = isProviderKind(declaredProvider)
          const provider: SearchProviderKind = hasProvider ? declaredProvider : 'tavily'
          const freeOnly = hasProvider
            ? provider === 'tavily' && typeof value.freeOnly === 'boolean'
              ? value.freeOnly
              : false
            : true
          const baseUrl =
            provider === 'searxng' && typeof value.baseUrl === 'string' && value.baseUrl.length <= 2048
              ? value.baseUrl
              : undefined
          if (provider === 'searxng' && baseUrl === undefined) throw new Error()
          const base: Configuration = {
            revision: value.revision,
            provider,
            freeOnly,
            ...(baseUrl === undefined ? {} : { baseUrl }),
          }
          if (value.disabled === true) return { ...base, disabled: true }
          if (typeof value.reference === 'string' && /^cred-[a-f0-9-]{36}$/.test(value.reference))
            return { ...base, reference: value.reference }
          if (value.environment === true) return { ...base, environment: true }
          if (provider === 'searxng' && baseUrl !== undefined) return base
        }
      } catch {
        /* Fail closed on damaged configuration. */
      }
      throw new ResearchError('RESEARCH_UNAVAILABLE')
    }
    return {
      revision: createHash('sha256')
        .update(this.environmentKey ?? 'no-key')
        .digest('hex'),
      provider: 'tavily',
      freeOnly: true,
    }
  }

  /** Legacy diagnostics caller types this narrow view; runtime keeps the real provider. */
  settings(): ResearchSettings & { readonly provider: 'tavily'; readonly freeOnly: true } {
    return this.read() as ResearchSettings & { readonly provider: 'tavily'; readonly freeOnly: true }
  }

  read(): ResearchSettings {
    const config = this.configuration()
    const configured =
      !config.disabled &&
      (config.provider === 'searxng'
        ? !!config.baseUrl
        : !!(config.reference || (config.provider === 'tavily' && this.environmentKey)))
    return {
      provider: config.provider,
      configured,
      environmentKey: config.provider === 'tavily' && !!this.environmentKey,
      freeOnly: config.freeOnly,
      ...(config.baseUrl === undefined ? {} : { baseUrl: config.baseUrl }),
      hasKey: !config.disabled && !!config.reference,
    }
  }

  allowedLocalHosts(): readonly string[] {
    return this.readAllowedLocalHosts()
  }

  private async readKey(config: Configuration): Promise<string | undefined> {
    if (config.disabled) throw new ResearchError('RESEARCH_UNAVAILABLE')
    try {
      let key: string | undefined
      if (config.reference) key = await this.credentials.read(config.reference)
      else if (config.environment || (config.provider === 'tavily' && this.environmentKey)) key = this.environmentKey
      if (key !== undefined) {
        if (!key.trim() || key.length > 4096) throw new Error()
        return key
      }
      if (config.provider === 'searxng') return undefined
      throw new Error()
    } catch (error) {
      if (error instanceof ResearchError) throw error
      throw new ResearchError('RESEARCH_KEY_UNAVAILABLE')
    }
  }

  private async change(operation: () => Promise<void>) {
    const work = this.settingsQueue.then(operation)
    this.settingsQueue = work.catch(() => {})
    return work
  }

  private providerConfig(
    freeOnly: boolean,
    key: string | undefined,
    baseUrl: string | undefined,
  ): SearchProviderConfig {
    return {
      ...(key === undefined ? {} : { key }),
      freeOnly,
      ...(baseUrl === undefined ? {} : { baseUrl }),
      allowedLocalHosts: this.readAllowedLocalHosts(),
    }
  }

  private async checkProvider(
    provider: SearchProviderKind,
    config: SearchProviderConfig,
    signal: AbortSignal,
  ): Promise<void> {
    try {
      await this.providers[provider].check(config, signal)
    } catch (error) {
      if (error instanceof TavilyError || error instanceof SearchProviderError) throw new ResearchError(error.code)
      if (error instanceof ResearchError) throw error
      throw new ResearchError('RESEARCH_UNAVAILABLE')
    }
  }

  private async saveProvider(value: ResearchSaveInput): Promise<{
    readonly provider: SearchProviderKind
    readonly freeOnly: boolean
    readonly baseUrl?: string
    readonly key?: string
  }> {
    if (value.provider !== undefined && !isProviderKind(value.provider)) throw new ResearchError('INVALID_REQUEST')
    const provider: SearchProviderKind = value.provider ?? 'tavily'
    if (provider !== 'searxng' && value.baseUrl !== undefined) throw new ResearchError('INVALID_REQUEST')
    let baseUrl: string | undefined
    if (provider === 'searxng') {
      if (!value.baseUrl || !isProviderBaseUrl(value.baseUrl, this.readAllowedLocalHosts()))
        throw new ResearchError('INVALID_REQUEST')
      baseUrl = value.baseUrl
    }
    if (value.useEnvironment === true && provider !== 'tavily') throw new ResearchError('RESEARCH_KEY_UNAVAILABLE')
    let key: string | undefined
    if (value.key !== undefined) key = value.key
    else if (value.useEnvironment === true) key = this.environmentKey
    if (key !== undefined && (!key.trim() || key.length > 4096)) throw new ResearchError('RESEARCH_KEY_UNAVAILABLE')
    if (provider !== 'searxng' && key === undefined) throw new ResearchError('RESEARCH_KEY_UNAVAILABLE')
    const freeOnly = provider === 'tavily' ? (value.freeOnly ?? false) : false
    return { provider, freeOnly, ...(baseUrl === undefined ? {} : { baseUrl }), ...(key === undefined ? {} : { key }) }
  }

  async save(value: ResearchSaveInput, expectedVersion?: number) {
    await this.change(async () => {
      const expected = expectedVersion ?? value.expectedVersion
      if (expected === undefined || expected !== this.store.version()) throw new ResearchError('PREFERENCES_STALE')

      const prepared = await this.saveProvider(value)
      await this.checkProvider(
        prepared.provider,
        this.providerConfig(prepared.freeOnly, prepared.key, prepared.baseUrl),
        AbortSignal.timeout(15_000),
      )

      const previous = this.configuration()
      let reference: string | undefined
      let version: number | undefined

      try {
        if (prepared.key !== undefined) reference = await this.credentials.save(prepared.key)
        const payload = {
          revision: randomUUID(),
          provider: prepared.provider,
          freeOnly: prepared.freeOnly,
          ...(reference === undefined ? {} : { reference }),
          ...(reference === undefined && value.useEnvironment === true ? { environment: true } : {}),
          ...(prepared.baseUrl === undefined ? {} : { baseUrl: prepared.baseUrl }),
        }
        version = this.store.put(JSON.stringify(payload), expected)
      } catch {
        if (reference) await this.credentials.remove(reference).catch(() => {})
        throw new ResearchError('RESEARCH_NOT_SAVED')
      }

      if (version === undefined) {
        if (reference) await this.credentials.remove(reference).catch(() => {})
        throw new ResearchError('PREFERENCES_STALE')
      }

      this.onPreferencesChanged?.(version)
      if (previous.reference && previous.reference !== reference)
        await this.credentials.remove(previous.reference).catch(() => {})
    })
  }

  async test(value: ResearchSaveInput, signal?: AbortSignal): Promise<ResearchTestResult> {
    const started = Date.now()
    try {
      const prepared = await this.saveProvider(value)
      let key = prepared.key
      if (value.provider === undefined && key === undefined) {
        const current = this.configuration()
        if (!current.disabled) {
          try {
            key = await this.readKey(current)
          } catch {
            key = undefined
          }
        }
      }
      if (prepared.provider !== 'searxng' && key === undefined) throw new ResearchError('RESEARCH_KEY_UNAVAILABLE')
      const deadline = signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000)
      await this.checkProvider(
        prepared.provider,
        this.providerConfig(prepared.freeOnly, key, prepared.baseUrl),
        deadline,
      )
      return { ok: true, latencyMs: Math.max(0, Date.now() - started) }
    } catch (error) {
      const errorCode: ResearchErrorCode =
        error instanceof ResearchError
          ? error.code
          : error instanceof TavilyError || error instanceof SearchProviderError
            ? error.code
            : 'RESEARCH_UNAVAILABLE'
      return {
        ok: false,
        latencyMs: Math.max(0, Date.now() - started),
        errorCode,
      }
    }
  }

  async remove(expectedVersion: number) {
    await this.change(async () => {
      if (expectedVersion !== this.store.version()) throw new ResearchError('PREFERENCES_STALE')
      const previous = this.configuration()
      const payload = {
        revision: randomUUID(),
        disabled: true,
        provider: previous.provider,
        freeOnly: previous.freeOnly,
        ...(previous.baseUrl === undefined ? {} : { baseUrl: previous.baseUrl }),
      }
      const version = this.store.put(JSON.stringify(payload), expectedVersion)
      if (version === undefined) throw new ResearchError('PREFERENCES_STALE')
      this.onPreferencesChanged?.(version)
      if (previous.reference) await this.credentials.remove(previous.reference).catch(() => {})
    })
  }

  async sources(sessionId: string): Promise<readonly ResearchSourceRecord[]> {
    if (!(await this.chats.getInfo(sessionId))) throw new ResearchError('SESSION_NOT_FOUND')
    try {
      return this.runs.researchSources(sessionId)
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'SESSION_CORRUPT')
        throw new ResearchError('CHAT_UNREADABLE')
      throw error
    }
  }

  async prepare(selected: boolean) {
    if (!selected) return undefined
    const config = this.configuration()
    const provider = this.providers[config.provider]
    const key = await this.readKey(config)
    const providerConfig = this.providerConfig(config.freeOnly, key, config.baseUrl)
    return {
      revision: config.revision,
      provider: config.provider,
      search: async (query: string, requestId: string, sessionId: string, signal: AbortSignal) => {
        // Reserve outside the queue: waiting, failed and cancelled attempts never replenish a budget.
        signal.throwIfAborted()
        this.runs.reserveResearch(requestId, sessionId)
        const work = this.queue.then(async () => {
          signal.throwIfAborted()
          if (key !== undefined && query.includes(key)) throw new ResearchError('SOURCE_ARGUMENTS_INVALID')
          let result: ResearchResult
          try {
            result = await provider.search(providerConfig, query, signal)
          } catch (error) {
            if (error instanceof TavilyError || error instanceof SearchProviderError)
              throw new ResearchError(error.code)
            throw error
          }
          signal.throwIfAborted()
          if (key !== undefined && JSON.stringify(result).includes(key)) throw new ResearchError('RESEARCH_UNAVAILABLE')
          return this.runs.recordResearch(requestId, sessionId, query, result, config.provider)
        })
        this.queue = work.then(
          () => {},
          () => {},
        )
        return work
      },
    }
  }

  /** Image-only capability: neither grants text research nor writes text source receipts. */
  async imageSearch(query: string, signal: AbortSignal) {
    const config = this.configuration()
    if (config.disabled) throw new ResearchError('RESEARCH_UNAVAILABLE')
    let key: string
    let freeOnly: boolean
    if (config.provider === 'tavily') {
      const resolvedKey = await this.readKey(config)
      if (!resolvedKey) throw new ResearchError('RESEARCH_UNAVAILABLE')
      key = resolvedKey
      freeOnly = config.freeOnly
    } else {
      const environment = this.environmentKey
      if (!environment || !environment.trim() || environment.length > 4096)
        throw new ResearchError('RESEARCH_UNAVAILABLE')
      key = environment
      freeOnly = true
    }
    if (query.includes(key)) throw new ResearchError('SOURCE_ARGUMENTS_INVALID')
    const work = this.queue.then(async () => {
      signal.throwIfAborted()
      const images = await this.tavilyClient.images(key, query, signal, { freeOnly }).catch(error => {
        if (error instanceof TavilyError) throw new ResearchError(error.code)
        if (error instanceof SearchProviderError) throw new ResearchError(error.code)
        throw error
      })
      signal.throwIfAborted()
      if (JSON.stringify(images).includes(key)) throw new ResearchError('RESEARCH_UNAVAILABLE')
      return images
    })
    this.queue = work.then(
      () => {},
      () => {},
    )
    return work
  }
}
