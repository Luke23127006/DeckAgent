import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, RefObject } from 'react'

/** What a menu needs from the screen: its width in pixels. The menu lines up with the right edge of its button. */
export interface MenuOptions {
  readonly width: number
}

export interface Menu {
  readonly open: boolean
  readonly close: (restoreFocus?: boolean) => void
  readonly triggerProps: {
    readonly ref: RefObject<HTMLButtonElement | null>
    readonly 'aria-expanded': boolean
    readonly onClick: () => void
    readonly onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void
  }
  readonly menuProps: {
    readonly ref: RefObject<HTMLDivElement | null>
    readonly hidden: boolean
    readonly style: CSSProperties
    readonly 'data-side': 'above' | 'below'
    readonly onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void
  }
}

const items = '[role=menuitem]:not([aria-disabled=true])'
const gap = 4
const edge = 8

/**
 * Open state, position and keyboard of a menu that hangs from a button. The menu stays in the page while it is
 * closed, so a script can still reach its items. It closes on Escape (focus returns to the button), on a press
 * outside it, on Tab and on a resize. The arrow keys, Home and End move between its items.
 */
export function useMenu(options: MenuOptions): Menu {
  const { width: menuWidth } = options
  const [open, setOpen] = useState(false)
  const [placement, setPlacement] = useState<{ readonly style: CSSProperties; readonly side: 'above' | 'below' }>({
    style: {},
    side: 'below',
  })
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const close = useCallback((restoreFocus = false) => {
    setOpen(false)
    if (restoreFocus) trigger.current?.focus()
  }, [])
  const show = useCallback(() => {
    const box = trigger.current?.getBoundingClientRect()
    if (box) {
      const width = Math.min(menuWidth, innerWidth - edge * 2)
      const above = box.top > innerHeight / 2
      setPlacement({
        side: above ? 'above' : 'below',
        style: {
          width,
          left: Math.max(edge, Math.min(box.right - width, innerWidth - width - edge)),
          ...(above
            ? { bottom: innerHeight - box.top + gap, maxHeight: box.top - gap - edge }
            : { top: box.bottom + gap, maxHeight: innerHeight - box.bottom - gap - edge }),
        },
      })
    }
    setOpen(true)
  }, [menuWidth])

  useEffect(() => {
    if (!open) return

    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') close(true)
    }
    const onPointer = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && !menu.current?.contains(target) && !trigger.current?.contains(target)) close()
    }
    const onResize = () => close()
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    window.addEventListener('resize', onResize)
    // The first item takes the focus, so the keyboard works at once.
    menu.current?.querySelector<HTMLElement>(items)?.focus()

    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('resize', onResize)
    }
  }, [open, close])

  return {
    open,
    close,
    triggerProps: {
      ref: trigger,
      'aria-expanded': open,
      onClick: () => (open ? close() : show()),
      onKeyDown: event => {
        if (open || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return

        event.preventDefault()
        show()
      },
    },
    menuProps: {
      ref: menu,
      hidden: !open,
      style: placement.style,
      'data-side': placement.side,
      onKeyDown: event => {
        if (event.key === 'Tab') return close(true)

        const rows = [...(menu.current?.querySelectorAll<HTMLElement>(items) ?? [])]
        const index = rows.findIndex(row => row === document.activeElement)
        const target =
          event.key === 'ArrowDown'
            ? rows[(index + 1) % rows.length]
            : event.key === 'ArrowUp'
              ? rows[index <= 0 ? rows.length - 1 : index - 1]
              : event.key === 'Home'
                ? rows[0]
                : event.key === 'End'
                  ? rows.at(-1)
                  : undefined
        if (!target) return

        event.preventDefault()
        target.focus()
      },
    },
  }
}
