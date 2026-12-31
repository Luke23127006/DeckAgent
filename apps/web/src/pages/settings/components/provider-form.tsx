import { ChevronRight, CircleAlert, Plus, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useEffect, useLayoutEffect, useState } from 'react'
import type {
  ModelDescriptor,
  ProviderCatalogRequest,
  ProviderSettings,
  ProviderTemplate,
  ProviderTestRequest,
  ProviderTestResponse,
} from '@deckagent/host-contracts'
import { providerProtocols } from '@deckagent/host-contracts'
import { Button } from '../../../components/ui/button.tsx'
import { useConfirmDialog } from '../../../contexts/confirm-dialog-context.tsx'
import {
  settingsError,
  settingsErrorDetail,
  useDraftProviderCatalog,
  useProviderConnectionTest,
  useProviderMutation,
} from '../../../hooks/use-settings.ts'
import { modelPickerText, providerTestText, settingsErrorText, settingsText as text } from '../../../text.ts'

/** The state of a key: available, saved but not usable, or not set. */
export type KeyState = 'ok' | 'bad' | 'none'

/** The state of a key as a drawn mark. A label beside it always says the state, so the mark is not colour alone. */
export function KeyMark({ state }: { state: KeyState }) {
  return <span className="key-mark" data-key={state} aria-hidden />
}

/** The state of the key of a saved provider and its label. */
export function providerKey(provider: ProviderSettings): { state: KeyState; label: string } {
  if (provider.keyAvailable) return { state: 'ok', label: text.keyAvailable }
  if (provider.hasKey) return { state: 'bad', label: text.keyUnavailable }
  return { state: 'none', label: text.noKey }
}

/** The errors that belong to the key field. The form shows them under the field, not in the footer. */
const keyErrors = new Set([
  'PROVIDER_KEY_REFUSED',
  'PROVIDER_KEY_REQUIRED',
  'NEW_ENDPOINT_REQUIRES_KEY',
  'PROVIDER_KEY_UNAVAILABLE',
])

const keyEdges = /^[\s\u200B-\u200D\uFEFF]+|[\s\u200B-\u200D\uFEFF]+$/g

/** Removes pasted whitespace and zero-width characters around an API key. */
function sanitizeKey(value: string): string {
  return value.replace(keyEdges, '')
}

/** The model IDs without blanks and without repeats, in the order of entry. */
function uniqueModels(models: readonly string[]): string[] {
  return [...new Set(models.map(model => model.trim()).filter(Boolean))]
}

const builtInDefaultBaseUrls: Readonly<Record<string, string>> = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  google: 'https://generativelanguage.googleapis.com/v1beta',
  deepseek: 'https://api.deepseek.com',
  openrouter: 'https://openrouter.ai/api/v1',
  azure: 'https://your-resource.openai.azure.com/openai',
  ollama: 'http://127.0.0.1:11434/v1',
  lmstudio: 'http://127.0.0.1:1234/v1',
  vllm: 'http://127.0.0.1:8000/v1',
  xai: 'https://api.x.ai/v1',
  mistral: 'https://api.mistral.ai/v1',
  groq: 'https://api.groq.com/openai/v1',
}

/** Whether a catalog entry matches the typed filter by ID or label. */
function matchesCatalogFilter(model: ModelDescriptor, query: string): boolean {
  if (!query) return true
  return model.id.toLowerCase().includes(query) || (model.label?.toLowerCase().includes(query) ?? false)
}

function CatalogCapabilities({ descriptor }: { readonly descriptor: ModelDescriptor }) {
  const capabilities = descriptor.capabilities
  if (!capabilities) return null
  const badges: string[] = []
  if (capabilities.contextWindow !== undefined)
    badges.push(modelPickerText.capabilities.context(capabilities.contextWindow))
  if (capabilities.supportsVision === true) badges.push(modelPickerText.capabilities.vision)
  if (capabilities.supportsReasoning === true) badges.push(modelPickerText.capabilities.reasoning)
  if (!badges.length) return null
  return (
    <span className="ml-1 inline-flex flex-wrap items-center gap-1">
      {badges.map(badge => (
        <span
          key={badge}
          className="rounded-full border border-border bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
        >
          {badge}
        </span>
      ))}
    </span>
  )
}

export function ProviderForm({
  saved,
  template,
  version,
  notes,
  onDirty,
  onBusy,
  onRemoved,
  onSaved,
  onStale,
}: {
  saved: ProviderSettings | undefined
  template: ProviderTemplate | undefined
  version: number
  /** The notes of the settings, under the title. */
  notes?: ReactNode
  onDirty: (value: boolean) => void
  onBusy: (value: boolean) => void
  onRemoved: () => void
  onSaved: (id: string) => void
  onStale: () => void
}) {
  const initialProtocol = saved?.protocol ?? template?.protocol ?? 'chat-completions'
  const initialApiVersion =
    saved?.apiVersion ?? template?.apiVersion ?? (initialProtocol === 'azure' ? text.apiVersionDefault : '')
  const [id, setId] = useState(saved?.id ?? template?.id ?? '')
  const [name, setName] = useState(saved?.displayName ?? template?.displayName ?? '')
  const [protocol, setProtocol] = useState(initialProtocol)
  const [url, setUrl] = useState(saved?.baseUrl ?? template?.baseUrl ?? '')
  const [apiVersion, setApiVersion] = useState(initialApiVersion)
  const [key, setKey] = useState('')
  const [removeKey, setRemoveKey] = useState(false)
  const [models, setModels] = useState<string[]>(() => [...(saved?.models ?? [])])
  const [typed, setTyped] = useState('')
  const [catalogSearch, setCatalogSearch] = useState('')
  const [connectionOpen, setConnectionOpen] = useState(initialProtocol === 'azure')
  const [testResult, setTestResult] = useState<ProviderTestResponse | null>(null)
  const [baselineVersion] = useState(version)
  const [failure, setFailure] = useState<unknown>(null)
  const { confirm } = useConfirmDialog()
  const mutation = useProviderMutation()
  const catalog = useDraftProviderCatalog()
  const test = useProviderConnectionTest()
  const busy = mutation.isPending || catalog.isPending || test.isPending
  // A new provider of a custom API shows its connection at once; the other providers keep it in a disclosure.
  const newCustom = !saved && !template
  const defaultBaseUrl =
    saved?.defaultBaseUrl ??
    template?.baseUrl ??
    (saved?.builtIn === true ? builtInDefaultBaseUrls[saved.id] : undefined)
  const isOpenAi = (saved?.builtIn === true && saved.id === 'openai') || template?.id === 'openai'
  const protocolLocked = saved ? !(saved.builtIn && saved.id === 'openai') : !!template && template.id !== 'openai'
  const protocolChoices = isOpenAi
    ? providerProtocols.filter(item => item === 'chat-completions' || item === 'responses')
    : providerProtocols
  const dirty =
    name !== (saved?.displayName ?? template?.displayName ?? '') ||
    url !== (saved?.baseUrl ?? template?.baseUrl ?? '') ||
    id !== (saved?.id ?? template?.id ?? '') ||
    protocol !== (saved?.protocol ?? template?.protocol ?? 'chat-completions') ||
    apiVersion !== (saved?.apiVersion ?? template?.apiVersion ?? '') ||
    models.join('\n') !== (saved?.models.join('\n') ?? '') ||
    typed.trim() !== '' ||
    key !== '' ||
    removeKey

  useEffect(() => {
    onBusy(busy)
    return () => onBusy(false)
  }, [busy, onBusy])

  useLayoutEffect(() => {
    onDirty(dirty)
  }, [dirty, onDirty])

  const error = failure ?? catalog.error
  const detail = error ? settingsErrorDetail(error) : {}
  const code = error ? settingsError(error) : undefined
  const keyError = code && keyErrors.has(code) ? code : undefined
  const formError = code && !keyError ? code : undefined
  const keyHelp = saved ? text.keyHelp : undefined
  const catalogModels = catalog.data?.models ?? []
  const catalogQuery = catalogSearch.trim().toLowerCase()
  const visibleCatalog = catalogModels.filter(
    model => !models.includes(model.id) && matchesCatalogFilter(model, catalogQuery),
  )
  const hasUrl = url.trim().length > 0

  function clearChecks(clearCatalog: boolean) {
    if (testResult !== null || test.error) {
      setTestResult(null)
      test.reset()
    }
    if (clearCatalog && (catalog.data || catalog.error)) {
      catalog.reset()
      setCatalogSearch('')
    }
  }

  function addTyped() {
    if (!typed.trim()) return
    setModels(current => uniqueModels([...current, typed]))
    setTyped('')
    clearChecks(false)
  }

  function fail(cause: unknown) {
    setFailure(cause)
    if (settingsError(cause) === 'PROVIDERS_STALE') onStale()
  }

  async function removeProvider() {
    if (!saved) return
    const ok = await confirm({
      title: text.confirmRemoveTitle,
      description: text.confirmRemoveDescription,
      confirmLabel: text.confirmRemoveLabel,
      destructive: true,
    })
    if (!ok) return
    mutation.mutate(
      { id: saved.id, expectedVersion: baselineVersion },
      { onSuccess: onRemoved, onError: fail, onSettled: () => mutation.reset() },
    )
  }

  function azureVersion(): string | undefined {
    if (protocol !== 'azure') return undefined
    return apiVersion.trim() || text.apiVersionDefault
  }

  function loadCatalog() {
    if (busy || !hasUrl) return
    const inlineKey = sanitizeKey(key)
    const version = azureVersion()
    const request: ProviderCatalogRequest =
      saved && !dirty
        ? { providerId: saved.id }
        : {
            protocol,
            baseUrl: url.trim(),
            ...(version === undefined ? {} : { apiVersion: version }),
            ...(inlineKey ? { key: inlineKey } : {}),
          }
    setFailure(null)
    setTestResult(null)
    setCatalogSearch('')
    catalog.reset()
    catalog.mutate(request)
  }

  function testConnection() {
    if (busy || !hasUrl) return
    const firstModel = uniqueModels([...models, typed])[0]
    const inlineKey = sanitizeKey(key)
    const version = azureVersion()
    const request: ProviderTestRequest =
      saved && !dirty
        ? { providerId: saved.id, ...(firstModel ? { model: firstModel } : {}) }
        : {
            protocol,
            baseUrl: url.trim(),
            ...(version === undefined ? {} : { apiVersion: version }),
            ...(inlineKey ? { key: inlineKey } : {}),
            ...(firstModel ? { model: firstModel } : {}),
          }
    setFailure(null)
    setTestResult(null)
    test.reset()
    test.mutate(request, { onSuccess: result => setTestResult(result) })
  }

  const connection = (
    <div className="settings-fields">
      <label className="settings-field">
        <span className="settings-label">{text.providerId}</span>
        <input
          aria-label={text.providerId}
          className="settings-mono"
          required
          maxLength={100}
          pattern="[A-Za-z0-9_.\-]+"
          disabled={!!saved || !!template}
          value={id}
          onChange={event => setId(event.target.value)}
        />
      </label>
      <div className="settings-pair">
        <label className="settings-field">
          <span className="settings-label">{text.protocol}</span>
          <select
            disabled={protocolLocked}
            value={protocol}
            onChange={event => {
              const next = providerProtocols.find(item => item === event.target.value)
              if (next) {
                setProtocol(next)
                if (next === 'azure' && !apiVersion.trim()) setApiVersion(text.apiVersionDefault)
                clearChecks(true)
              }
            }}
          >
            {protocolChoices.map(value => (
              <option key={value} value={value}>
                {text.protocols[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="settings-field">
          <span className="settings-label">{text.url}</span>
          <input
            aria-label={text.url}
            className="settings-mono"
            type="url"
            required
            value={url}
            onChange={event => {
              setUrl(event.target.value)
              clearChecks(true)
            }}
          />
          {defaultBaseUrl !== undefined && url !== defaultBaseUrl && (
            <div>
              <Button
                type="button"
                variant="ghost"
                size="compact"
                onClick={() => {
                  setUrl(defaultBaseUrl)
                  clearChecks(true)
                }}
              >
                {text.resetDefault}
              </Button>
            </div>
          )}
        </label>
      </div>
      {protocol === 'azure' && (
        <label className="settings-field">
          <span className="settings-label">{text.apiVersion}</span>
          <input
            aria-label={text.apiVersion}
            className="settings-mono"
            maxLength={40}
            required
            value={apiVersion}
            onChange={event => {
              setApiVersion(event.target.value)
              clearChecks(true)
            }}
          />
        </label>
      )}
    </div>
  )

  return (
    <form
      className="settings-form"
      onChange={() => {
        onDirty(true)
        clearChecks(false)
      }}
      // A field that the browser refuses can be in the closed Connection disclosure. Open it so the field shows.
      onInvalidCapture={event => {
        const disclosure = event.target instanceof Element ? event.target.closest('details') : null
        if (disclosure) disclosure.open = true
      }}
      onSubmit={event => {
        event.preventDefault()
        if (busy) return

        const credential = sanitizeKey(key)
        const list = uniqueModels([...models, typed])
        const version = azureVersion()
        setModels(list)
        setTyped('')
        setFailure(null)
        setTestResult(null)
        test.reset()

        mutation.mutate(
          {
            id,
            expectedVersion: baselineVersion,
            provider: {
              displayName: name,
              protocol,
              baseUrl: url,
              ...(version === undefined ? {} : { apiVersion: version }),
              models: list,
              ...(removeKey ? { key: '' } : credential ? { key: credential } : {}),
              ...(saved ? {} : { new: true }),
            },
          },
          {
            onSuccess: () => {
              // Keep the key in the field while a failed save can still be corrected and sent again.
              setKey('')
              onSaved(id)
            },
            onError: fail,
            onSettled: () => mutation.reset(),
          },
        )
      }}
    >
      <fieldset disabled={busy}>
        <div className="settings-scroll">
          <div className="settings-content">
            <div className="settings-title">
              <h3>{saved?.displayName ?? template?.displayName ?? text.custom}</h3>
              {saved && (
                <p className="settings-state">
                  <KeyMark state={providerKey(saved).state} />
                  {providerKey(saved).label}
                </p>
              )}
            </div>
            {notes}
            <label className="settings-field">
              <span className="settings-label">{text.name}</span>
              <input
                aria-label={text.name}
                required
                maxLength={100}
                value={name}
                onChange={event => setName(event.target.value)}
              />
            </label>
            {newCustom && connection}
            <div className="settings-field">
              <label className="settings-label" htmlFor="provider-key">
                {text.key}
              </label>
              <input
                id="provider-key"
                type="password"
                autoComplete="new-password"
                maxLength={4096}
                required={!!template?.needs.includes('key') && !saved?.keyAvailable}
                aria-invalid={!!keyError}
                aria-describedby={keyError ? 'provider-key-error' : keyHelp ? 'provider-key-help' : undefined}
                value={key}
                onChange={event => {
                  setKey(event.target.value)
                  clearChecks(true)
                }}
              />
              {keyError ? (
                <p className="settings-error" id="provider-key-error" role="alert">
                  <CircleAlert size={14} strokeWidth={1.5} aria-hidden />
                  {settingsErrorText(keyError, detail)}
                </p>
              ) : (
                keyHelp && (
                  <p className="settings-help" id="provider-key-help">
                    {keyHelp}
                  </p>
                )
              )}
            </div>
            {!template && saved?.hasKey && (
              <label className="settings-check">
                <input type="checkbox" checked={removeKey} onChange={event => setRemoveKey(event.target.checked)} />
                {text.removeKey}
              </label>
            )}
            <div className="settings-field">
              <div className="settings-label-row">
                <span className="settings-label">{text.models}</span>
                <button
                  type="button"
                  className="settings-link"
                  disabled={!hasUrl}
                  title={hasUrl ? undefined : text.catalogNeedsUrl}
                  onClick={loadCatalog}
                >
                  {text.catalog}
                </button>
              </div>
              <ul className="model-chips" aria-label={text.modelList}>
                {models.map(model => (
                  <li className="model-chip" key={model}>
                    <span>{model}</span>
                    <button
                      type="button"
                      aria-label={text.removeModel(model)}
                      title={text.removeModel(model)}
                      onClick={() => {
                        setModels(current => current.filter(item => item !== model))
                        clearChecks(false)
                      }}
                    >
                      <X size={12} strokeWidth={1.5} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="settings-inline">
                <input
                  aria-label={text.models}
                  className="settings-mono"
                  placeholder={text.models}
                  value={typed}
                  onChange={event => setTyped(event.target.value)}
                  onKeyDown={event => {
                    if (event.key !== 'Enter') return
                    event.preventDefault()
                    addTyped()
                  }}
                />
                <button type="button" className="settings-button" onClick={addTyped}>
                  {text.addModel}
                </button>
              </div>
              <div className="settings-inline">
                <Button
                  type="button"
                  variant="default"
                  size="compact"
                  disabled={!hasUrl}
                  title={hasUrl ? undefined : text.testNeedsUrl}
                  onClick={testConnection}
                >
                  {text.testConnection}
                </Button>
                {testResult &&
                  (testResult.ok ? (
                    <p className="settings-help" role="status">
                      {providerTestText.connected(testResult.latencyMs)}
                    </p>
                  ) : (
                    <p className="settings-error" role="alert">
                      <CircleAlert size={14} strokeWidth={1.5} aria-hidden />
                      <span>
                        {providerTestText.failed(providerTestText.kinds[testResult.kind], testResult.latencyMs)}
                        {testResult.detail && (
                          <>
                            <br />
                            {providerTestText.detail(testResult.detail)}
                          </>
                        )}
                      </span>
                    </p>
                  ))}
                {test.error && (
                  <p className="settings-error" role="alert">
                    <CircleAlert size={14} strokeWidth={1.5} aria-hidden />
                    {settingsErrorText(settingsError(test.error), settingsErrorDetail(test.error))}
                  </p>
                )}
              </div>
              {catalog.data && (
                <div className="model-catalog">
                  <p className="settings-help">{text.catalogHelp}</p>
                  <input
                    type="search"
                    aria-label={text.catalogSearch}
                    placeholder={text.catalogSearch}
                    value={catalogSearch}
                    onChange={event => setCatalogSearch(event.target.value)}
                  />
                  <div className="model-chips">
                    {visibleCatalog.map(model => (
                      <button
                        type="button"
                        key={model.id}
                        title={model.id}
                        onClick={() => setModels(current => uniqueModels([...current, model.id]))}
                      >
                        <Plus size={12} strokeWidth={1.5} aria-hidden />
                        <span>{model.id}</span>
                        {model.label && model.label !== model.id && <span>{model.label}</span>}
                        <CatalogCapabilities descriptor={model} />
                      </button>
                    ))}
                  </div>
                  {!visibleCatalog.length && <p className="settings-help">{text.catalogEmpty}</p>}
                </div>
              )}
            </div>
            {!newCustom && (
              <details
                className="settings-connection"
                open={connectionOpen}
                onToggle={event => setConnectionOpen(event.currentTarget.open)}
              >
                <summary>
                  <ChevronRight size={16} strokeWidth={1.5} aria-hidden />
                  {text.connection}
                  <small>{url}</small>
                </summary>
                {connection}
              </details>
            )}
          </div>
        </div>
        <footer className="settings-footer">
          {saved && (
            <button type="button" className="settings-button settings-danger" onClick={() => void removeProvider()}>
              {text.remove}
            </button>
          )}
          {formError ? (
            <p role="alert">{settingsErrorText(formError, detail)}</p>
          ) : (
            <span className="settings-spacer" />
          )}
          <button type="submit" className="settings-button settings-primary">
            {text.save}
          </button>
        </footer>
      </fieldset>
    </form>
  )
}
