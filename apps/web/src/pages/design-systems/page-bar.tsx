import type { ReactNode } from 'react'

/** The frame of the page of the design systems: it fills the room that is left of the navigation of the chat screen. */
export const pageClass =
  'flex h-full min-w-0 flex-1 flex-col narrow:h-[calc(100dvh-var(--navigation-height,152px))] narrow:basis-full'

/** The bar at the top of the page, with the crumbs of the page. */
export function PageBar(props: { readonly children: ReactNode }) {
  return (
    <header className="flex h-13 shrink-0 items-center gap-2 border-b border-(--line) px-6 text-(length:--t-sm)">
      {props.children}
    </header>
  )
}
