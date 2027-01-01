import { Check } from 'lucide-react'
import { createContext, type ReactNode, useContext } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../../../components/ui/cn.ts'
import { designSystemSetupText as text } from '../../../text.ts'

/** Keeps the navigation and primary action above the scrolling page. */
export const ToolbarSlot = createContext<HTMLElement | null>(null)

export function SetupToolbar(props: {
  readonly title: string
  readonly step?: 0 | 1 | 2
  readonly lead: ReactNode
  readonly notice?: string | undefined
  /** Why the last action failed. It is here because this header stays in view when the page scrolls. */
  readonly alert?: string | undefined
  readonly children: ReactNode
}) {
  const slot = useContext(ToolbarSlot)
  if (!slot) return null
  const step = props.step
  return createPortal(
    <header className="grid min-h-15 grid-cols-[1fr_auto_1fr] items-center gap-x-3 gap-y-1.5 border-b border-border bg-card px-4 py-2.5 sm:px-6">
      <div className="flex min-w-0 items-center gap-2 justify-self-start">{props.lead}</div>
      {step !== undefined ? (
        <div className="flex items-center gap-2.5 text-sm font-medium text-muted-foreground sm:gap-3.5">
          {text.steps.map((label, index) => {
            const current = index === step
            const done = index < step
            return (
              <div key={label} className="contents">
                {index > 0 && <span aria-hidden className="hidden h-px w-6 bg-border sm:block" />}
                <div
                  aria-current={current ? 'step' : undefined}
                  className={cn(
                    'flex items-center gap-1.5',
                    !current && 'hidden sm:flex',
                    current && 'font-semibold text-foreground',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold',
                      current && 'bg-primary text-primary-foreground',
                      done && 'bg-accent text-accent-foreground',
                      !current && !done && 'bg-muted text-muted-foreground',
                    )}
                  >
                    {done ? <Check size={13} strokeWidth={2.2} aria-hidden /> : index + 1}
                  </span>
                  <span>{label}</span>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <h2 className="m-0 min-w-0 truncate text-base font-semibold">{props.title}</h2>
      )}
      <div className="flex min-w-0 items-center gap-2 justify-self-end">{props.children}</div>
      {props.alert && (
        <p role="alert" className="col-span-3 m-0 text-center text-sm text-destructive wrap-anywhere">
          {props.alert}
        </p>
      )}
      {props.notice && (
        <p role="status" className="col-span-3 m-0 text-center text-sm text-muted-foreground">
          {props.notice}
        </p>
      )}
    </header>,
    slot,
  )
}
