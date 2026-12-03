import type { ComponentProps } from 'react'
import { useEffect, useRef } from 'react'
import { cn } from './cn.ts'

type DialogProps = Omit<ComponentProps<'dialog'>, 'open' | 'onClose' | 'ref'> & {
  readonly open: boolean
  /** Called when the dialog closes: on Escape, on a press on the dimmed screen, or after `open` becomes false. */
  readonly onClose: () => void
}

/**
 * A modal glass card over the dimmed screen, on the native dialog element. The browser keeps the focus in the card and
 * closes it on Escape. A press on the dimmed screen around the card also closes it.
 */
function Dialog({ open, onClose, className, children, ...props }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const node = ref.current
    if (!node) return

    if (open && !node.open) node.showModal()
    else if (!open && node.open) node.close()
  }, [open])

  // The layout classes go on a child: a display utility on the dialog element would show it while it is closed.
  return (
    <dialog
      ref={ref}
      data-slot="dialog"
      className={cn(
        'm-auto box-border max-h-[calc(100dvh-32px)] w-[min(440px,calc(100vw-32px))] overflow-auto rounded-lg border border-edge bg-card p-0 text-card-foreground shadow-pop transition-[opacity,transform] duration-200 ease-(--ease-out) backdrop:bg-scrim [-webkit-backdrop-filter:var(--blur)] [backdrop-filter:var(--blur)] starting:open:scale-95 starting:open:opacity-0 motion-reduce:transition-none',
        className,
      )}
      onClose={onClose}
      onMouseDown={event => {
        // A press on the dimmed screen closes the dialog. A press that starts in the card does not.
        if (event.target === event.currentTarget) event.currentTarget.close()
      }}
      {...props}
    >
      {children}
    </dialog>
  )
}

export { Dialog }
