import type { ComponentProps } from 'react'
import { cn } from './cn.ts'

/**
 * The floating surface of a menu: glass with a hairline, a pop shadow and the blur of apps/web/DESIGN.md, so the text
 * under the menu does not show through. The caller sets `role`, the position and the props of `useMenu`.
 */
export function MenuSurface({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      {...props}
      className={cn(
        'fixed z-50 grid grid-cols-1 gap-0.5 overflow-auto rounded-2xl border border-(--edge) bg-(--card) p-1 text-(length:--t-sm) text-(--ink) shadow-(--pop) [-webkit-backdrop-filter:var(--blur)] [backdrop-filter:var(--blur)] transition-[opacity,transform] duration-150 ease-(--ease-out) data-[side=above]:origin-bottom-right data-[side=below]:origin-top-right starting:scale-95 starting:opacity-0 motion-reduce:transition-none',
        className,
      )}
    />
  )
}
