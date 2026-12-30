import type { ChatSearchMatch } from '@deckagent/host-contracts'
import { useCallback, useEffect, useEffectEvent, useState } from 'react'
import { searchChats } from '../api/chats.ts'
import { apiFetch } from '../api/client.ts'
import { useToast } from '../contexts/toast-context.tsx'
import { shellText, shortcutsText } from '../text.ts'

export const NEW_CHAT_EVENT = 'deckagent:new-chat'
export const TOGGLE_SIDEBAR_EVENT = 'deckagent:toggle-sidebar'
export const STOP_RUN_EVENT = 'deckagent:stop-run'

const macPlatform = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform)
const modKey = macPlatform ? 'Cmd' : 'Ctrl'

export const shortcutIds = [
  'commandPalette',
  'newChat',
  'toggleSidebar',
  'openSettings',
  'keyboardShortcuts',
  'escape',
  'saveDeck',
  'send',
  'newLine',
  'firstSlide',
  'slides',
] as const

export type ShortcutId = (typeof shortcutIds)[number]

export interface ShortcutEntry {
  readonly id: ShortcutId
  readonly keys: readonly string[]
  readonly separator: string
  readonly keyName: string
  readonly action: string
  readonly place: string
}

/** The single source of truth for the global key listener and the Keyboard shortcuts dialog. */
export const SHORTCUT_REGISTRY: readonly ShortcutEntry[] = [
  {
    id: 'commandPalette',
    keys: [modKey, 'K'],
    separator: '+',
    ...shortcutsText.registry.commandPalette,
  },
  {
    id: 'newChat',
    keys: [modKey, 'N'],
    separator: '+',
    ...shortcutsText.registry.newChat,
  },
  {
    id: 'toggleSidebar',
    keys: [modKey, 'B'],
    separator: '+',
    ...shortcutsText.registry.toggleSidebar,
  },
  {
    id: 'openSettings',
    keys: [modKey, ','],
    separator: '+',
    ...shortcutsText.registry.openSettings,
  },
  {
    id: 'keyboardShortcuts',
    keys: ['?'],
    separator: '+',
    ...shortcutsText.registry.keyboardShortcuts,
  },
  {
    id: 'escape',
    keys: ['Esc'],
    separator: '+',
    ...shortcutsText.registry.escape,
  },
  {
    id: 'saveDeck',
    keys: [modKey, 'S'],
    separator: '+',
    ...shortcutsText.registry.saveDeck,
  },
  {
    id: 'send',
    keys: ['Enter'],
    separator: '+',
    ...shortcutsText.registry.send,
  },
  {
    id: 'newLine',
    keys: ['Shift', 'Enter'],
    separator: '+',
    ...shortcutsText.registry.newLine,
  },
  {
    id: 'firstSlide',
    keys: ['R'],
    separator: '+',
    ...shortcutsText.registry.firstSlide,
  },
  {
    id: 'slides',
    keys: ['←', '→'],
    separator: '/',
    ...shortcutsText.registry.slides,
  },
]

export interface GlobalShortcutsOptions {
  readonly onOpenPalette: () => void
  readonly onNewChat: () => void
  readonly onToggleSidebar: () => void
  readonly onOpenSettings: () => void
  readonly onOpenShortcuts: () => void
  /** Returns true when the shell handled Escape and the browser default must not run. */
  readonly onEscape: () => boolean
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  return target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]') !== null
}

/** The key cap of a shortcut from the registry, so the listener and the dialog read the same keys. */
function shortcutKey(id: ShortcutId): string {
  const entry = SHORTCUT_REGISTRY.find(shortcut => shortcut.id === id)
  return entry?.keys.at(-1)?.toLowerCase() ?? ''
}

/** The one global keydown listener of the shell. It ignores CJK IME composition events. */
export function useGlobalShortcuts(options: GlobalShortcutsOptions): void {
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.isComposing || event.keyCode === 229) return

    const mod = event.ctrlKey || event.metaKey
    const key = event.key.toLowerCase()
    if (mod && !event.altKey) {
      if (key === shortcutKey('commandPalette')) {
        event.preventDefault()
        options.onOpenPalette()
        return
      }
      if (key === shortcutKey('newChat')) {
        event.preventDefault()
        options.onNewChat()
        return
      }
      if (key === shortcutKey('toggleSidebar')) {
        event.preventDefault()
        options.onToggleSidebar()
        return
      }
      if (key === shortcutKey('openSettings')) {
        event.preventDefault()
        options.onOpenSettings()
        return
      }
      if (key === shortcutKey('saveDeck')) return
    }

    const questionMark = SHORTCUT_REGISTRY.find(entry => entry.id === 'keyboardShortcuts')?.keys[0]
    if (event.key === questionMark && !mod && !event.altKey && !isEditableTarget(event.target)) {
      event.preventDefault()
      options.onOpenShortcuts()
      return
    }
    if (event.key === 'Escape') {
      if (options.onEscape()) event.preventDefault()
    }
  })

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => handleKey(event)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

export interface ChatSearchState {
  readonly matches: readonly ChatSearchMatch[]
  readonly searching: boolean
}

interface SearchResult {
  readonly words: string
  readonly matches: readonly ChatSearchMatch[]
  readonly searching: boolean
}

/** Runs the debounced 200ms FTS5 search for the command palette. */
export function useChatSearch(query: string, enabled: boolean): ChatSearchState {
  const [result, setResult] = useState<SearchResult>({ words: '', matches: [], searching: false })
  const words = query.trim().slice(0, 500)

  useEffect(() => {
    if (!enabled || !words) return
    const control = new AbortController()
    const timer = setTimeout(() => {
      setResult({ words, matches: [], searching: true })
      void searchChats({ words }, control.signal)
        .then(response => {
          if (control.signal.aborted) return
          setResult({ words, matches: response.matches, searching: false })
        })
        .catch(() => {
          if (control.signal.aborted) return
          setResult({ words, matches: [], searching: false })
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      control.abort()
    }
  }, [enabled, words])

  const matches = enabled && words && result.words === words ? result.matches : []
  const searching = enabled && words.length > 0 && (result.words !== words || result.searching)
  return { matches, searching }
}

/** Downloads the diagnostics bundle and reports the outcome with a toast. */
export function useDiagnosticsExport(): () => Promise<void> {
  const toast = useToast()
  return useCallback(async () => {
    try {
      const response = await apiFetch('/api/diagnostics/export', { method: 'POST' })
      if (!response.ok) throw new Error('DIAGNOSTICS_EXPORT_FAILED')
      const bundle = await response.blob()
      const url = URL.createObjectURL(bundle)
      try {
        const link = document.createElement('a')
        link.href = url
        link.download = 'deckagent-diagnostics.zip'
        link.click()
      } finally {
        URL.revokeObjectURL(url)
      }
      toast.push({ kind: 'success', title: shellText.palette.diagnosticsExported })
    } catch {
      toast.push({ kind: 'error', title: shellText.palette.diagnosticsFailed })
    }
  }, [toast])
}
