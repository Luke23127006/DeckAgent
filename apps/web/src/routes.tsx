import type { Location } from 'react-router'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { ToastViewport } from './components/toast-viewport.tsx'
import { ToastProvider } from './contexts/toast-context.tsx'
import { AppShell } from './layouts/app-shell.tsx'
import { ChatPage } from './pages/chat/chat-page.tsx'
import { HomePage } from './pages/home/home-page.tsx'
import { SettingsDialog, settingsBackground } from './pages/settings/settings-page.tsx'

/**
 * The declarative route tree of the Browser. `/settings` and `/settings/:section` are one dialog: the screen that
 * opened it stays mounted behind it, so its chat and draft are not opened again. A reload shows the screen of the
 * saved history state.
 */
export function AppRoutes() {
  const location = useLocation()
  const settings = /^\/settings(?:\/[^/]+)?$/.test(location.pathname)
  const behind: Location = settings
    ? { ...location, pathname: settingsBackground(location.state), state: null }
    : location
  return (
    <ToastProvider>
      <Routes location={behind}>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="/chats/:sessionId" element={<ChatPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      {settings ? <SettingsDialog /> : <ToastViewport />}
    </ToastProvider>
  )
}
