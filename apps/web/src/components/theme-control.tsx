import type { WebPreferences } from '@deckagent/host-contracts'
import { revealOrigin, usePreferences, useThemeMutation } from '../hooks/use-preferences.ts'
import { conversationText, settingsText } from '../text.ts'

const themes: readonly (readonly [WebPreferences['theme'], string])[] = [
  ['light', settingsText.light],
  ['dark', settingsText.dark],
  ['system', settingsText.system],
]

/** The theme switch of the settings menu. The choice shows at once, and the Host keeps it. */
export function ThemeControl() {
  const preferences = usePreferences()
  const theme = useThemeMutation()
  const current = theme.isPending ? theme.variables.theme : preferences.data?.theme
  const title = theme.error ? conversationText.themeFailed : undefined
  return (
    <div className="theme-control" role="group" aria-label={conversationText.theme} title={title}>
      {themes.map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={current === value ? 'true' : 'false'}
          onClick={event => {
            if (preferences.data)
              theme.mutate({ theme: value, version: preferences.data.version, origin: revealOrigin(event) })
          }}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
