import { useLayoutEffect } from 'react'
import { useConfirmDialog } from '../contexts/confirm-dialog-context.tsx'
import { settingsText } from '../text.ts'

let guardNavigation: ((event: PopStateEvent) => void) | undefined

export function installSettingsNavigation(): void {
  // React Router can unmount a route inside its popstate listener. Register this listener before the router starts.
  window.addEventListener('popstate', event => guardNavigation?.(event), true)
}

function historyIndex(): number | undefined {
  const state: unknown = window.history.state
  return state && typeof state === 'object' && 'idx' in state && typeof state.idx === 'number' ? state.idx : undefined
}

export function useSettingsNavigation(dirty: boolean, busy: boolean): void {
  const { confirm } = useConfirmDialog()

  useLayoutEffect(() => {
    if (!dirty && !busy) return

    const index = historyIndex()
    let restoring = false
    let replaying = false
    let asking = false
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
    }
    function popstate(event: PopStateEvent) {
      if (replaying) {
        replaying = false
        return
      }
      if (restoring) {
        restoring = false
        event.stopImmediatePropagation()
        return
      }

      const next = historyIndex()
      if (index === undefined || next === undefined || index === next) return
      event.stopImmediatePropagation()
      if (busy) {
        restoring = true
        window.history.go(index - next)
        return
      }
      if (asking) {
        restoring = true
        window.history.go(index - next)
        return
      }

      asking = true
      void confirm({
        title: settingsText.discardTitle,
        description: settingsText.discardDescription,
        confirmLabel: settingsText.discardConfirm,
        destructive: true,
      }).then(approved => {
        asking = false
        if (approved) {
          replaying = true
          window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }))
          return
        }
        restoring = true
        window.history.go(index - next)
      })
    }
    guardNavigation = popstate
    window.addEventListener('beforeunload', beforeUnload)

    return () => {
      if (guardNavigation === popstate) guardNavigation = undefined
      window.removeEventListener('beforeunload', beforeUnload)
    }
  }, [dirty, busy, confirm])
}
