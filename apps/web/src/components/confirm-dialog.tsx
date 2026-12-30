import { useEffect } from 'react'
import { shellText } from '../text.ts'
import { Button } from './ui/button.tsx'
import { Dialog } from './ui/dialog.tsx'

export interface ConfirmDialogProps {
  readonly open: boolean
  readonly title: string
  readonly description?: string | undefined
  readonly confirmLabel?: string | undefined
  readonly cancelLabel?: string | undefined
  readonly destructive?: boolean | undefined
  readonly onConfirm: () => void
  readonly onCancel: () => void
}

/** A modal glass confirmation card built on the Dialog primitive and the Button primitive. */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const { open, onCancel } = props

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onCancel()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open, onCancel])

  if (!open) return null

  return (
    <Dialog
      open={true}
      onClose={onCancel}
      aria-labelledby="confirm-dialog-title"
      aria-describedby={props.description ? 'confirm-dialog-description' : undefined}
      onCancel={event => {
        event.preventDefault()
        onCancel()
      }}
    >
      <div className="grid gap-3 p-5 narrow:p-4">
        <h2 id="confirm-dialog-title" className="m-0 text-base font-semibold">
          {props.title}
        </h2>
        {props.description && (
          <p id="confirm-dialog-description" className="m-0 text-sm text-muted-foreground">
            {props.description}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="default" onClick={onCancel}>
            {props.cancelLabel ?? shellText.confirm.cancel}
          </Button>
          <Button type="button" variant={props.destructive ? 'destructive' : 'primary'} onClick={props.onConfirm}>
            {props.confirmLabel ?? shellText.confirm.defaultConfirm}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
