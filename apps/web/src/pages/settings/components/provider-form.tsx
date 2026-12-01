import { ChevronRight, CircleAlert, Plus, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useEffect, useLayoutEffect, useState } from 'react'
import type { ProviderSettings, ProviderTemplate } from '@deckagent/host-contracts'
import { providerProtocols } from '@deckagent/host-contracts'
import { useProviderCatalog, useProviderMutation, settingsError } from '../../../hooks/use-settings.ts'
import { settingsText as text, errorText } from '../../../text.ts'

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

/** The model IDs without blanks and without repeats, in the order of entry. */
function uniqueModels(models: readonly string[]): string[] {
  return [...new Set(models.map(model => model.trim()).filter(Boolean))]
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
  const [id, setId] = useState(saved?.id ?? template?.id ?? '')
  const [name, setName] = useState(saved?.displayName ?? template?.displayName ?? '')
  const [protocol, setProtocol] = useState(saved?.protocol ?? template?.protocol ?? 'chat-completions')
  const [url, setUrl] = useState(saved?.baseUrl ?? template?.baseUrl ?? '')
  const [key, setKey] = useState('')
  const [removeKey, setRemoveKey] = useState(false)
  const [models, setModels] = useState<string[]>(() => [...(saved?.models ?? [])])
  const [typed, setTyped] = useState('')
  const [baselineVersion] = useState(version)
  const [failure, setFailure] = useState<unknown>(null)
  const mutation = useProviderMutation()
  const catalog = useProviderCatalog()
  const busy = mutation.isPending || catalog.isPending
  // A new provider of a custom API shows its connection at once; the other providers keep it in a disclosure.
  const newCustom = !saved && !template

  useEffect(() => {
    onBusy(busy)
    return () => onBusy(false)
  }, [busy, onBusy])

  useLayoutEffect(() => {
    const changed =
      name !== (saved?.displayName ?? template?.displayName ?? '') ||
      url !== (saved?.baseUrl ?? template?.baseUrl ?? '') ||
      id !== (saved?.id ?? template?.id ?? '') ||
      protocol !== (saved?.protocol ?? template?.protocol ?? 'chat-completions') ||
      models.join('\n') !== (saved?.models.join('\n') ?? '') ||
      typed.trim() !== '' ||
      key !== '' ||
      removeKey
    onDirty(changed)
  }, [id, name, protocol, url, models, typed, key, removeKey, saved, template, onDirty])

  const error = failure ?? catalog.error
  const code = error ? settingsError(error) : undefined
  const keyError = code && keyErrors.has(code) ? code : undefined
  const formError = code && !keyError ? code : undefined
  const keyHelp = saved ? text.keyHelp : undefined

  function addTyped() {
    if (!typed.trim()) return
    setModels(current => uniqueModels([...current, typed]))
    setTyped('')
  }

  function fail(cause: unknown) {
    setFailure(cause)
    if (settingsError(cause) === 'PROVIDERS_STALE') onStale()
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
            disabled={!!saved || !!template}
            value={protocol}
            onChange={event => {
              const next = providerProtocols.find(item => item === event.target.value)
              if (next) setProtocol(next)
            }}
          >
            {providerProtocols.map(value => (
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
            disabled={!!template}
            value={url}
            onChange={event => setUrl(event.target.value)}
          />
        </label>
      </div>
    </div>
  )

  return (
    <form
      className="settings-form"
      onChange={() => onDirty(true)}
      // A field that the browser refuses can be in the closed Connection disclosure. Open it so the field shows.
      onInvalidCapture={event => {
        const disclosure = event.target instanceof Element ? event.target.closest('details') : null
        if (disclosure) disclosure.open = true
      }}
      onSubmit={event => {
        event.preventDefault()
        if (busy) return

        const credential = key
        const list = uniqueModels([...models, typed])
        setKey('')
        setModels(list)
        setTyped('')
        setFailure(null)

        mutation.mutate(
          {
            id,
            expectedVersion: baselineVersion,
            provider: {
              displayName: name,
              protocol,
              baseUrl: url,
              models: list,
              ...(removeKey ? { key: '' } : credential ? { key: credential } : {}),
              ...(saved ? {} : { new: true }),
            },
          },
          { onSuccess: () => onSaved(id), onError: fail, onSettled: () => mutation.reset() },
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
                onChange={event => setKey(event.target.value)}
              />
              {keyError ? (
                <p className="settings-error" id="provider-key-error" role="alert">
                  <CircleAlert size={14} strokeWidth={1.5} aria-hidden />
                  {keyError === 'PROVIDER_KEY_REFUSED'
                    ? `${errorText[keyError]}. ${text.keyRetry}`
                    : errorText[keyError]}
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
                  disabled={!saved}
                  title={saved ? undefined : text.saveFirst}
                  onClick={() => catalog.mutate(id)}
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
                      onClick={() => setModels(current => current.filter(item => item !== model))}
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
              {catalog.data && (
                <div className="model-catalog">
                  <p className="settings-help">{text.catalogHelp}</p>
                  <div className="model-chips">
                    {catalog.data
                      .filter(model => !models.includes(model))
                      .map(model => (
                        <button
                          type="button"
                          key={model}
                          onClick={() => setModels(current => uniqueModels([...current, model]))}
                        >
                          <Plus size={12} strokeWidth={1.5} aria-hidden />
                          {model}
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </div>
            {!newCustom && (
              <details className="settings-connection">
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
            <button
              type="button"
              className="settings-button settings-danger"
              onClick={() => {
                if (window.confirm(text.confirmRemove))
                  mutation.mutate(
                    { id: saved.id, expectedVersion: baselineVersion },
                    { onSuccess: onRemoved, onError: fail, onSettled: () => mutation.reset() },
                  )
              }}
            >
              {text.remove}
            </button>
          )}
          {formError ? <p role="alert">{errorText[formError]}</p> : <span className="settings-spacer" />}
          <button type="submit" className="settings-button settings-primary">
            {text.save}
          </button>
        </footer>
      </fieldset>
    </form>
  )
}
