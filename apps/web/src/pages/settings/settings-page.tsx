import type { ProviderSettings } from '@deckagent/host-contracts'
import { ChevronRight, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { ConfirmDialogProvider, useConfirmDialog } from '../../contexts/confirm-dialog-context.tsx'
import { useSettings, settingsError } from '../../hooks/use-settings.ts'
import { useSettingsNavigation } from '../../hooks/use-settings-navigation.ts'
import { settingsText as text, errorText } from '../../text.ts'
import { KeyMark, ProviderForm, providerKey } from './components/provider-form.tsx'
import { ResearchForm, researchStatus } from './components/research-form.tsx'

/** The settings as the Browser reads them. */
type Settings = NonNullable<ReturnType<typeof useSettings>['data']>

/** The settings item of the Tavily key of public sources. */
const researchItem = 'research:tavily'

/** The item of the settings before the user chooses one: the list of the providers to add. */
const startItem = 'start'

/** The place of the history state field that names the screen behind the settings. */
function field(state: unknown, name: string): unknown {
  return state && typeof state === 'object' && name in state ? (state as Record<string, unknown>)[name] : undefined
}

/** The screen behind the settings dialog: the screen that opened it, or the home screen. */
export function settingsBackground(state: unknown): string {
  const background = field(state, 'background')
  return typeof background === 'string' && /^\/(chats\/[^/?#]+)?$/.test(background) ? background : '/'
}

/** The item that the settings show first. */
function firstItem(state: unknown, providers: readonly ProviderSettings[]): string {
  const section = field(state, 'section')
  if (section === 'research') return researchItem
  if (section === 'add') return providers.length ? 'new:custom' : startItem
  return providers[0]?.id ?? startItem
}

/**
 * The model settings, as a dialog over the screen that opened them. The list of the left column holds the saved
 * providers, the providers to add and the key of public sources; the form of the selected item is at the right.
 */
export function SettingsDialog() {
  return (
    <ConfirmDialogProvider>
      <SettingsDialogContent />
    </ConfirmDialogProvider>
  )
}

function SettingsDialogContent() {
  const settings = useSettings()
  const { confirm } = useConfirmDialog()
  const navigate = useNavigate()
  const location = useLocation()
  const dialog = useRef<HTMLDialogElement>(null)
  const [chosen, setChosen] = useState<string | undefined>()
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [closing, setClosing] = useState(false)
  const left = useRef(false)
  const [revision, setRevision] = useState(0)
  const [notice, setNotice] = useState('')
  useSettingsNavigation(dirty && !closing, busy && !closing)

  useEffect(() => {
    const node = dialog.current
    if (node && !node.open) node.showModal()
  })

  // The dialog goes back in the history when the chat opened it, so Back does not open it again.
  useEffect(() => {
    if (!closing || left.current) return
    left.current = true
    const state: unknown = window.history.state
    const index = field(state, 'idx')
    if (field(location.state, 'background') !== undefined && typeof index === 'number' && index > 0) navigate(-1)
    else navigate({ pathname: settingsBackground(location.state), hash: location.hash }, { replace: true })
  }, [closing, location, navigate])

  async function canLeave() {
    if (busy) return false
    if (!dirty) return true
    return confirm({
      title: text.discardTitle,
      description: text.discardDescription,
      confirmLabel: text.discardConfirm,
      destructive: true,
    })
  }
  async function leave() {
    if (await canLeave()) setClosing(true)
  }
  if (closing) return null

  const data = settings.data
  const selected = chosen ?? (data ? firstItem(location.state, data.providers) : startItem)
  async function choose(id: string) {
    if (id === selected) return
    if (await canLeave()) {
      setChosen(id)
      setDirty(false)
      setNotice('')
    }
  }

  let body
  if (settings.isPending)
    body = (
      <p className="settings-message" role="status">
        {text.loading}
      </p>
    )
  else if (!data)
    body = (
      <div className="settings-message">
        <p role="alert">{errorText[settingsError(settings.error)]}</p>
        <button type="button" className="settings-button" onClick={() => void settings.refetch()}>
          {text.retry}
        </button>
      </div>
    )
  else if (selected === startItem) body = <Start settings={data} onChoose={id => void choose(id)} />
  else body = layout(data, selected)

  function layout(settings: Settings, selected: string) {
    const saved = settings.providers.find(provider => provider.id === selected)
    const template = settings.builtIns.find(provider => provider.id === (saved?.id ?? selected.slice(4)))
    const notes = (
      <>
        {!settings.persistentKeys && (
          <p className="settings-note" role="note">
            {text.noKeyStore}
          </p>
        )}
        {notice && (
          <p className="settings-note" role="status">
            {notice}
          </p>
        )}
      </>
    )
    return (
      <div className="settings-layout">
        <nav className="settings-nav" aria-label={text.title}>
          {settings.providers.length > 0 && <h3 className="settings-group">{text.savedProviders}</h3>}
          {settings.providers.map(provider => {
            const key = providerKey(provider)
            return (
              <button
                type="button"
                className="settings-row"
                key={provider.id}
                aria-pressed={selected === provider.id}
                disabled={busy}
                onClick={() => void choose(provider.id)}
              >
                <KeyMark state={key.state} />
                {provider.displayName}
                <small>{key.label}</small>
              </button>
            )
          })}
          <h3 className="settings-group">{text.addProvider}</h3>
          {settings.builtIns
            .filter(item => !settings.providers.some(provider => provider.id === item.id))
            .map(item => addRow(item.id, item.displayName, selected === `new:${item.id}`))}
          {addRow('custom', text.custom, selected === 'new:custom')}
          <h3 className="settings-group">{text.publicSources}</h3>
          <button
            type="button"
            className="settings-row"
            data-settings-item={researchItem}
            aria-pressed={selected === researchItem}
            disabled={busy}
            onClick={() => void choose(researchItem)}
          >
            <KeyMark state={settings.research?.configured ? 'ok' : 'none'} />
            {text.tavily}
            <small>{researchStatus(settings.research)}</small>
          </button>
        </nav>
        {selected === researchItem ? (
          <ResearchForm
            key={revision}
            research={settings.research}
            version={settings.preferencesVersion}
            onDirty={setDirty}
            onBusy={setBusy}
          />
        ) : (
          <ProviderForm
            key={`${selected}:${revision}`}
            saved={saved}
            template={template}
            version={settings.providersVersion}
            notes={notes}
            onSaved={id => {
              setChosen(id)
              setRevision(value => value + 1)
              setDirty(false)
              setNotice(text.saved)
            }}
            onStale={() => {
              setRevision(value => value + 1)
              setDirty(false)
              setNotice(errorText.PROVIDERS_STALE)
            }}
            onDirty={setDirty}
            onBusy={setBusy}
            onRemoved={() => {
              setChosen(settings.providers.find(provider => provider.id !== saved?.id)?.id ?? startItem)
              setDirty(false)
            }}
          />
        )}
      </div>
    )
  }

  function addRow(id: string, label: string, pressed: boolean) {
    return (
      <button
        type="button"
        className="settings-row"
        key={id}
        data-add=""
        aria-pressed={pressed}
        disabled={busy}
        onClick={() => void choose(`new:${id}`)}
      >
        <Plus size={16} strokeWidth={1.5} aria-hidden />
        {label}
      </button>
    )
  }

  return (
    <dialog
      ref={dialog}
      className="settings-dialog"
      aria-labelledby="settings-title"
      data-size={data && selected === startItem ? 'narrow' : undefined}
      onCancel={event => {
        event.preventDefault()
        void leave()
      }}
      onClose={() => setClosing(true)}
    >
      <header className="settings-header">
        <h2 id="settings-title">{text.title}</h2>
        <button
          type="button"
          className="settings-close"
          aria-label={text.back}
          title={text.back}
          onClick={() => void leave()}
        >
          <X size={16} strokeWidth={1.5} aria-hidden />
        </button>
      </header>
      {body}
    </dialog>
  )
}

/** The settings before the user chooses an item: the providers to add and the key of public sources. */
function Start({ settings, onChoose }: { settings: Settings; onChoose: (id: string) => void }) {
  return (
    <div className="settings-start">
      <h3>{text.addProvider}</h3>
      <p>{text.start}</p>
      <div className="settings-choices">
        {settings.builtIns.map(item => (
          <button type="button" className="settings-choice" key={item.id} onClick={() => onChoose(`new:${item.id}`)}>
            <span>{item.displayName}</span>
            <small>{text.protocols[item.protocol]}</small>
            <ChevronRight size={16} strokeWidth={1.5} aria-hidden />
          </button>
        ))}
        <button type="button" className="settings-choice" onClick={() => onChoose('new:custom')}>
          <span>{text.custom}</span>
          <small />
          <ChevronRight size={16} strokeWidth={1.5} aria-hidden />
        </button>
      </div>
      <h4 className="settings-group">{text.publicSources}</h4>
      <div className="settings-choices">
        <button
          type="button"
          className="settings-choice"
          data-settings-item={researchItem}
          onClick={() => onChoose(researchItem)}
        >
          <span>
            <KeyMark state={settings.research?.configured ? 'ok' : 'none'} />
            {text.tavily}
          </span>
          <small>{researchStatus(settings.research)}</small>
          <ChevronRight size={16} strokeWidth={1.5} aria-hidden />
        </button>
      </div>
    </div>
  )
}
