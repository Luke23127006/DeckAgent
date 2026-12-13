import { createContext, type ReactNode, useContext } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../../../components/ui/cn.ts'
import { InfoTip } from '../info-tip.tsx'

/** The place under the scroll area where the footer of the step shows. */
export const FooterSlot = createContext<HTMLElement | null>(null)

/**
 * The bar under a step: the actions are at the right and a note is next to them. It spans the room of the page, and
 * its content has the width of the page.
 */
export function SetupFooter(props: {
  readonly lead?: ReactNode
  readonly note?: string
  readonly notice?: string | undefined
  readonly alignEnd?: boolean
  readonly children: ReactNode
}) {
  const slot = useContext(FooterSlot)
  if (!slot) return null
  return createPortal(
    <footer className="border-t border-(--line) bg-(--fill)">
      <div className="mx-auto flex w-full max-w-252 flex-wrap items-center gap-3 px-6 py-3">
        {props.lead}
        <div className={cn('flex min-w-0 flex-1 items-center gap-2', props.alignEnd && 'justify-end')}>
          {props.notice && <p className="m-0 text-xs text-(--mut)">{props.notice}</p>}
          {props.note && <InfoTip text={props.note} />}
        </div>
        {props.children}
      </div>
    </footer>,
    slot,
  )
}
