import type { ChatSearchMatch, WebSession, WorkspaceView } from '@deckagent/host-contracts'
import {
  CornerDownLeft,
  Download,
  Folder,
  Keyboard,
  MessageSquare,
  Plus,
  Search,
  Settings,
  SunMoon,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useChats } from '../hooks/use-chats.ts'
import { useChatSearch, useDiagnosticsExport, NEW_CHAT_EVENT } from '../hooks/use-global-shortcuts.ts'
import { usePreferences, useThemeMutation } from '../hooks/use-preferences.ts'
import { useWorkspaceChange, useWorkspaces } from '../hooks/use-workspaces.ts'
import { shellText } from '../text.ts'
import { Button } from './ui/button.tsx'
import { cn } from './ui/cn.ts'
import { Dialog } from './ui/dialog.tsx'

type PaletteItem =
  | {
      readonly kind: 'command'
      readonly id: string
      readonly label: string
      readonly icon: LucideIcon
      readonly run: () => void
    }
  | {
      readonly kind: 'workspace'
      readonly id: string
      readonly label: string
      readonly description: string
      readonly run: () => void
    }
  | {
      readonly kind: 'chat'
      readonly id: string
      readonly label: string
      readonly description: string
      readonly run: () => void
    }
  | {
      readonly kind: 'match'
      readonly id: string
      readonly label: string
      readonly description: string
      readonly run: () => void
    }

interface PaletteSection {
  readonly title: string
  readonly items: readonly PaletteItem[]
}

export interface CommandPaletteProps {
  readonly open: boolean
  readonly onClose: () => void
  readonly onOpenShortcuts: () => void
}

function matchesQuery(value: string, query: string): boolean {
  return !query || value.toLowerCase().includes(query)
}

function chatTitle(chat: WebSession): string {
  return chat.title?.trim() || shellText.notifications.untitledChat
}

function matchTitle(match: ChatSearchMatch): string {
  return match.title.trim() || shellText.notifications.untitledChat
}

/** The Cmd/Ctrl+K command palette: commands, workspaces, instant chat filter and debounced FTS5 chat matches. */
export function CommandPalette(props: CommandPaletteProps) {
  if (!props.open) return null
  return <CommandPaletteOpen {...props} />
}

function CommandPaletteOpen(props: CommandPaletteProps) {
  const { onClose, onOpenShortcuts } = props
  const navigate = useNavigate()
  const location = useLocation()
  const workspaces = useWorkspaces()
  const chats = useChats()
  const preferences = usePreferences()
  const theme = useThemeMutation()
  const workspaceChange = useWorkspaceChange()
  const exportDiagnostics = useDiagnosticsExport()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const search = useChatSearch(query, true)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const lower = query.trim().toLowerCase()
  const background = /^\/(chats\/[^/?#]+)?$/.test(location.pathname) ? location.pathname : '/'

  const focusChat = (sessionId: string) => {
    onClose()
    navigate({ pathname: `/chats/${encodeURIComponent(sessionId)}`, ...(location.hash ? { hash: location.hash } : {}) })
  }

  const commands: readonly (PaletteItem & { readonly kind: 'command' })[] = [
    {
      kind: 'command',
      id: 'new-chat',
      label: shellText.palette.commands.newChat,
      icon: Plus,
      run: () => {
        onClose()
        window.dispatchEvent(new Event(NEW_CHAT_EVENT))
        if (location.pathname !== '/') navigate('/')
      },
    },
    {
      kind: 'command',
      id: 'open-settings',
      label: shellText.palette.commands.openSettings,
      icon: Settings,
      run: () => {
        onClose()
        navigate({ pathname: '/settings', hash: location.hash }, { state: { background } })
      },
    },
    {
      kind: 'command',
      id: 'keyboard-shortcuts',
      label: shellText.palette.commands.keyboardShortcuts,
      icon: Keyboard,
      run: () => {
        onClose()
        onOpenShortcuts()
      },
    },
    {
      kind: 'command',
      id: 'toggle-theme',
      label: shellText.palette.commands.toggleTheme,
      icon: SunMoon,
      run: () => {
        const current = preferences.data
        onClose()
        if (!current) return
        theme.mutate({
          theme: current.theme === 'dark' ? 'light' : 'dark',
          version: current.version,
          origin: { x: innerWidth / 2, y: innerHeight / 2 },
        })
      },
    },
    {
      kind: 'command',
      id: 'export-diagnostics',
      label: shellText.palette.commands.exportDiagnostics,
      icon: Download,
      run: () => {
        onClose()
        void exportDiagnostics()
      },
    },
  ]

  const visibleCommands = commands.filter(command => matchesQuery(command.label, lower))
  const list = workspaces.data
  const visibleWorkspaces: readonly PaletteItem[] = (list?.workspaces ?? [])
    .filter(workspace => matchesQuery(workspace.name, lower))
    .map(
      (workspace: WorkspaceView): PaletteItem => ({
        kind: 'workspace',
        id: `workspace:${workspace.id}`,
        label: shellText.palette.workspaceSwitch(workspace.name),
        description: workspace.folder ?? workspace.name,
        run: () => {
          onClose()
          if (list && workspace.id !== list.selectedId)
            workspaceChange.mutate({ kind: 'select', id: workspace.id, expectedVersion: list.version })
          if (location.pathname !== '/') navigate('/')
        },
      }),
    )

  const allChats = chats.data ?? []
  const visibleChats: readonly PaletteItem[] = allChats
    .filter(chat => matchesQuery(`${chatTitle(chat)} ${chat.sessionId}`, lower))
    .slice(0, lower ? 8 : 5)
    .map(
      (chat): PaletteItem => ({
        kind: 'chat',
        id: `chat:${chat.sessionId}`,
        label: shellText.palette.chatOpen(chatTitle(chat)),
        description: chat.sessionId,
        run: () => focusChat(chat.sessionId),
      }),
    )

  const visibleMatches: readonly PaletteItem[] = lower
    ? search.matches.slice(0, 8).map(
        (match): PaletteItem => ({
          kind: 'match',
          id: `match:${match.sessionId}`,
          label: matchTitle(match),
          description: match.snippets[0]?.text ?? match.workspaceId,
          run: () => focusChat(match.sessionId),
        }),
      )
    : []

  const sections: readonly PaletteSection[] = [
    { title: shellText.palette.commandsHeading, items: visibleCommands },
    { title: shellText.palette.workspacesHeading, items: visibleWorkspaces },
    { title: shellText.palette.chatsHeading, items: visibleChats },
    { title: shellText.palette.matchesHeading, items: visibleMatches },
  ].filter(section => section.items.length > 0)
  const items = sections.flatMap(section => section.items)
  const safeActive = items.length ? Math.min(active, items.length - 1) : -1
  let itemIndex = -1

  function runItem(item: PaletteItem | undefined) {
    if (!item) return
    item.run()
  }

  return (
    <Dialog
      open={true}
      onClose={onClose}
      aria-label={shellText.palette.label}
      className="w-[min(620px,calc(100vw-32px))]"
    >
      <div className="grid gap-0">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <Search size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-label={shellText.palette.label}
            aria-expanded="true"
            aria-controls="command-palette-list"
            aria-activedescendant={safeActive >= 0 ? `command-palette-option-${safeActive}` : undefined}
            aria-autocomplete="list"
            placeholder={shellText.palette.placeholder}
            className="w-full border-0 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
            value={query}
            onChange={event => {
              setQuery(event.target.value)
              setActive(0)
            }}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                if (items.length) setActive((safeActive + 1) % items.length)
                return
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                if (items.length) setActive((safeActive - 1 + items.length) % items.length)
                return
              }
              if (event.key === 'Enter') {
                event.preventDefault()
                runItem(items[safeActive])
                return
              }
              if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                onClose()
              }
            }}
          />
          {search.searching && (
            <span className="shrink-0 text-xs text-muted-foreground">{shellText.palette.searching}</span>
          )}
        </div>
        <div
          id="command-palette-list"
          role="listbox"
          aria-label={shellText.palette.label}
          className="max-h-[min(480px,60dvh)] overflow-auto p-2"
        >
          {items.length === 0 && (
            <p className="m-0 px-3 py-6 text-center text-sm text-muted-foreground">{shellText.palette.empty}</p>
          )}
          {sections.map(section => (
            <div key={section.title} role="group" aria-label={section.title} className="grid gap-0.5 py-1">
              <p className="m-0 px-2.5 py-1 text-xs font-semibold text-muted-foreground">{section.title}</p>
              {section.items.map(item => {
                itemIndex += 1
                const index = itemIndex
                const selected = index === safeActive
                const Icon = item.kind === 'command' ? item.icon : item.kind === 'workspace' ? Folder : MessageSquare
                return (
                  <Button
                    key={item.id}
                    type="button"
                    variant="ghost"
                    role="option"
                    id={`command-palette-option-${index}`}
                    aria-selected={selected}
                    className={cn(
                      'w-full justify-start gap-2.5 px-2.5 text-left text-sm font-normal',
                      selected && 'bg-accent text-accent-foreground',
                    )}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => runItem(item)}
                  >
                    <Icon size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="truncate">{item.label}</span>
                      {item.kind !== 'command' && item.description && (
                        <span className="truncate text-xs text-muted-foreground">{item.description}</span>
                      )}
                    </span>
                    {selected && <CornerDownLeft size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />}
                  </Button>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  )
}
