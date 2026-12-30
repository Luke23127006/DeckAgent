import { Upload } from 'lucide-react'
import { composerUploadText } from '../text.ts'

/** The visual target of the chat window while files are dragged over it. */
export function DropOverlay(props: { readonly active: boolean }) {
  if (!props.active) return null
  return (
    <div
      data-slot="drop-overlay"
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-scrim p-6"
    >
      <div className="flex flex-col items-center gap-2 rounded-lg border border-edge bg-card px-6 py-5 text-center shadow-pop">
        <Upload size={22} strokeWidth={1.75} aria-hidden className="text-accent-foreground" />
        <p className="m-0 text-base font-semibold text-foreground">{composerUploadText.dropTitle}</p>
        <p className="m-0 max-w-80 text-xs text-muted-foreground">{composerUploadText.dropHint}</p>
      </div>
    </div>
  )
}
