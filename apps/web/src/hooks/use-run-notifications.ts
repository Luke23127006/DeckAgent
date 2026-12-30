import type { WebSession } from '@deckagent/host-contracts'
import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useChats } from './use-chats.ts'
import { usePreferences } from './use-preferences.ts'
import { shellText } from '../text.ts'

let desktopNotificationsEnabled = false
let permissionRequested = false

/** Asks the browser once for notification permission, on the first Send gesture when desktop notifications are on. */
export function requestNotificationPermissionOnce(): void {
  if (permissionRequested || !desktopNotificationsEnabled) return
  if (typeof Notification === 'undefined') return
  if (Notification.permission !== 'default') return
  permissionRequested = true
  try {
    void Notification.requestPermission().catch(() => {})
  } catch {
    /* The browser can refuse the request without a user gesture. */
  }
}

function chatLabel(chat: WebSession): string {
  return chat.title?.trim() || shellText.notifications.untitledChat
}

function playChime(): void {
  if (typeof AudioContext === 'undefined') return
  try {
    const context = new AudioContext()
    const now = context.currentTime
    for (const [offset, frequency] of [
      [0, 660],
      [0.14, 880],
    ] as const) {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.0001, now + offset)
      gain.gain.exponentialRampToValueAtTime(0.08, now + offset + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.22)
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start(now + offset)
      oscillator.stop(now + offset + 0.24)
    }
  } catch {
    /* Audio is optional; a missing or blocked context must not stop the run notifications. */
  }
}

function setDocumentTitle(chats: readonly WebSession[]): void {
  if (chats.some(chat => chat.activeRequestStatus === 'waiting_approval'))
    document.title = shellText.notifications.approvalTitle
  else if (chats.some(chat => chat.activeRequestStatus === 'active'))
    document.title = shellText.notifications.workingTitle
  else document.title = shellText.notifications.appTitle
}

/**
 * Watches chat list transitions. It updates the document title, and when the tab is hidden or another chat is open
 * it shows a desktop notification and plays the chime according to the saved preferences.
 */
export function useRunNotifications(): void {
  const chats = useChats()
  const preferences = usePreferences()
  const navigate = useNavigate()
  const location = useLocation()
  const pathname = location.pathname
  const previous = useRef<Map<string, WebSession['activeRequestStatus']> | null>(null)
  const desktop = preferences.data?.notifications?.desktop === true
  const sound = preferences.data?.notifications?.sound === true

  useEffect(() => {
    desktopNotificationsEnabled = desktop
    return () => {
      desktopNotificationsEnabled = false
    }
  }, [desktop])

  useEffect(() => {
    const list = chats.data
    if (!list) return
    setDocumentTitle(list)
    const before = previous.current
    const current = new Map<string, WebSession['activeRequestStatus']>()
    for (const chat of list) current.set(chat.sessionId, chat.activeRequestStatus)
    previous.current = current
    if (!before) return

    for (const chat of list) {
      const old = before.get(chat.sessionId)
      const next = chat.activeRequestStatus
      const approval = old === 'active' && next === 'waiting_approval'
      const finished = (old === 'active' || old === 'waiting_approval') && next === undefined
      if (!approval && !finished) continue

      const away = document.hidden || pathname !== `/chats/${encodeURIComponent(chat.sessionId)}`
      if (!away) continue

      const title = approval ? shellText.notifications.approvalHeading : shellText.notifications.finishedHeading
      const body = approval
        ? shellText.notifications.approvalBody(chatLabel(chat))
        : shellText.notifications.finishedBody(chatLabel(chat))
      if (desktop && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const notification = new Notification(title, { body })
        const sessionId = chat.sessionId
        notification.onclick = () => {
          window.focus()
          navigate(`/chats/${encodeURIComponent(sessionId)}`)
        }
      }
      if (sound) playChime()
    }
  }, [chats.data, desktop, navigate, pathname, sound])

  useEffect(
    () => () => {
      document.title = shellText.notifications.appTitle
    },
    [],
  )
}
