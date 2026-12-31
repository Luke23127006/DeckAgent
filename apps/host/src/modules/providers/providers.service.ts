import { providerProtocols } from '@deckagent/host-contracts'
import type {
  ModelDescriptor,
  ModelSelection,
  ProviderCatalogRequest,
  ProviderCatalogResponse,
  ProviderProtocol,
  ProviderSettings,
  ProviderTemplate,
  ProviderTestRequest,
  ProviderTestResponse,
} from '@deckagent/host-contracts'
import { builtInProviders } from './built-in-providers.ts'
import { CredentialError, ProtectedFileCredentialStore } from '../../storage/index.ts'
import type { CredentialStore } from '../../storage/index.ts'
import { resolveModelCapabilities } from './model-capabilities.ts'
import { ProviderCheckError, listModelDescriptors, testProviderConnection, validBaseUrl } from './provider-catalog.ts'
import type { ProviderEndpoint, ProviderRunSettings } from './provider-catalog.ts'
import { ProviderError } from './providers.errors.ts'
import type { ProviderRow, SqliteProviderStore } from './providers.store.ts'

function isProviderProtocol(value: unknown): value is ProviderProtocol {
  return providerProtocols.some(item => item === value)
}

/** A connection given at startup (CLI flags); its key stays in the environment and is never saved. */
export interface ProviderConnection {
  readonly id: string
  readonly protocol: ProviderProtocol
  readonly baseUrl: string
  readonly apiVersion?: string
  /** Name of an environment variable, never the key itself. */
  readonly apiKeyEnv?: string
}

interface SavedProvider {
  readonly id: string
  readonly displayName: string
  readonly protocol: ProviderProtocol
  readonly baseUrl: string
  readonly apiVersion?: string
  readonly models: readonly string[]
  /** Opaque reference into the credential store; SQLite never holds key bytes. */
  readonly credentialRef?: string
  /** Given at startup, kept in memory only. */
  readonly bootstrap?: true
}

interface ProviderInput {
  readonly displayName: string
  readonly protocol: ProviderProtocol
  readonly baseUrl: string
  readonly apiVersion?: string
  readonly models: readonly string[]
  /** `undefined` keeps the saved key; `''` removes it (custom model API only). */
  readonly key?: string
  readonly isNew: boolean
}

export interface ProviderServiceOptions {
  /** The connection and key check before saving (FR-041). Tests replace it; it never runs a model. */
  readonly check?: (endpoint: ProviderEndpoint, key: string | undefined) => Promise<void>
  readonly catalog?: (
    endpoint: ProviderEndpoint,
    key: string | undefined,
    signal: AbortSignal,
  ) => Promise<readonly string[]>
  readonly catalogDescriptors?: (
    endpoint: ProviderEndpoint,
    key: string | undefined,
    signal: AbortSignal,
  ) => Promise<readonly ModelDescriptor[]>
  readonly test?: (
    endpoint: ProviderEndpoint,
    key: string | undefined,
    model: string | undefined,
    signal: AbortSignal,
  ) => Promise<ProviderTestResponse>
  /** Chats that selected a removed model lose the selection (FR-065). `undefined` means every model of the provider. */
  readonly modelsRemoved?: (provider: string, models: readonly string[] | undefined) => Promise<void>
  /** Runs after each committed write of the provider table, before `modelsRemoved`. */
  readonly onProvidersChanged?: (version: number) => void
  /** Exact LAN hostnames or IP literals allowed for plain `http:` base URLs. */
  readonly readAllowedLocalHosts?: () => readonly string[]
  /** Runs once when the total number of selectable models goes from zero to at least one. */
  readonly onFirstModelAdded?: (selection: ModelSelection) => void
  /** Preferred utility model; attached to run settings when it is selectable on OpenCode. */
  readonly readUtilityModel?: () => ModelSelection | null | undefined
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

const apiVersionText = /^[A-Za-z0-9._-]{1,40}$/

function endpointFor(
  protocol: ProviderProtocol,
  baseUrl: string,
  apiVersion: string | undefined,
  allowedLocalHosts: readonly string[],
): ProviderEndpoint {
  if (!isProviderProtocol(protocol)) throw new ProviderError('INVALID_PROVIDER')
  if (!validBaseUrl(baseUrl, allowedLocalHosts)) throw new ProviderError('INVALID_PROVIDER', { field: 'baseUrl' })
  if (apiVersion !== undefined && !apiVersionText.test(apiVersion))
    throw new ProviderError('INVALID_PROVIDER', { field: 'apiVersion' })
  return { protocol, baseUrl, ...(apiVersion === undefined ? {} : { apiVersion }) }
}

function draftKey(value: string | undefined): string | undefined {
  if (value === undefined) return undefined
  const key = sanitizeKey(value)
  if (key === '') return undefined
  if (!keyText.test(key)) throw new ProviderError('INVALID_PROVIDER')
  return key
}

const providerId = /^[\w.-]{1,100}$/
const modelId = /^[\x21-\x7e]{1,200}$/
const keyText = /^[\x21-\x7e]{1,4096}$/
const keyEdges = /^[\s\u200B-\u200D\uFEFF]+|[\s\u200B-\u200D\uFEFF]+$/g

function sanitizeKey(value: string): string {
  return value.replace(keyEdges, '')
}

function parse(id: string, value: unknown, allowedLocalHosts: readonly string[]): ProviderInput {
  if (
    !record(value) ||
    Object.keys(value).some(
      key => !['displayName', 'protocol', 'baseUrl', 'apiVersion', 'models', 'key', 'new'].includes(key),
    ) ||
    !providerId.test(id) ||
    typeof value.displayName !== 'string' ||
    !value.displayName.trim() ||
    value.displayName.length > 100 ||
    !isProviderProtocol(value.protocol) ||
    typeof value.baseUrl !== 'string' ||
    (value.apiVersion !== undefined &&
      (typeof value.apiVersion !== 'string' || !apiVersionText.test(value.apiVersion))) ||
    !Array.isArray(value.models) ||
    value.models.length > 100 ||
    value.models.some(model => typeof model !== 'string' || !modelId.test(model)) ||
    new Set(value.models).size !== value.models.length ||
    (value.key !== undefined && typeof value.key !== 'string') ||
    (value.new !== undefined && typeof value.new !== 'boolean')
  )
    throw new ProviderError('INVALID_PROVIDER')
  let key: string | undefined
  if (typeof value.key === 'string') {
    key = sanitizeKey(value.key)
    if (key !== '' && !keyText.test(key)) throw new ProviderError('INVALID_PROVIDER')
  }
  if (!validBaseUrl(value.baseUrl, allowedLocalHosts)) throw new ProviderError('INVALID_PROVIDER', { field: 'baseUrl' })

  const protocol = value.protocol
  const models = value.models.map(model => String(model))
  if (protocol === 'gemini' && models.some(model => !/^[A-Za-z0-9._-]+$/.test(model)))
    throw new ProviderError('INVALID_PROVIDER', { field: 'models' })

  return {
    displayName: value.displayName.trim(),
    protocol,
    baseUrl: value.baseUrl,
    ...(typeof value.apiVersion === 'string' ? { apiVersion: value.apiVersion } : {}),
    models,
    ...(key !== undefined ? { key } : {}),
    isNew: value.new === true,
  }
}

/** Failed checks save nothing and say which kind of refusal it was; no provider text is passed on. */
function checkFailure(error: unknown): ProviderError {
  if (error instanceof ProviderCheckError) {
    if (error.code === 'INVALID_PROVIDER') return new ProviderError('INVALID_PROVIDER', { field: 'baseUrl' })
    if (error.code === 'PROVIDER_REFUSED_KEY') return new ProviderError('PROVIDER_KEY_REFUSED')
    if (error.code === 'PROVIDER_NO_ANSWER') return new ProviderError('PROVIDER_NO_ANSWER')
    if (error.code === 'PROVIDER_TLS') return new ProviderError('PROVIDER_NO_ANSWER', { reason: 'certificate' })
    if (error.code === 'PROVIDER_RATE_LIMIT')
      return new ProviderError('PROVIDER_CHECK_FAILED', { reason: 'rate-limit' })
    if (error.code === 'PROVIDER_HTTP')
      return new ProviderError('PROVIDER_CHECK_FAILED', { reason: `http-${error.status ?? 0}` })
    return new ProviderError('PROVIDER_CHECK_FAILED', { reason: 'protocol' })
  }
  return new ProviderError('PROVIDER_NO_ANSWER')
}

/**
 * Provider configurations and added models (BR-005, BR-008). SQLite keeps non-secret metadata and a credential
 * reference; the credential store keeps the key. Changes apply to requests that start later (FR-042).
 */
export class ProviderService {
  private readonly providers = new Map<string, SavedProvider>()
  /** Keys read for this Host process. Never returned to the browser, never persisted elsewhere. */
  private readonly keys = new Map<string, string>()
  private readonly deleted = new Set<string>()
  private mutation: Promise<void> = Promise.resolve()
  private readonly catalogAbort = new AbortController()

  constructor(
    private readonly store: SqliteProviderStore,
    private readonly credentials: CredentialStore,
    private readonly options: ProviderServiceOptions = {},
  ) {}

  async load(connections: readonly ProviderConnection[] = [], initial?: ModelSelection): Promise<void> {
    const reads: Promise<void>[] = []
    for (const row of this.store.rows()) {
      const id = String(row.id)
      const data: unknown = JSON.parse(String(row.payload))
      if (record(data) && data.deleted === true && Object.keys(data).length === 1) {
        this.deleted.add(id)
        continue
      }
      if (!record(data)) throw new ProviderError('SETTINGS_STORAGE')
      // Older files kept the protected key inside the provider row (B01). It moves to the credential store unchanged.
      let credentialRef = typeof data.credentialRef === 'string' ? data.credentialRef : undefined
      if (typeof data.encryptedKey === 'string' && this.credentials instanceof ProtectedFileCredentialStore) {
        credentialRef = await this.credentials.adopt(data.encryptedKey)
      }
      const connection = record(data.connection) ? data.connection : data
      const apiVersion =
        typeof data.apiVersion === 'string'
          ? data.apiVersion
          : typeof connection.apiVersion === 'string'
            ? connection.apiVersion
            : undefined
      const parsed = parse(
        id,
        {
          displayName: data.displayName,
          protocol: connection.protocol,
          baseUrl: connection.baseUrl,
          ...(apiVersion === undefined ? {} : { apiVersion }),
          models: data.models,
        },
        this.allowedLocalHosts(),
      )
      const saved: SavedProvider = {
        id,
        displayName: parsed.displayName,
        protocol: parsed.protocol,
        baseUrl: parsed.baseUrl,
        ...(parsed.apiVersion === undefined ? {} : { apiVersion: parsed.apiVersion }),
        models: parsed.models,
        ...(credentialRef ? { credentialRef } : {}),
      }
      if (typeof data.encryptedKey === 'string' || record(data.connection)) this.store.upgrade(this.row(saved))
      this.providers.set(id, saved)
      const reference = credentialRef
      if (reference)
        reads.push(
          this.credentials.read(reference).then(
            key => {
              this.keys.set(id, key)
            },
            () => {
              // Kept as saved: Settings shows the key is unavailable on this account and lets the user replace it.
            },
          ),
        )
    }
    await Promise.all(reads)
    // Explicit CLI bootstrap: saved Settings take precedence; a deleted configuration stays deleted.
    if (initial && !this.providers.has(initial.provider) && !this.deleted.has(initial.provider)) {
      const connection = connections.find(value => value.id === initial.provider)
      if (
        connection &&
        providerProtocols.includes(connection.protocol) &&
        validBaseUrl(connection.baseUrl, this.allowedLocalHosts()) &&
        (connection.apiVersion === undefined || apiVersionText.test(connection.apiVersion)) &&
        providerId.test(connection.id)
      ) {
        this.providers.set(connection.id, {
          id: connection.id,
          displayName: connection.id,
          protocol: connection.protocol,
          baseUrl: connection.baseUrl,
          ...(connection.apiVersion === undefined ? {} : { apiVersion: connection.apiVersion }),
          models: [initial.model],
          bootstrap: true,
        })
        const key = connection.apiKeyEnv ? process.env[connection.apiKeyEnv] : undefined
        if (key && keyText.test(key)) this.keys.set(connection.id, key)
      }
    }
  }

  providerSettings(): readonly ProviderSettings[] {
    return [...this.providers.values()].map(value => {
      const template = builtInProviders.find(provider => provider.id === value.id)
      const apiVersion = value.apiVersion ?? template?.apiVersion
      return {
        id: value.id,
        displayName: value.displayName,
        protocol: value.protocol,
        baseUrl: value.baseUrl,
        ...(apiVersion === undefined ? {} : { apiVersion }),
        ...(template ? { defaultBaseUrl: template.baseUrl } : {}),
        ...(template?.keyless === undefined ? {} : { keyless: template.keyless }),
        models: [...value.models],
        modelDescriptors: value.models.map(model => ({
          id: model,
          capabilities: resolveModelCapabilities(value.protocol, model),
        })),
        hasKey: !!value.credentialRef || this.keys.has(value.id),
        keyAvailable: this.keys.has(value.id),
        builtIn: !!template,
      }
    })
  }

  list(): readonly ProviderSettings[] {
    return this.providerSettings()
  }

  allowedLocalHosts(): readonly string[] {
    return this.options.readAllowedLocalHosts?.() ?? []
  }

  /** The current version of the provider configurations; `load` and a refused write keep it. */
  version(): number {
    return this.store.version()
  }

  get persistentKeys(): boolean {
    return this.credentials.persistent
  }

  get builtIns(): readonly ProviderTemplate[] {
    return builtInProviders
  }

  /** A selectable model is an added model of a saved provider configuration (BR-005 V-3). */
  selectable(selection: ModelSelection | undefined): boolean {
    return !!selection && !!this.providers.get(selection.provider)?.models.includes(selection.model)
  }

  /** Capture the settings of one request; later changes do not reach it (FR-042). */
  runSettings(selection: ModelSelection): ProviderRunSettings {
    const base = this.runSettingsFor(selection)
    const utility = this.options.readUtilityModel?.()
    if (!utility || (utility.runtimeId !== undefined && utility.runtimeId !== 'opencode') || !this.selectable(utility))
      return base
    try {
      return { ...base, utilityProvider: this.runSettingsFor(utility) }
    } catch (error) {
      if (error instanceof ProviderError) return base
      throw error
    }
  }

  private runSettingsFor(selection: ModelSelection): ProviderRunSettings {
    const saved = this.providers.get(selection.provider)
    if (!saved || !saved.models.includes(selection.model)) throw new ProviderError('MODEL_NOT_SELECTABLE')
    const key = this.keys.get(saved.id)
    if (saved.credentialRef && !key) throw new ProviderError('PROVIDER_KEY_UNAVAILABLE')
    return {
      provider: saved.id,
      protocol: saved.protocol,
      baseUrl: saved.baseUrl,
      model: selection.model,
      ...(saved.apiVersion === undefined ? {} : { apiVersion: saved.apiVersion }),
      ...(key ? { key } : {}),
      auth: { kind: 'api-key', ...(key ? { key } : {}) },
      ...(selection.reasoningEffort !== undefined ? { reasoningEffort: selection.reasoningEffort } : {}),
      capabilities: resolveModelCapabilities(saved.protocol, selection.model),
    }
  }

  resolve(selection: ModelSelection): ProviderRunSettings {
    return this.runSettings(selection)
  }

  save(id: string, value: unknown, expectedVersion: number): Promise<void> {
    return this.serialize(async () => {
      if (expectedVersion !== this.store.version()) throw new ProviderError('PROVIDERS_STALE')

      const input = parse(id, value, this.allowedLocalHosts())
      const previous = this.providers.get(id)
      const template = builtInProviders.find(provider => provider.id === id)
      // BR-008: one saved configuration per provider ID; built-in IDs are reserved even before they are saved.
      if (input.isNew && previous) throw new ProviderError('PROVIDER_ID_TAKEN', { provider: previous.displayName })
      if (template) {
        const allowedProtocols: readonly ProviderProtocol[] =
          template.id === 'openai' ? ['chat-completions', 'responses'] : [template.protocol]
        if (!allowedProtocols.includes(input.protocol))
          throw new ProviderError('PROVIDER_ID_TAKEN', { provider: template.displayName, builtIn: true })
      }
      if ([...this.providers.values()].some(other => other.id !== id && other.displayName === input.displayName))
        throw new ProviderError('PROVIDER_NAME_EXISTS')

      const hadKey = !!previous && (!!previous.credentialRef || this.keys.has(id))
      const endpointChanged = !!previous && previous.baseUrl !== input.baseUrl
      // A saved key is never sent to a new endpoint the user did not give a key for.
      if (endpointChanged && hadKey && (input.key === undefined || input.key === ''))
        throw new ProviderError('NEW_ENDPOINT_REQUIRES_KEY')
      const keylessTemplate = template?.keyless === true
      if (template && !keylessTemplate && input.key === '')
        throw new ProviderError('PROVIDER_KEY_REQUIRED', { missing: 'key' })

      const key = input.key === undefined ? this.keys.get(id) : input.key || undefined
      if (template && !keylessTemplate && !key) throw new ProviderError('PROVIDER_KEY_REQUIRED', { missing: 'key' })
      if (!key && input.protocol !== 'chat-completions')
        throw new ProviderError('PROVIDER_KEY_REQUIRED', { missing: 'key' })
      if (input.key && !this.credentials.persistent) throw new ProviderError('CREDENTIAL_STORE_UNAVAILABLE')

      const apiVersion =
        input.apiVersion ?? (input.protocol === 'azure' ? previous?.apiVersion : undefined) ?? template?.apiVersion
      if (this.options.check && (!previous || endpointChanged || input.key !== undefined)) {
        const endpoint: ProviderEndpoint = {
          protocol: input.protocol,
          baseUrl: input.baseUrl,
          ...(apiVersion === undefined ? {} : { apiVersion }),
        }
        try {
          await this.options.check(endpoint, key)
        } catch (error) {
          const missingCatalog =
            !template &&
            error instanceof ProviderCheckError &&
            error.code === 'PROVIDER_HTTP' &&
            (error.status === 404 || error.status === 405)
          if (!missingCatalog) throw checkFailure(error)
        }
      }

      let credentialRef = previous?.credentialRef
      let created: string | undefined

      if (input.key) {
        try {
          created = await this.credentials.save(input.key)
        } catch (error) {
          throw new ProviderError(error instanceof CredentialError ? error.code : 'CREDENTIAL_NOT_SAVED')
        }
        credentialRef = created
      } else if (input.key === '') credentialRef = undefined

      const saved: SavedProvider = {
        id,
        displayName: input.displayName,
        protocol: input.protocol,
        baseUrl: input.baseUrl,
        ...(apiVersion === undefined ? {} : { apiVersion }),
        models: input.models,
        ...(credentialRef ? { credentialRef } : {}),
      }
      const beforeModels = this.totalSelectableModels()
      let version: number

      try {
        version = this.store.put(this.row(saved))
      } catch {
        if (created) await this.credentials.remove(created).catch(() => {})
        throw new ProviderError('SETTINGS_STORAGE')
      }

      this.providers.set(id, saved)
      this.deleted.delete(id)
      if (input.key) this.keys.set(id, input.key)
      else if (input.key === '') this.keys.delete(id)
      const firstModel = input.models[0]
      if (beforeModels === 0 && firstModel !== undefined)
        this.options.onFirstModelAdded?.({
          runtimeId: 'opencode',
          provider: id,
          model: firstModel,
        })
      this.options.onProvidersChanged?.(version)
      if (previous?.credentialRef && previous.credentialRef !== credentialRef)
        await this.credentials.remove(previous.credentialRef).catch(() => {})
      const removed = previous?.models.filter(model => !input.models.includes(model)) ?? []
      if (removed.length) await this.options.modelsRemoved?.(id, removed)
    })
  }

  /** Deletes the configuration, its added models and its key from DeckAgent only (FR-063). */
  remove(id: string, expectedVersion: number): Promise<void> {
    return this.serialize(async () => {
      if (expectedVersion !== this.store.version()) throw new ProviderError('PROVIDERS_STALE')

      const previous = this.providers.get(id)
      if (!previous) throw new ProviderError('PROVIDER_NOT_FOUND')

      // A tombstone keeps a startup flag from bringing a deleted configuration back.
      const version = this.store.put({ id, payload: JSON.stringify({ deleted: true }) })
      this.providers.delete(id)
      this.deleted.add(id)
      this.keys.delete(id)
      this.options.onProvidersChanged?.(version)
      if (previous.credentialRef) await this.credentials.remove(previous.credentialRef).catch(() => {})
      await this.options.modelsRemoved?.(id, undefined)
    })
  }

  /** The provider's model catalog (FR-058). Changes no added model. */
  async catalog(id: string): Promise<readonly string[]> {
    const saved = this.providers.get(id)
    if (!saved) throw new ProviderError('PROVIDER_NOT_FOUND')
    if (!this.options.catalog) throw new ProviderError('CATALOG_UNAVAILABLE', { reason: 'no-answer' })

    const endpoint: ProviderEndpoint = {
      protocol: saved.protocol,
      baseUrl: saved.baseUrl,
      ...(saved.apiVersion === undefined ? {} : { apiVersion: saved.apiVersion }),
    }
    const key = this.keys.get(id)

    try {
      return await this.options.catalog(endpoint, key, this.catalogAbort.signal)
    } catch (error) {
      const reason =
        error instanceof ProviderCheckError
          ? error.code === 'PROVIDER_REFUSED_KEY'
            ? 'refused'
            : error.code === 'PROVIDER_NO_ANSWER' || error.code === 'PROVIDER_TLS'
              ? 'no-answer'
              : 'unusable'
          : 'no-answer'
      throw new ProviderError('CATALOG_UNAVAILABLE', { reason })
    }
  }

  /** Runs one minimal provider request for a saved provider or an unsaved draft. */
  async testConnection(request: ProviderTestRequest, signal?: AbortSignal): Promise<ProviderTestResponse> {
    const requestSignal = this.requestSignal(signal)
    const { endpoint, key } =
      'providerId' in request
        ? this.savedEndpoint(request.providerId)
        : {
            endpoint: endpointFor(request.protocol, request.baseUrl, request.apiVersion, this.allowedLocalHosts()),
            key: draftKey(request.key),
          }
    const execute =
      this.options.test ??
      ((
        target: ProviderEndpoint,
        targetKey: string | undefined,
        model: string | undefined,
        targetSignal: AbortSignal,
      ) => testProviderConnection(target, targetKey, model, targetSignal, this.allowedLocalHosts()))

    try {
      return await execute(endpoint, key, request.model, requestSignal)
    } catch (error) {
      if (error instanceof ProviderCheckError) throw checkFailure(error)
      throw error
    }
  }

  /** Lists model descriptors for a saved provider or an unsaved draft without saving anything. */
  async catalogDescriptors(request: ProviderCatalogRequest, signal?: AbortSignal): Promise<ProviderCatalogResponse> {
    const requestSignal = this.requestSignal(signal)
    const { endpoint, key } =
      'providerId' in request
        ? this.savedEndpoint(request.providerId)
        : {
            endpoint: endpointFor(request.protocol, request.baseUrl, request.apiVersion, this.allowedLocalHosts()),
            key: draftKey(request.key),
          }
    const load =
      this.options.catalogDescriptors ??
      ((target: ProviderEndpoint, targetKey: string | undefined, targetSignal: AbortSignal) =>
        listModelDescriptors(target, targetKey, { signal: targetSignal, timeoutMs: 30_000 }))

    try {
      return { models: await load(endpoint, key, requestSignal) }
    } catch (error) {
      if (error instanceof ProviderCheckError && error.code === 'INVALID_PROVIDER')
        throw new ProviderError('INVALID_PROVIDER', { field: 'baseUrl' })
      const reason =
        error instanceof ProviderCheckError
          ? error.code === 'PROVIDER_REFUSED_KEY'
            ? 'refused'
            : error.code === 'PROVIDER_NO_ANSWER' || error.code === 'PROVIDER_TLS'
              ? 'no-answer'
              : 'unusable'
          : 'no-answer'
      throw new ProviderError('CATALOG_UNAVAILABLE', { reason })
    }
  }

  async close(): Promise<void> {
    this.catalogAbort.abort()
    await this.mutation
    this.keys.clear()
  }

  private savedEndpoint(providerId: string): { readonly endpoint: ProviderEndpoint; readonly key: string | undefined } {
    const saved = this.providers.get(providerId)
    if (!saved) throw new ProviderError('PROVIDER_NOT_FOUND')
    const key = this.keys.get(saved.id)
    if (saved.credentialRef && !key) throw new ProviderError('PROVIDER_KEY_UNAVAILABLE')
    return {
      endpoint: {
        protocol: saved.protocol,
        baseUrl: saved.baseUrl,
        ...(saved.apiVersion === undefined ? {} : { apiVersion: saved.apiVersion }),
      },
      key,
    }
  }

  private totalSelectableModels(): number {
    let total = 0
    for (const provider of this.providers.values()) total += provider.models.length
    return total
  }

  private requestSignal(signal?: AbortSignal): AbortSignal {
    return signal ? AbortSignal.any([this.catalogAbort.signal, signal]) : this.catalogAbort.signal
  }

  private row(saved: SavedProvider): ProviderRow {
    const { id, bootstrap: _bootstrap, ...payload } = saved
    return { id, payload: JSON.stringify(payload) }
  }

  private serialize(operation: () => Promise<void>): Promise<void> {
    const work = this.mutation.then(operation)
    // The caller receives failure; the queue remains usable for the next settings change.
    this.mutation = work.catch(() => {})
    return work
  }
}
