import {
  ChevronRight,
  Cpu,
  Info,
  Keyboard,
  Maximize2,
  Minimize2,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Fragment, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { ToastViewport } from '../../components/toast-viewport.tsx'
import { Button } from '../../components/ui/button.tsx'
import { cn } from '../../components/ui/cn.ts'
import { Dialog } from '../../components/ui/dialog.tsx'
import { ConfirmDialogProvider, useConfirmDialog } from '../../contexts/confirm-dialog-context.tsx'
import { SHORTCUT_REGISTRY } from '../../hooks/use-global-shortcuts.ts'
import { useSettings, settingsError } from '../../hooks/use-settings.ts'
import { useSettingsNavigation } from '../../hooks/use-settings-navigation.ts'
import { diagnosticsSettingsText, errorText, settingsShellText, settingsText as text } from '../../text.ts'
import { DiagnosticsSettingsPane } from './components/diagnostics-settings-pane.tsx'
import { GeneralSettingsPane } from './components/general-settings-pane.tsx'
import { KeyMark, ProviderForm, providerKey } from './components/provider-form.tsx'
import { ResearchForm, researchStatus } from './components/research-form.tsx'

/** The settings as the Browser reads them. */
type Settings = NonNullable<ReturnType<typeof useSettings>['data']>

/** The sections of the unified Settings dialog. Wave 3–4 append new entries to this list. */
export const settingsSections = ['general', 'models', 'search', 'shortcuts', 'diagnostics'] as const

export type SettingsSection = (typeof settingsSections)[number]

const sectionRegistry: readonly { readonly id: SettingsSection; readonly label: string; readonly icon: LucideIcon }[] =
  [
    { id: 'general', label: settingsShellText.sections.general, icon: SlidersHorizontal },
    { id: 'models', label: settingsShellText.sections.models, icon: Cpu },
    { id: 'search', label: settingsShellText.sections.search, icon: Search },
    { id: 'shortcuts', label: settingsShellText.sections.shortcuts, icon: Keyboard },
    { id: 'diagnostics', label: settingsShellText.sections.diagnostics, icon: Info },
  ]

/** The settings item of the Tavily key of public sources. */
const researchItem = 'research:tavily'

/** The item of the models section before the user chooses one: the list of the providers to add. */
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

function isSettingsSection(value: string): value is SettingsSection {
  return (settingsSections as readonly string[]).includes(value)
}

/** A valid path section wins. The bare route keeps Models, and an unknown section opens Models or General. */
export function resolveSettingsSection(pathname: string, providerCount: number): SettingsSection {
  if (pathname === '/settings' || pathname === '/settings/') return 'models'
  const raw = /^\/settings\/([^/]+)$/.exec(pathname)?.[1]
  if (raw !== undefined && isSettingsSection(raw)) return raw
  return providerCount === 0 ? 'models' : 'general'
}

/** The provider item that the models section shows: the chosen one, or the first saved provider, or the start list. */
function modelItem(settings: Settings, chosen: string | undefined): string {
  return chosen ?? settings.providers[0]?.id ?? startItem
}

/**
 * The Settings dialog over the screen that opened it. The left column is driven by the section registry; General,
 * Models & Runtimes, Search & Sources, Shortcuts and About & Diagnostics are working sections.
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
  const [chosen, setChosen] = useState<string | undefined>()
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [closing, setClosing] = useState(false)
  const left = useRef(false)
  const [revision, setRevision] = useState(0)
  const [notice, setNotice] = useState('')
  const [fullscreen, setFullscreen] = useState(false)
  useSettingsNavigation(dirty && !closing, busy && !closing)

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
  const section: SettingsSection = data ? resolveSettingsSection(location.pathname, data.providers.length) : 'models'
  const addProvider = field(location.state, 'section') === 'add'
  const initialItem = addProvider ? (data?.providers.length ? 'new:custom' : startItem) : undefined
  const selectedItem = data ? modelItem(data, chosen ?? initialItem) : startItem
  const narrowDialog = section === 'models' && !!data && selectedItem === startItem

  async function chooseSection(next: SettingsSection) {
    if (next === section) return
    if (!(await canLeave())) return
    setChosen(undefined)
    setDirty(false)
    setNotice('')
    navigate({ pathname: `/settings/${next}`, hash: location.hash }, { state: location.state })
  }

  async function chooseProvider(id: string) {
    if (id === selectedItem) return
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
        <Button type="button" variant="default" className="settings-button" onClick={() => void settings.refetch()}>
          {text.retry}
        </Button>
      </div>
    )
  else
    body = (
      <div className="grid min-h-0 min-w-0 grid-cols-[176px_minmax(0,1fr)] narrow:grid-cols-1 narrow:grid-rows-[auto_minmax(0,1fr)]">
        <nav className="settings-nav" aria-label={settingsShellText.sectionsLabel}>
          {sectionRegistry.map(entry => {
            const Icon = entry.icon
            return (
              <Button
                key={entry.id}
                type="button"
                variant="ghost"
                className="settings-row"
                data-settings-section={entry.id}
                aria-pressed={section === entry.id}
                disabled={busy}
                onClick={() => void chooseSection(entry.id)}
              >
                <Icon size={16} strokeWidth={1.75} aria-hidden />
                <span>{entry.label}</span>
              </Button>
            )
          })}
        </nav>
        <div className="grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)] overflow-hidden">
          {section === 'general' && <GeneralSettingsPane />}
          {section === 'models' && modelsPane(data)}
          {section === 'search' && searchPane(data)}
          {section === 'shortcuts' && shortcutsPane()}
          {section === 'diagnostics' && <DiagnosticsSettingsPane />}
        </div>
      </div>
    )

  function modelsPane(current: Settings) {
    const saved = current.providers.find(provider => provider.id === selectedItem)
    const template = current.builtIns.find(provider => provider.id === (saved?.id ?? selectedItem.slice(4)))
    const notes = (
      <>
        {!current.persistentKeys && (
          <p className="settings-note" role="note">
            {text.noKeyStore}
          </p>
        )}
        {notice && (
          <p className="settings-note" role="status">
            {notice}
          </p>
        )}
        <p className="settings-note" data-runtime-status={current.runtime.available ? 'available' : 'unavailable'}>
          {current.runtime.available
            ? diagnosticsSettingsText.runtime.available
            : diagnosticsSettingsText.runtime.unavailable}
        </p>
      </>
    )
    if (selectedItem === startItem)
      return (
        <Start
          settings={current}
          onChoose={id => void chooseProvider(`new:${id}`)}
          onResearch={() => void chooseSection('search')}
        />
      )
    return (
      <div className="settings-layout">
        <nav className="settings-nav" aria-label={text.title}>
          {current.providers.length > 0 && <h3 className="settings-group">{text.savedProviders}</h3>}
          {current.providers.map(provider => {
            const key = providerKey(provider)
            return (
              <Button
                type="button"
                variant="ghost"
                className="settings-row"
                key={provider.id}
                aria-pressed={selectedItem === provider.id}
                disabled={busy}
                onClick={() => void chooseProvider(provider.id)}
              >
                <KeyMark state={key.state} />
                {provider.displayName}
                <small>{key.label}</small>
              </Button>
            )
          })}
          <h3 className="settings-group">{text.addProvider}</h3>
          {current.builtIns
            .filter(item => !current.providers.some(provider => provider.id === item.id))
            .map(item => addRow(item.id, item.displayName, selectedItem === `new:${item.id}`))}
          {addRow('custom', text.custom, selectedItem === 'new:custom')}
        </nav>
        <ProviderForm
          key={`${selectedItem}:${revision}`}
          saved={saved}
          template={template}
          version={current.providersVersion}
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
            setChosen(current.providers.find(provider => provider.id !== saved?.id)?.id ?? startItem)
            setDirty(false)
          }}
        />
      </div>
    )
  }

  function searchPane(current: Settings) {
    return (
      <div className="settings-layout">
        <nav className="settings-nav" aria-label={settingsShellText.sections.search}>
          <Button
            type="button"
            variant="ghost"
            className="settings-row"
            data-settings-item={researchItem}
            aria-pressed={true}
            disabled={busy}
          >
            <KeyMark state={current.research?.configured ? 'ok' : 'none'} />
            {text.tavily}
            <small>{researchStatus(current.research)}</small>
          </Button>
        </nav>
        <ResearchForm
          key={revision}
          research={current.research}
          version={current.preferencesVersion}
          onDirty={setDirty}
          onBusy={setBusy}
        />
      </div>
    )
  }

  function addRow(id: string, label: string, pressed: boolean) {
    return (
      <Button
        type="button"
        variant="ghost"
        className="settings-row"
        key={id}
        data-add=""
        aria-pressed={pressed}
        disabled={busy}
        onClick={() => void chooseProvider(`new:${id}`)}
      >
        <Plus size={16} strokeWidth={1.5} aria-hidden />
        {label}
      </Button>
    )
  }

  return (
    <Dialog
      open={true}
      onClose={() => {
        if (!closing) void leave()
      }}
      className={cn(
        'settings-dialog',
        'narrow:m-0! narrow:h-dvh! narrow:w-full! narrow:max-w-none! narrow:max-h-none! narrow:overflow-hidden! narrow:rounded-none! narrow:border-0!',
        fullscreen && 'm-0! h-dvh! w-dvw! max-w-none! max-h-none! rounded-none! border-0!',
      )}
      data-size={narrowDialog ? 'narrow' : undefined}
      data-fullscreen={fullscreen ? 'true' : 'false'}
      aria-labelledby="settings-title"
      onCancel={event => {
        event.preventDefault()
        void leave()
      }}
      onMouseDown={event => {
        if (event.target === event.currentTarget) void leave()
      }}
    >
      <header className="settings-header">
        <h2 id="settings-title">{settingsShellText.title}</h2>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={fullscreen ? settingsShellText.restore : settingsShellText.fullscreen}
            title={fullscreen ? settingsShellText.restore : settingsShellText.fullscreen}
            aria-pressed={fullscreen}
            onClick={() => setFullscreen(value => !value)}
          >
            {fullscreen ? (
              <Minimize2 size={16} strokeWidth={1.75} aria-hidden />
            ) : (
              <Maximize2 size={16} strokeWidth={1.75} aria-hidden />
            )}
          </Button>
          <Button
            type="button"
            variant="close"
            size="icon"
            className="settings-close"
            aria-label={text.back}
            title={text.back}
            onClick={() => void leave()}
          >
            <X size={16} strokeWidth={1.5} aria-hidden />
          </Button>
        </div>
      </header>
      {body}
      <ToastViewport />
    </Dialog>
  )
}

function shortcutsPane() {
  return (
    <div className="settings-scroll">
      <div className="settings-content">
        <div className="settings-title">
          <h3>{settingsShellText.sections.shortcuts}</h3>
        </div>
        <dl className="m-0 grid">
          {SHORTCUT_REGISTRY.map(shortcut => (
            <div
              key={shortcut.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-border py-2.5 last:border-b-0"
            >
              <dt className="col-start-2 row-start-1 flex items-center gap-1 text-xs text-muted-foreground">
                <span className="sr-only">{shortcut.keyName}</span>
                {shortcut.keys.map((key, index) => (
                  <Fragment key={key}>
                    {index > 0 && <span aria-hidden>{shortcut.separator}</span>}
                    <kbd
                      aria-hidden
                      className="inline-flex h-6 min-w-6 items-center justify-center rounded-sm bg-muted px-1.5 font-sans text-xs leading-none font-semibold text-foreground"
                    >
                      {key}
                    </kbd>
                  </Fragment>
                ))}
              </dt>
              <dd className="col-start-1 row-start-1 m-0 grid min-w-0 gap-0.5">
                <span className="text-sm font-medium">{shortcut.action}</span>
                <span className="text-xs text-muted-foreground">{shortcut.place}</span>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}

/** The models section before the user chooses an item: the providers to add and the key of public sources. */
function Start({
  settings,
  onChoose,
  onResearch,
}: {
  settings: Settings
  onChoose: (id: string) => void
  onResearch: () => void
}) {
  return (
    <div className="settings-start">
      <h3>{text.addProvider}</h3>
      <p>{text.start}</p>
      <div className="settings-choices">
        {settings.builtIns.map(item => (
          <Button
            type="button"
            variant="ghost"
            className="settings-choice"
            key={item.id}
            onClick={() => onChoose(item.id)}
          >
            <span>{item.displayName}</span>
            <small>{text.protocols[item.protocol]}</small>
            <ChevronRight size={16} strokeWidth={1.5} aria-hidden />
          </Button>
        ))}
        <Button type="button" variant="ghost" className="settings-choice" onClick={() => onChoose('custom')}>
          <span>{text.custom}</span>
          <small />
          <ChevronRight size={16} strokeWidth={1.5} aria-hidden />
        </Button>
      </div>
      <h4 className="settings-group">{text.publicSources}</h4>
      <div className="settings-choices">
        <Button
          type="button"
          variant="ghost"
          className="settings-choice"
          data-settings-item={researchItem}
          onClick={onResearch}
        >
          <span>
            <KeyMark state={settings.research?.configured ? 'ok' : 'none'} />
            {text.tavily}
          </span>
          <small>{researchStatus(settings.research)}</small>
          <ChevronRight size={16} strokeWidth={1.5} aria-hidden />
        </Button>
      </div>
    </div>
  )
}
