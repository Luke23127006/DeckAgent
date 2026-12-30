import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'
import { ChatScreen } from '../../components/chat-screen.tsx'
import { useToast } from '../../contexts/toast-context.tsx'
import { appText } from '../../text.ts'

/** The home route: the shell plus a toast when a chat URL had no chat to open. */
export function HomePage() {
  const state: unknown = useLocation().state
  const missingChat =
    typeof state === 'object' && state !== null && 'missingChat' in state && state.missingChat === true
  const toast = useToast()
  const shown = useRef(false)

  useEffect(() => {
    if (!missingChat || shown.current) return
    shown.current = true
    toast.push({ kind: 'info', title: appText.missingChat })
  }, [missingChat, toast])

  return <ChatScreen />
}
