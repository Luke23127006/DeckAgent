import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'

export type ToastKind = 'info' | 'success' | 'error'

export interface ToastAction {
  readonly label: string
  readonly onClick: () => void
}

export interface ToastInput {
  readonly kind: ToastKind
  readonly title: string
  readonly description?: string
  readonly action?: ToastAction
  readonly durationMs?: number
}

export interface ToastItem extends ToastInput {
  readonly id: number
}

export interface ToastController {
  readonly toasts: readonly ToastItem[]
  readonly push: (input: ToastInput) => number
  readonly dismiss: (id: number) => void
}

const defaultDurationMs = 4500
const errorDurationMs = 8000

const ToastContext = createContext<ToastController>({
  toasts: [],
  push: () => 0,
  dismiss: () => {},
})

/** Shows accessible notifications over the shell. A missing provider makes the calls safe no-ops. */
export function ToastProvider(props: { readonly children: ReactNode }) {
  const [toasts, setToasts] = useState<readonly ToastItem[]>([])
  const nextId = useRef(1)
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>())

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id)
    if (timer !== undefined) {
      clearTimeout(timer)
      timers.current.delete(id)
    }
    setToasts(current => current.filter(toast => toast.id !== id))
  }, [])

  const push = useCallback((input: ToastInput) => {
    const id = nextId.current
    nextId.current += 1
    const toast: ToastItem = { ...input, id }
    setToasts(current => [...current, toast])
    const duration = input.durationMs ?? (input.kind === 'error' ? errorDurationMs : defaultDurationMs)
    if (duration > 0) {
      const timer = setTimeout(() => {
        timers.current.delete(id)
        setToasts(current => current.filter(item => item.id !== id))
      }, duration)
      timers.current.set(id, timer)
    }
    return id
  }, [])

  useEffect(() => {
    const scheduled = timers.current
    return () => {
      for (const timer of scheduled.values()) clearTimeout(timer)
      scheduled.clear()
    }
  }, [])

  const value = useMemo<ToastController>(() => ({ toasts, push, dismiss }), [toasts, push, dismiss])

  return <ToastContext.Provider value={value}>{props.children}</ToastContext.Provider>
}

/** Returns the toast controller. Components outside a ToastProvider get a safe no-op controller. */
export function useToast(): ToastController {
  return useContext(ToastContext)
}
