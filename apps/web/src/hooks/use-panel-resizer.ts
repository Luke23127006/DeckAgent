import type { RefObject } from 'react'
import { useEffect, useRef } from 'react'

export interface PanelBounds {
  readonly minimum: number
  readonly maximum: number
}

interface Drag {
  readonly pointer: number
  readonly start: number
  readonly width: number
  readonly overlay: HTMLElement
  readonly control: AbortController
}

const compactWidth = 720

function deckBounds(container: HTMLElement): PanelBounds {
  const navigation = document.querySelector('.chat-navigation')?.getBoundingClientRect().width ?? 0
  const maximum = Math.max(
    1,
    Math.floor(
      Math.min(1000, innerWidth - navigation - 320, Number.parseFloat(getComputedStyle(container).maxWidth) || 1000),
    ),
  )
  return { minimum: Math.min(320, maximum), maximum }
}

interface ResizerOptions {
  /** The width at the start. `undefined` leaves the width to the stylesheet until the user drags the divider. */
  readonly initial: number | undefined
  readonly save: (width: number) => void
  readonly valueText: (width: number) => string
  /** `start`: the divider is on the left edge of a panel on the right. `end`: on the right edge of a panel on the left. */
  readonly side?: 'start' | 'end'
  /** The least and the most width. The default keeps a slide deck between 320 pixels and the space that the conversation leaves free. */
  readonly bounds?: (panel: HTMLElement) => PanelBounds
  /** A double press on the divider calls it, and the panel goes back to the width of the stylesheet. Without it the divider has no reset. */
  readonly reset?: () => void
  /** True while the panel has a width of its own, for example a collapsed navigation. The divider then does nothing. */
  readonly disabled?: boolean
}

/**
 * The divider on one edge of a side panel. A drag or the arrow keys change the width of the panel; the width stays
 * between the bounds. `save` keeps the width after a drag or a key. The narrow layout stacks the panel, so the divider
 * does nothing there. The panel starts at `initial` once.
 */
export function usePanelResizer(options: ResizerOptions): {
  readonly container: RefObject<HTMLElement | null>
  readonly divider: RefObject<HTMLDivElement | null>
} {
  const container = useRef<HTMLElement>(null)
  const divider = useRef<HTMLDivElement>(null)
  const latest = useRef(options)
  const refresh = useRef<(() => void) | undefined>(undefined)
  useEffect(() => {
    latest.current = options
  })

  useEffect(() => {
    const panel = container.current
    const handle = divider.current
    if (!panel || !handle) return

    const save = (width: number) => latest.current.save(width)
    const valueText = (width: number) => latest.current.valueText(width)
    const inactive = () => !!latest.current.disabled || innerWidth <= compactWidth
    const limits = () => (latest.current.bounds ?? deckBounds)(panel)
    // A drag to the right makes a panel on the left wider, and a panel on the right narrower.
    const direction = () => (latest.current.side === 'end' ? 1 : -1)
    let preferred = latest.current.initial
    let drag: Drag | undefined
    const render = () => {
      const { minimum, maximum } = limits()
      if (!inactive() && preferred !== undefined)
        panel.style.width = `${Math.round(Math.max(minimum, Math.min(maximum, preferred)))}px`
      else panel.style.removeProperty('width')
      const width = Math.round(panel.getBoundingClientRect().width)
      handle.tabIndex = inactive() ? -1 : 0
      handle.setAttribute('aria-valuemin', String(minimum))
      handle.setAttribute('aria-valuemax', String(maximum))
      handle.setAttribute('aria-valuenow', String(width))
      handle.setAttribute('aria-valuetext', valueText(width))
    }
    refresh.current = render
    const resize = (width: number) => {
      const { minimum, maximum } = limits()
      preferred = Math.round(Math.max(minimum, Math.min(maximum, width)))
      render()
    }
    const finish = () => {
      if (!drag) return
      const active = drag
      drag = undefined
      active.control.abort()
      active.overlay.remove()
      document.body.classList.remove('deck-resizing')
      if (preferred !== undefined) save(preferred)
    }
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || !event.isPrimary || inactive() || drag) return

      event.preventDefault()
      handle.focus()
      const overlay = document.createElement('div')
      overlay.className = 'deck-resize-overlay'
      const control = new AbortController()
      const session: Drag = {
        pointer: event.pointerId,
        start: event.clientX,
        width: panel.getBoundingClientRect().width,
        overlay,
        control,
      }
      drag = session
      document.body.classList.add('deck-resizing')
      document.body.append(overlay)

      // The window listens, not the divider: a pointer capture can be lost over the opaque iframe of a slide.
      window.addEventListener(
        'pointermove',
        move => {
          if (drag?.pointer !== move.pointerId) return
          if (!move.buttons) {
            finish()
            return
          }
          resize(session.width + direction() * (move.clientX - session.start))
        },
        { capture: true, signal: control.signal },
      )

      window.addEventListener(
        'pointerup',
        release => {
          if (drag?.pointer !== release.pointerId) return
          // The last move can be merged or left out, so the release position sets the width before the save.
          resize(session.width + direction() * (release.clientX - session.start))
          finish()
        },
        { capture: true, signal: control.signal },
      )

      window.addEventListener('pointercancel', finish, { capture: true, signal: control.signal })
      window.addEventListener('blur', finish, { signal: control.signal })
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (inactive()) return

      const current = panel.getBoundingClientRect().width
      const { minimum, maximum } = limits()
      const step = event.shiftKey ? 64 : 16
      const grow = direction() === 1 ? 'ArrowRight' : 'ArrowLeft'
      const shrink = direction() === 1 ? 'ArrowLeft' : 'ArrowRight'
      const width =
        event.key === grow
          ? current + step
          : event.key === shrink
            ? current - step
            : event.key === 'Home'
              ? minimum
              : event.key === 'End'
                ? maximum
                : undefined
      if (width === undefined) return

      event.preventDefault()
      resize(width)
      if (preferred !== undefined) save(preferred)
    }
    const onDoubleClick = () => {
      if (inactive() || !latest.current.reset) return

      preferred = undefined
      latest.current.reset()
      render()
    }
    const onWindowResize = () => {
      finish()
      render()
    }
    handle.addEventListener('pointerdown', onPointerDown)
    handle.addEventListener('keydown', onKeyDown)
    handle.addEventListener('dblclick', onDoubleClick)
    window.addEventListener('resize', onWindowResize)
    window.addEventListener('pagehide', finish)
    render()
    const frame = requestAnimationFrame(render)

    return () => {
      cancelAnimationFrame(frame)
      finish()
      refresh.current = undefined
      handle.removeEventListener('pointerdown', onPointerDown)
      handle.removeEventListener('keydown', onKeyDown)
      handle.removeEventListener('dblclick', onDoubleClick)
      window.removeEventListener('resize', onWindowResize)
      window.removeEventListener('pagehide', finish)
    }
  }, [])

  // A panel that becomes inactive gives its width back to the stylesheet, and takes it again when it is active.
  const wasDisabled = useRef(options.disabled)
  useEffect(() => {
    if (wasDisabled.current === options.disabled) return

    wasDisabled.current = options.disabled
    refresh.current?.()
  })
  return { container, divider }
}
