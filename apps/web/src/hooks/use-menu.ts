import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, RefObject } from 'react'

/**
 * What a menu needs from the screen: its width in pixels, and the edge of its button that it lines up with. A menu
 * lines up with the right edge of its button unless `align` is `start`.
 */
export interface MenuOptions {
  readonly width: number
  readonly align?: 'start' | 'end'
}

export interface Menu {
  readonly open: boolean
  /** Opens the menu below or above its button, or below or above `anchor` when a button of a list row opens it. */
  readonly show: (anchor?: HTMLElement) => void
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

const items = ['menuitem', 'menuitemradio', 'menuitemcheckbox']
  .map(role => `[role=${role}]:not([aria-disabled=true]):not(:disabled)`)
  .join(',')

/** The items of a menu that can take the focus: not disabled, and not inside a hidden part of the menu. */
function rowsOf(root: HTMLElement | null): HTMLElement[] {
  return [...(root?.querySelectorAll<HTMLElement>(items) ?? [])].filter(row => !row.closest('[hidden]'))
}

/** Gives the focus to the item in use, or else to the first item, of the part of the menu that shows. */
export function focusMenuItem(root: HTMLElement | null): void {
  const rows = rowsOf(root)
  ;(rows.find(row => row.getAttribute('aria-checked') === 'true') ?? rows[0])?.focus()
}

const gap = 4
const edge = 8

/**
 * Open state, position and keyboard of a menu that hangs from a button. The menu stays in the page while it is
 * closed, so a script can still reach its items. It closes on Escape (focus returns to the button), on a press
 * outside it, on Tab and on a resize. The arrow keys, Home and End move between its items.
 */
export function useMenu(options: MenuOptions): Menu {
  const { width: menuWidth, align = 'end' } = options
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
  const show = useCallback(
    (anchor?: HTMLElement) => {
      const box = (anchor ?? trigger.current)?.getBoundingClientRect()
      if (box) {
        const width = Math.min(menuWidth, innerWidth - edge * 2)
        const above = box.top > innerHeight / 2
        setPlacement({
          side: above ? 'above' : 'below',
          style: {
            width,
            left: Math.max(edge, Math.min(align === 'start' ? box.left : box.right - width, innerWidth - width - edge)),
            ...(above
              ? { bottom: innerHeight - box.top + gap, maxHeight: box.top - gap - edge }
              : { top: box.bottom + gap, maxHeight: innerHeight - box.bottom - gap - edge }),
          },
        })
      }
      setOpen(true)
    },
    [menuWidth, align],
  )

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
    // The item in use takes the focus, or the first item, so the keyboard works at once.
    focusMenuItem(menu.current)

    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('resize', onResize)
    }
  }, [open, close])

  return {
    open,
    show,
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

        // The arrows move inside the menu that holds the focus: the menu itself, or a list that opens beside it.
        const active = document.activeElement
        const scope =
          active instanceof HTMLElement && menu.current?.contains(active)
            ? active.closest<HTMLElement>('[role=menu]')
            : null
        const rows = rowsOf(scope ?? menu.current)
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
