import type { Location } from 'react-router'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { AppShell } from './layouts/app-shell.tsx'
import { ChatPage } from './pages/chat/chat-page.tsx'
import { DesignSystemsDialog } from './pages/design-systems/design-systems-page.tsx'
import { HomePage } from './pages/home/home-page.tsx'
import { SettingsDialog, settingsBackground } from './pages/settings/settings-page.tsx'

/**
 * The declarative route tree of the Browser. `/settings` and `/design-systems` are dialogs: the screen that opened it stays mounted behind
 * it, so its chat and draft are not opened again. A reload of `/settings` shows the screen of the saved history state.
 */
export function AppRoutes() {
  const location = useLocation()
  const settings = location.pathname === '/settings'
  const designSystems = location.pathname === '/design-systems'
  const behind: Location =
    settings || designSystems ? { ...location, pathname: settingsBackground(location.state), state: null } : location
  return (
    <>
      <Routes location={behind}>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="/chats/:sessionId" element={<ChatPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      {settings && <SettingsDialog />}
      {designSystems && <DesignSystemsDialog />}
    </>
  )
}
