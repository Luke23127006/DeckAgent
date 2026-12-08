import type { Location } from 'react-router'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router'
import { AppShell } from './layouts/app-shell.tsx'
import { ChatPage } from './pages/chat/chat-page.tsx'
import { LibrarySlotContext } from './hooks/use-design-systems.ts'
import { DesignSystemsPage } from './pages/design-systems/design-systems-page.tsx'
import { HomePage } from './pages/home/home-page.tsx'
import { SettingsDialog, settingsBackground } from './pages/settings/settings-page.tsx'

/**
 * The declarative route tree of the Browser. `/settings` is a dialog and `/design-systems` is a page in the frame of the chat screen: the
 * screen that opened it stays mounted, so its chat and draft are not opened again. A reload of either shows the screen of the saved history
 * state.
 */
export function AppRoutes() {
  const location = useLocation()
  const navigate = useNavigate()
  const settings = location.pathname === '/settings'
  const designSystems = location.pathname === '/design-systems'
  const behind: Location =
    settings || designSystems ? { ...location, pathname: settingsBackground(location.state), state: null } : location
  const library = designSystems
    ? {
        page: <DesignSystemsPage background={behind.pathname} />,
        leave: () => navigate({ pathname: behind.pathname, hash: location.hash }, { replace: true }),
      }
    : undefined
  return (
    <>
      <LibrarySlotContext value={library}>
        <Routes location={behind}>
          <Route element={<AppShell />}>
            <Route index element={<HomePage />} />
            <Route path="/chats/:sessionId" element={<ChatPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </LibrarySlotContext>
      {settings && <SettingsDialog />}
    </>
  )
}
