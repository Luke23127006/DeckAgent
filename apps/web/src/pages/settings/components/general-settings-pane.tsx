import type { ModelSelection, NotificationPreferences, SendKeyMode } from '@deckagent/host-contracts'
import { BackgroundControl } from '../../../components/background-control.tsx'
import { ThemeControl } from '../../../components/theme-control.tsx'
import { Button } from '../../../components/ui/button.tsx'
import { useToast } from '../../../contexts/toast-context.tsx'
import { usePreferences, usePreferencesMutation } from '../../../hooks/use-preferences.ts'
import { useSettings } from '../../../hooks/use-settings.ts'
import { generalSettingsText as text, utilityModelText as utilityText } from '../../../text.ts'

interface PreferenceChange {
  readonly sendKey?: SendKeyMode
  readonly notifications?: NotificationPreferences
  readonly defaultModel?: ModelSelection | null
  readonly utilityModel?: ModelSelection | null
}

function modelOptionValue(selection: {
  readonly runtimeId?: string
  readonly provider: string
  readonly model: string
}) {
  const runtimeId = selection.runtimeId === 'opencode' ? undefined : selection.runtimeId
  return JSON.stringify({
    ...(runtimeId === undefined ? {} : { runtimeId }),
    provider: selection.provider,
    model: selection.model,
  })
}

function utilityOptionValue(selection: { readonly provider: string; readonly model: string }) {
  return JSON.stringify({ provider: selection.provider, model: selection.model })
}

const sendKeys: readonly (readonly [SendKeyMode, string])[] = [
  ['enter', text.sendKey.enter],
  ['mod-enter', text.sendKey.modEnter],
]

/** The General pane: theme, background, default model, send key and notifications. Each change saves at once. */
export function GeneralSettingsPane() {
  const preferences = usePreferences()
  const settings = useSettings()
  const mutation = usePreferencesMutation()
  const toast = useToast()
  const current = preferences.data
  const notifications = current?.notifications ?? { desktop: false, sound: false }
  const sendKey = current?.sendKey ?? 'enter'
  const defaultModel = current?.defaultModel ?? null
  const utilityModel = current?.utilityModel ?? null
  const providers = settings.data?.providers ?? []
  const cliRuntimes = (settings.data?.runtimes ?? []).filter(
    runtime =>
      runtime.kind === 'cli-subscription' &&
      runtime.available &&
      runtime.authStatus !== 'missing' &&
      (runtime.models?.length ?? 0) > 0,
  )
  const disabled = !current || mutation.isPending

  function persist(change: PreferenceChange) {
    if (!current) return
    mutation.mutate(
      { change, version: current.version },
      {
        onError: () => {
          toast.push({ kind: 'error', title: text.saveFailed })
        },
      },
    )
  }

  function changeDesktop(desktop: boolean) {
    if (desktop) requestNotificationPermission()
    persist({ notifications: { desktop, sound: notifications.sound } })
  }

  function changeSound(sound: boolean) {
    persist({ notifications: { desktop: notifications.desktop, sound } })
  }

  const selectedModel = defaultModel ? modelOptionValue(defaultModel) : ''
  const selectedUtility = utilityModel ? utilityOptionValue(utilityModel) : ''

  return (
    <div className="settings-scroll">
      <div className="settings-content">
        <div className="settings-title">
          <h3>{text.heading}</h3>
        </div>
        {!current && (
          <p className="settings-message" role="status">
            {text.loading}
          </p>
        )}
        <section className="settings-field">
          <h4 className="settings-label">{text.appearance}</h4>
          <div className="settings-field">
            <span className="settings-label">{text.theme}</span>
            <ThemeControl />
          </div>
          <div className="settings-field">
            <span className="settings-label">{text.background}</span>
            <BackgroundControl />
          </div>
        </section>
        <section className="settings-field">
          <h4 className="settings-label">{text.defaultModel.heading}</h4>
          <label className="settings-label" htmlFor="general-default-model">
            {text.defaultModel.label}
          </label>
          <select
            id="general-default-model"
            value={selectedModel}
            disabled={disabled}
            onChange={event => {
              const value = event.target.value
              if (!value) return
              let parsed: unknown
              try {
                parsed = JSON.parse(value)
              } catch {
                return
              }
              if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return
              const { runtimeId, provider, model } = parsed as Record<string, unknown>
              if (typeof provider !== 'string' || typeof model !== 'string') return
              if (runtimeId !== undefined && typeof runtimeId !== 'string') return
              persist({
                defaultModel: {
                  ...(runtimeId === undefined ? {} : { runtimeId }),
                  provider,
                  model,
                },
              })
            }}
          >
            <option value="">{text.defaultModel.none}</option>
            {cliRuntimes.map(runtime => (
              <optgroup key={runtime.id} label={runtime.label}>
                {(runtime.models ?? []).map(model => (
                  <option
                    key={model.id}
                    value={modelOptionValue({ runtimeId: runtime.id, provider: runtime.id, model: model.id })}
                  >
                    {`${runtime.label} / ${model.label ?? model.id}`}
                  </option>
                ))}
              </optgroup>
            ))}
            {providers.map(provider => (
              <optgroup key={provider.id} label={provider.displayName}>
                {provider.models.map(model => (
                  <option key={model} value={modelOptionValue({ provider: provider.id, model })}>
                    {`${provider.displayName} / ${model}`}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <p className="settings-help">{text.defaultModel.help}</p>
          <div>
            <Button
              type="button"
              variant="default"
              size="compact"
              disabled={disabled || !defaultModel}
              onClick={() => persist({ defaultModel: null })}
            >
              {text.defaultModel.clear}
            </Button>
          </div>
        </section>
        <section className="settings-field">
          <h4 className="settings-label">{utilityText.heading}</h4>
          <label className="settings-label" htmlFor="general-utility-model">
            {utilityText.label}
          </label>
          <select
            id="general-utility-model"
            value={selectedUtility}
            disabled={disabled}
            onChange={event => {
              const value = event.target.value
              if (!value) {
                persist({ utilityModel: null })
                return
              }
              let parsed: unknown
              try {
                parsed = JSON.parse(value)
              } catch {
                return
              }
              if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return
              const { provider, model } = parsed as Record<string, unknown>
              if (typeof provider !== 'string' || typeof model !== 'string') return
              persist({ utilityModel: { provider, model } })
            }}
          >
            <option value="">{utilityText.sameAsChat}</option>
            {providers.map(provider => (
              <optgroup key={provider.id} label={provider.displayName}>
                {provider.models.map(model => (
                  <option key={model} value={utilityOptionValue({ provider: provider.id, model })}>
                    {`${provider.displayName} / ${model}`}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <p className="settings-help">{utilityText.help}</p>
        </section>
        <section className="settings-field">
          <h4 className="settings-label">{text.sendKey.heading}</h4>
          <div className="settings-field" role="group" aria-label={text.sendKey.label}>
            <span className="settings-label">{text.sendKey.label}</span>
            <div className="flex flex-wrap gap-1.5">
              {sendKeys.map(([value, label]) => (
                <Button
                  key={value}
                  type="button"
                  size="chip"
                  variant={sendKey === value ? 'chipActive' : 'chip'}
                  aria-pressed={sendKey === value ? 'true' : 'false'}
                  disabled={disabled}
                  onClick={() => {
                    if (sendKey !== value) persist({ sendKey: value })
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
            <p className="settings-help">{text.sendKey.help}</p>
          </div>
        </section>
        <section className="settings-field">
          <h4 className="settings-label">{text.notifications.heading}</h4>
          <label className="settings-check">
            <input
              type="checkbox"
              checked={notifications.desktop}
              disabled={disabled}
              onChange={event => changeDesktop(event.target.checked)}
            />
            <span>{text.notifications.desktop}</span>
          </label>
          <label className="settings-check">
            <input
              type="checkbox"
              checked={notifications.sound}
              disabled={disabled}
              onChange={event => changeSound(event.target.checked)}
            />
            <span>{text.notifications.sound}</span>
          </label>
          <p className="settings-help">{text.notifications.help}</p>
        </section>
      </div>
    </div>
  )
}

function requestNotificationPermission(): void {
  if (typeof Notification === 'undefined') return
  if (typeof Notification.requestPermission !== 'function') return
  try {
    void Notification.requestPermission().catch(() => {})
  } catch {
    /* The browser can refuse the request without a user gesture. */
  }
}
