import { createContext, type ReactNode, useContext } from 'react'
import { createPortal } from 'react-dom'

/** Keeps the navigation and primary action above the scrolling page. */
export const ToolbarSlot = createContext<HTMLElement | null>(null)

export function SetupToolbar(props: {
  readonly title: string
  readonly lead: ReactNode
  readonly notice?: string | undefined
  readonly children: ReactNode
}) {
  const slot = useContext(ToolbarSlot)
  if (!slot) return null
  return createPortal(
    <header className="flex min-h-13 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border px-4 py-2 sm:px-6">
      {props.lead}
      <h2 className="order-last m-0 w-full min-w-0 truncate text-base font-semibold lg:order-none lg:w-auto lg:flex-1">
        {props.title}
      </h2>
      <div className="ml-auto">{props.children}</div>
      {props.notice && (
        <p role="status" className="order-last m-0 w-full text-center text-sm text-(--mut)">
          {props.notice}
        </p>
      )}
    </header>,
    slot,
  )
}
