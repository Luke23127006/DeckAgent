import type { SearchProviderKind, WebSettings } from '@deckagent/host-contracts'
import { searchProviderKinds } from '@deckagent/host-contracts'
import { Check, CircleAlert } from 'lucide-react'
import { useEffect, useLayoutEffect, useState } from 'react'
import { Button } from '../../../components/ui/button.tsx'
import { useConfirmDialog } from '../../../contexts/confirm-dialog-context.tsx'
import { researchErrorCode, useResearchActions, useTestResearch } from '../../../hooks/use-research.ts'
import type { ResearchSaveInput, ResearchTestResult } from '../../../hooks/use-research.ts'
import { researchText, searchProviderText } from '../../../text.ts'
import { KeyMark } from './provider-form.tsx'

/** The state of the search provider key, as the list of the settings shows it. */
export function researchStatus(research: WebSettings['research']): string {
  if (!research?.configured) return researchText.notConfigured
  return research.environmentKey ? researchText.environmentKey : researchText.savedKey
}

function providerName(provider: SearchProviderKind): string {
  return searchProviderText.providers[provider] ?? provider
}

function providerHeading(provider: SearchProviderKind): string {
  return provider === 'tavily' ? researchText.heading : `Public sources - ${providerName(provider)}`
}

/**
 * The search provider configuration of public sources: a provider selector, the key or Base URL fields, the free
 * plan choice for Tavily, Save, Remove and a Test search button. DeckAgent never shows a saved key again.
 */
export function ResearchForm({
  research,
  version,
  onDirty,
  onBusy,
}: {
  research: WebSettings['research']
  /** The version of the preferences when the form opened; a change in a different place makes a save stale. */
  version: number
  onDirty: (value: boolean) => void
  onBusy: (value: boolean) => void
}) {
  const initialProvider: SearchProviderKind =
    research?.provider !== undefined && searchProviderKinds.includes(research.provider) ? research.provider : 'tavily'
  const savedBaseUrl = initialProvider === 'searxng' ? (research?.baseUrl ?? '') : ''
  const initialFreeOnly = initialProvider === 'tavily' && research?.configured === true && research.freeOnly === true
  const [provider, setProvider] = useState<SearchProviderKind>(initialProvider)
  const [key, setKey] = useState('')
  const [baseUrl, setBaseUrl] = useState(savedBaseUrl)
  const [freeOnly, setFreeOnly] = useState(initialFreeOnly)
  const [baseline, setBaseline] = useState(version)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState(false)
  const [outcome, setOutcome] = useState<ResearchTestResult | undefined>()
  const [testFailedText, setTestFailedText] = useState('')
  const { confirm } = useConfirmDialog()
  const actions = useResearchActions()
  const test = useTestResearch()
  const configured = research?.configured === true
  const heading = providerHeading(provider)
  const currentProviderName = providerName(provider)
  const dirty = key !== '' || baseUrl !== savedBaseUrl || provider !== initialProvider || freeOnly !== initialFreeOnly

  useEffect(() => {
    onBusy(busy)
    return () => onBusy(false)
  }, [busy, onBusy])

  useLayoutEffect(() => {
    onDirty(dirty)
  }, [dirty, onDirty])

  const perform = async (work: () => Promise<string>) => {
    if (busy) return
    setBusy(true)
    try {
      const done = await work()
      setKey('')
      await actions.refresh()
      setBaseline(actions.preferencesVersion())
      setFailed(false)
      setStatus(done)
    } catch (error) {
      const code = researchErrorCode(error)
      if (code === 'PREFERENCES_STALE') {
        await actions.refresh().catch(() => {})
        setBaseline(actions.preferencesVersion())
      }
      setFailed(true)
      setStatus(researchText.errors[code] ?? researchText.failed)
    } finally {
      setBusy(false)
    }
  }

  function saveValue(): ResearchSaveInput {
    const trimmedKey = key.trim()
    if (provider === 'tavily')
      return {
        ...(trimmedKey ? { key: trimmedKey } : {}),
        ...(freeOnly || initialFreeOnly ? { freeOnly } : {}),
      }
    if (provider === 'searxng')
      return {
        provider: 'searxng',
        baseUrl: baseUrl.trim(),
        ...(trimmedKey ? { key: trimmedKey } : {}),
      }
    return { provider, ...(trimmedKey ? { key: trimmedKey } : {}) }
  }

  function saveSuccessText(): string {
    return provider === 'tavily' ? researchText.saved : searchProviderText.saved(currentProviderName)
  }

  function testValue(): ResearchSaveInput | undefined {
    const trimmedKey = key.trim()
    if (provider === 'tavily') {
      if (!trimmedKey) {
        if (research?.environmentKey === true)
          return { useEnvironment: true, ...(freeOnly || initialFreeOnly ? { freeOnly } : {}) }
        return undefined
      }
      return { key: trimmedKey, ...(freeOnly || initialFreeOnly ? { freeOnly } : {}) }
    }
    if (provider === 'searxng') {
      if (!baseUrl.trim()) return undefined
      return {
        provider: 'searxng',
        baseUrl: baseUrl.trim(),
        ...(trimmedKey ? { key: trimmedKey } : {}),
      }
    }
    if (!trimmedKey) return undefined
    return { provider, key: trimmedKey }
  }

  function testSearch() {
    if (busy || test.isPending) return
    const value = testValue()
    setOutcome(undefined)
    setTestFailedText('')
    if (!value) {
      setTestFailedText(searchProviderText.testRequiresConfig)
      return
    }
    test.mutate(value, {
      onSuccess: result => {
        if (!result.ok) {
          const code = result.errorCode ?? ''
          setTestFailedText(researchText.errors[code] ?? searchProviderText.testFailedFallback)
        }
        setOutcome(result)
      },
      onError: error => {
        const code = researchErrorCode(error)
        setTestFailedText(researchText.errors[code] ?? researchText.failed)
        setOutcome({ ok: false, latencyMs: 0 })
      },
    })
  }

  async function removeResearch() {
    const ok = await confirm({
      title: researchText.removeTitle,
      description: researchText.removeDescription,
      confirmLabel: researchText.removeConfirmLabel,
      destructive: true,
    })
    if (!ok) return
    await perform(async () => {
      await actions.remove(baseline)
      return researchText.removed
    })
  }

  const activeTest = test.isPending ? undefined : outcome

  return (
    <form
      className="settings-form research-settings"
      aria-label={heading}
      onSubmit={event => {
        event.preventDefault()
        void perform(async () => {
          await actions.save(saveValue(), baseline)
          return saveSuccessText()
        })
      }}
    >
      <fieldset disabled={busy}>
        <div className="settings-scroll">
          <div className="settings-content">
            <div className="settings-title">
              <h3>{heading}</h3>
              <p className="settings-state" data-research-status>
                <KeyMark state={configured ? 'ok' : 'none'} />
                {researchStatus(research)}
              </p>
            </div>
            <label className="settings-field">
              <span className="settings-label">{searchProviderText.providerLabel}</span>
              <select
                aria-label={searchProviderText.providerLabel}
                value={provider}
                onChange={event => {
                  const next = searchProviderKinds.find(item => item === event.target.value)
                  if (!next) return
                  setProvider(next)
                  setKey('')
                  setStatus('')
                  setFailed(false)
                  setOutcome(undefined)
                  setTestFailedText('')
                }}
              >
                {searchProviderKinds.map(kind => (
                  <option key={kind} value={kind}>
                    {providerName(kind)}
                  </option>
                ))}
              </select>
            </label>
            {provider === 'tavily' ? (
              <>
                <p className="settings-note">{researchText.intro}</p>
                <label className="settings-check">
                  <input type="checkbox" checked={freeOnly} onChange={event => setFreeOnly(event.target.checked)} />
                  <span>{searchProviderText.freeOnly}</span>
                </label>
                <p className="settings-help">{searchProviderText.freeOnlyHelp}</p>
              </>
            ) : provider === 'searxng' ? (
              <>
                <p className="settings-note">{searchProviderText.searxngHelp}</p>
                <label className="settings-field">
                  <span className="settings-label">{searchProviderText.baseUrl}</span>
                  <input
                    aria-label={searchProviderText.baseUrl}
                    type="url"
                    required
                    placeholder={searchProviderText.baseUrlPlaceholder}
                    value={baseUrl}
                    onChange={event => setBaseUrl(event.target.value)}
                  />
                </label>
              </>
            ) : (
              <p className="settings-note">{researchText.openNote}</p>
            )}
            <div className="settings-field">
              <label className="settings-label" htmlFor="research-key">
                {searchProviderText.keyLabels[provider] ?? researchText.key}
              </label>
              <input
                id="research-key"
                type="password"
                autoComplete="new-password"
                maxLength={4096}
                required={provider !== 'searxng'}
                aria-describedby="research-key-help"
                value={key}
                onChange={event => setKey(event.target.value)}
              />
              <p className="settings-help" id="research-key-help">
                {provider === 'searxng' ? searchProviderText.searxngHelp : researchText.openNote}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="default"
                size="compact"
                disabled={busy || test.isPending}
                onClick={testSearch}
              >
                {test.isPending ? searchProviderText.testing : searchProviderText.test}
              </Button>
              {activeTest &&
                (activeTest.ok ? (
                  <p className="settings-help inline-flex items-center gap-1" role="status">
                    <Check size={14} strokeWidth={1.75} aria-hidden className="text-(--ok)" />
                    {searchProviderText.testOk(activeTest.latencyMs)}
                  </p>
                ) : (
                  <p className="settings-error" role="alert">
                    <CircleAlert size={14} strokeWidth={1.75} aria-hidden />
                    <span>
                      {searchProviderText.testFailed(
                        activeTest.latencyMs,
                        testFailedText || searchProviderText.testFailedFallback,
                      )}
                      {activeTest.errorCode && (
                        <>
                          {' '}
                          <span className="font-mono">{activeTest.errorCode}</span>
                        </>
                      )}
                    </span>
                  </p>
                ))}
              {!activeTest && testFailedText && (
                <p className="settings-error" role="alert">
                  <CircleAlert size={14} strokeWidth={1.75} aria-hidden />
                  {testFailedText}
                </p>
              )}
            </div>
          </div>
        </div>
        <footer className="settings-footer">
          {configured && (
            <button type="button" className="settings-button settings-danger" onClick={() => void removeResearch()}>
              {provider === 'tavily' ? researchText.remove : searchProviderText.remove}
            </button>
          )}
          {status ? <p role={failed ? 'alert' : 'status'}>{status}</p> : <span className="settings-spacer" />}
          {provider === 'tavily' && (
            <button
              type="button"
              className="settings-button"
              onClick={() =>
                void perform(async () => {
                  await actions.save(
                    { useEnvironment: true, ...(freeOnly || initialFreeOnly ? { freeOnly } : {}) },
                    baseline,
                  )
                  return researchText.environmentSaved
                })
              }
            >
              {researchText.environment}
            </button>
          )}
          <button type="submit" className="settings-button settings-primary">
            {provider === 'tavily' ? researchText.save : searchProviderText.save}
          </button>
        </footer>
      </fieldset>
    </form>
  )
}
