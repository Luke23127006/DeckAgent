import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ConfirmDialog } from '../components/confirm-dialog.tsx'

export interface ConfirmOptions {
  readonly title: string
  readonly description?: string
  readonly confirmLabel?: string
  readonly cancelLabel?: string
  readonly destructive?: boolean
}

export type ConfirmDialogFn = (options: ConfirmOptions) => Promise<boolean>

export interface ConfirmDialogController {
  readonly confirm: ConfirmDialogFn
}

interface PendingConfirm extends ConfirmOptions {
  readonly resolve: (value: boolean) => void
}

const ConfirmDialogContext = createContext<ConfirmDialogController>({
  confirm: async () => false,
})

/** Shows one ConfirmDialog at a time and resolves the promise of the caller with the user's choice. */
export function ConfirmDialogProvider(props: { readonly children: ReactNode }) {
  const [request, setRequest] = useState<PendingConfirm | null>(null)
  const active = useRef<PendingConfirm | null>(null)
  const queue = useRef<PendingConfirm[]>([])

  const showNext = useCallback(() => {
    if (!active.current) active.current = queue.current.shift() ?? null
    setRequest(active.current)
  }, [])

  const confirm = useCallback<ConfirmDialogFn>(
    options =>
      new Promise<boolean>(resolve => {
        queue.current.push({ ...options, resolve })
        showNext()
      }),
    [showNext],
  )

  const settle = useCallback(
    (value: boolean) => {
      const current = active.current
      active.current = null
      current?.resolve(value)
      showNext()
    },
    [showNext],
  )

  const value = useMemo<ConfirmDialogController>(() => ({ confirm }), [confirm])

  return (
    <ConfirmDialogContext.Provider value={value}>
      {props.children}
      <ConfirmDialog
        open={request !== null}
        {...(request
          ? {
              title: request.title,
              description: request.description,
              confirmLabel: request.confirmLabel,
              cancelLabel: request.cancelLabel,
              destructive: request.destructive,
            }
          : { title: '' })}
        onConfirm={() => settle(true)}
        onCancel={() => settle(false)}
      />
    </ConfirmDialogContext.Provider>
  )
}

/** Returns the confirmation controller. Components outside a provider resolve false without a native browser prompt. */
export function useConfirmDialog(): ConfirmDialogController {
  return useContext(ConfirmDialogContext)
}
