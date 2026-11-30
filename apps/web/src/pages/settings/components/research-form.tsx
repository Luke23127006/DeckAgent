import type { WebSettings } from '@deckagent/host-contracts'
import { useEffect, useLayoutEffect, useState } from 'react'
import { researchErrorCode, useResearchActions } from '../../../hooks/use-research.ts'
import { researchText } from '../../../text.ts'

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

  const inputClass = 'block w-full rounded border border-input bg-background p-2'
  return (
    <form
      className="research-settings space-y-4"
      aria-label={researchText.heading}
      onSubmit={event => {
        event.preventDefault()
        void perform(async () => {
          await actions.save({ key }, baseline)
          return researchText.saved
        })
      }}
    >
      <h2 className="font-semibold">{researchText.heading}</h2>
      <p>{researchText.intro}</p>
      <p data-research-status>{researchStatus(research)}</p>
      <fieldset disabled={busy} className="space-y-4">
        <label className="block">
          {researchText.key}
          <input
            className={inputClass}
            type="password"
            autoComplete="new-password"
            maxLength={4096}
            required
            value={key}
            onChange={event => setKey(event.target.value)}
          />
        </label>
        <p>{researchText.openNote}</p>
        <div className="flex flex-wrap gap-4">
          <button type="submit" className="rounded bg-primary px-4 py-2 text-primary-foreground">
            {researchText.save}
          </button>
          <button
            type="button"
            onClick={() =>
              void perform(async () => {
                await actions.save({ useEnvironment: true }, baseline)
                return researchText.environmentSaved
              })
            }
          >
            {researchText.environment}
          </button>
          {configured && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm(researchText.remove))
                  void perform(async () => {
                    await actions.remove(baseline)
                    return researchText.removed
                  })
              }}
            >
              {researchText.remove}
            </button>
          )}
        </div>
      </fieldset>
      {status && <p role={failed ? 'alert' : 'status'}>{status}</p>}
    </form>
  )
}
