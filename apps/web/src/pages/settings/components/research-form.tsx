import type { WebSettings } from '@deckagent/host-contracts'
import { useEffect, useLayoutEffect, useState } from 'react'
import { useConfirmDialog } from '../../../contexts/confirm-dialog-context.tsx'
import { researchErrorCode, useResearchActions } from '../../../hooks/use-research.ts'
import { researchText } from '../../../text.ts'
import { KeyMark } from './provider-form.tsx'

/** The state of the Tavily key, as the list of the settings shows it. */
export function researchStatus(research: WebSettings['research']): string {
  if (!research?.configured) return researchText.notConfigured
  return research.environmentKey ? researchText.environmentKey : researchText.savedKey
}

/**
 * The Tavily key of public sources, in the settings like the key of a model provider: a password field, Save and
 * Remove. DeckAgent checks the key and the free plan before it saves; it never shows a saved key again.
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
  const [key, setKey] = useState('')
  const [baseline, setBaseline] = useState(version)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState(false)
  const { confirm } = useConfirmDialog()
  const actions = useResearchActions()
  const configured = research?.configured === true

  useEffect(() => {
    onBusy(busy)
    return () => onBusy(false)
  }, [busy, onBusy])

  useLayoutEffect(() => {
    onDirty(key !== '')
  }, [key, onDirty])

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

  return (
    <form
      className="settings-form research-settings"
      aria-label={researchText.heading}
      onSubmit={event => {
        event.preventDefault()
        void perform(async () => {
          await actions.save({ key }, baseline)
          return researchText.saved
        })
      }}
    >
      <fieldset disabled={busy}>
        <div className="settings-scroll">
          <div className="settings-content">
            <div className="settings-title">
              <h3>{researchText.heading}</h3>
              <p className="settings-state" data-research-status>
                <KeyMark state={configured ? 'ok' : 'none'} />
                {researchStatus(research)}
              </p>
            </div>
            <p className="settings-note">{researchText.intro}</p>
            <div className="settings-field">
              <label className="settings-label" htmlFor="research-key">
                {researchText.key}
              </label>
              <input
                id="research-key"
                type="password"
                autoComplete="new-password"
                maxLength={4096}
                required
                aria-describedby="research-key-help"
                value={key}
                onChange={event => setKey(event.target.value)}
              />
              <p className="settings-help" id="research-key-help">
                {researchText.openNote}
              </p>
            </div>
          </div>
        </div>
        <footer className="settings-footer">
          {configured && (
            <button type="button" className="settings-button settings-danger" onClick={() => void removeResearch()}>
              {researchText.remove}
            </button>
          )}
          {status ? <p role={failed ? 'alert' : 'status'}>{status}</p> : <span className="settings-spacer" />}
          <button
            type="button"
            className="settings-button"
            onClick={() =>
              void perform(async () => {
                await actions.save({ useEnvironment: true }, baseline)
                return researchText.environmentSaved
              })
            }
          >
            {researchText.environment}
          </button>
          <button type="submit" className="settings-button settings-primary">
            {researchText.save}
          </button>
        </footer>
      </fieldset>
    </form>
  )
}
