import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react'
import { useToast } from '../contexts/toast-context.tsx'
import { shellText } from '../text.ts'
import { Button } from './ui/button.tsx'
import { cn } from './ui/cn.ts'

/** The stack of toasts over the shell. It is fixed so it never pushes the page or the h-dvh layout. */
export function ToastViewport() {
  const toast = useToast()
  return (
    <div
      data-slot="toast-viewport"
      aria-label={shellText.toast.viewport}
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(360px,calc(100vw-32px))] flex-col gap-2"
    >
      {toast.toasts.map(item => {
        const error = item.kind === 'error'
        const Icon = error ? TriangleAlert : item.kind === 'success' ? CheckCircle2 : Info
        return (
          <div
            key={item.id}
            role={error ? 'alert' : 'status'}
            aria-live="polite"
            data-slot="toast"
            data-kind={item.kind}
            className={cn(
              'pointer-events-auto grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2.5 rounded-lg border border-border bg-card p-3 text-sm text-card-foreground shadow-pop',
            )}
          >
            <Icon
              size={16}
              strokeWidth={1.75}
              aria-hidden
              className={cn('mt-0.5 shrink-0', error ? 'text-destructive' : 'text-muted-foreground')}
            />
            <div className="grid min-w-0 gap-0.5">
              <p className="m-0 text-sm font-semibold">{item.title}</p>
              {item.description && <p className="m-0 text-xs text-muted-foreground">{item.description}</p>}
              {item.action && (
                <div className="mt-1">
                  <Button
                    type="button"
                    variant="link"
                    size="compact"
                    onClick={() => {
                      item.action?.onClick()
                      toast.dismiss(item.id)
                    }}
                  >
                    {item.action.label}
                  </Button>
                </div>
              )}
            </div>
            <Button
              type="button"
              variant="close"
              size="icon"
              aria-label={shellText.toast.dismiss}
              title={shellText.toast.dismiss}
              onClick={() => toast.dismiss(item.id)}
            >
              <X size={14} strokeWidth={1.75} aria-hidden />
            </Button>
          </div>
        )
      })}
    </div>
  )
}
