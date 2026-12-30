import { useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { CommandPalette } from '../components/command-palette.tsx'
import { HostConnectionBanner } from '../components/host-connection-banner.tsx'
import { KeyboardShortcutsDialog } from '../components/keyboard-shortcuts-dialog.tsx'
import { ToastViewport } from '../components/toast-viewport.tsx'
import { ConfirmDialogProvider } from '../contexts/confirm-dialog-context.tsx'
import { ToastProvider } from '../contexts/toast-context.tsx'
import { useChangeFeed } from '../hooks/use-change-feed.ts'
import {
  NEW_CHAT_EVENT,
  STOP_RUN_EVENT,
  TOGGLE_SIDEBAR_EVENT,
  useGlobalShortcuts,
} from '../hooks/use-global-shortcuts.ts'
import { useHostConnection } from '../hooks/use-host-connection.ts'
import { useBackdrop } from '../hooks/use-preferences.ts'
import { useRunNotifications } from '../hooks/use-run-notifications.ts'

/** The route frame: one full-height page under the Host connection and its change feed, over the backdrop. */
export function AppShell() {
  return (
    <ToastProvider>
      <ConfirmDialogProvider>
        <AppShellContent />
      </ConfirmDialogProvider>
    </ToastProvider>
  )
}

function AppShellContent() {
  const connection = useHostConnection()
  const location = useLocation()
  const navigate = useNavigate()
  const backdrop = useRef<HTMLCanvasElement>(null)
  const feed = useChangeFeed({ enabled: connection.token.length > 0 })
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  useBackdrop(backdrop)
  useRunNotifications()

  useGlobalShortcuts({
    onOpenPalette: () => setPaletteOpen(true),
    onNewChat: () => window.dispatchEvent(new Event(NEW_CHAT_EVENT)),
    onToggleSidebar: () => window.dispatchEvent(new Event(TOGGLE_SIDEBAR_EVENT)),
    onOpenSettings: () => {
      const background = /^\/(chats\/[^/?#]+)?$/.test(location.pathname) ? location.pathname : '/'
      navigate({ pathname: '/settings', hash: location.hash }, { state: { background } })
    },
    onOpenShortcuts: () => setShortcutsOpen(true),
    onEscape: () => {
      if (paletteOpen) {
        setPaletteOpen(false)
        return true
      }
      if (shortcutsOpen) {
        setShortcutsOpen(false)
        return true
      }
      if (document.querySelector('dialog[open], [role="menu"]:not([hidden])')) return false
      window.dispatchEvent(new Event(STOP_RUN_EVENT))
      return true
    },
  })

  return (
    <>
      <canvas ref={backdrop} id="backdrop" aria-hidden="true" />
      <HostConnectionBanner
        connectionState={feed.connectionState}
        attempt={feed.attempt}
        onReconnect={feed.reconnect}
      />
      <div className="h-dvh w-full">
        <Outlet />
      </div>
      <ToastViewport />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />
      <KeyboardShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </>
  )
}
