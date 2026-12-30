// Checks the divider of a side panel: the arrow keys, Home and End, the bounds, the reset by a double press, and a panel
// that is inactive. The slide deck uses the same hook on the other edge, so its defaults are checked too.
// Runs in Vitest and jsdom. jsdom has no layout, so the test gives the panel a width from its inline style, or 236 pixels
// when the stylesheet decides. A drag with the pointer needs a real layout; the browser test checks it.
// Run: corepack pnpm@11.28.5 test:web
// Expected values are the widths that the user sees: 16 pixels for an arrow key, 64 with Shift, 200 to 480 for the
// navigation, 320 up to the space that the conversation leaves for a slide deck.
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { usePanelResizer } from '../../src/hooks/use-panel-resizer.ts'

type Options = Parameters<typeof usePanelResizer>[0]

function Panel(props: { readonly options: Options }) {
  const { container, divider } = usePanelResizer(props.options)
  return (
    <aside ref={container} data-testid="panel">
      <div ref={divider} role="separator" aria-label="Resize" />
    </aside>
  )
}

const navigation = { minimum: 200, maximum: 480 }

function options(overrides: Partial<Options> = {}): Options {
  return { initial: undefined, save: vi.fn(), valueText: width => `${width} pixels`, ...overrides }
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const width = Number.parseFloat(this.style.width) || 236
    return { width, height: 600, top: 0, left: 0, right: width, bottom: 600, x: 0, y: 0, toJSON: () => ({}) }
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const panel = () => screen.getByTestId('panel')

const press = (key: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(screen.getByRole('separator'), { key, ...init })

it('leaves the width to the stylesheet until the user changes it, and says the width and the bounds', () => {
  render(<Panel options={options({ side: 'end', bounds: () => navigation })} />)
  expect(panel().style.width).toBe('')
  const divider = screen.getByRole('separator')
  expect(divider).toHaveAttribute('aria-valuenow', '236')
  expect(divider).toHaveAttribute('aria-valuemin', '200')
  expect(divider).toHaveAttribute('aria-valuemax', '480')
  expect(divider).toHaveAttribute('aria-valuetext', '236 pixels')
  expect(divider).toHaveAttribute('tabindex', '0')
})

it('makes a panel on the left wider with the right arrow and narrower with the left arrow, and keeps each width', () => {
  const save = vi.fn()
  render(<Panel options={options({ side: 'end', bounds: () => navigation, save })} />)
  press('ArrowRight')
  expect(panel().style.width).toBe('252px')
  press('ArrowRight', { shiftKey: true })
  expect(panel().style.width).toBe('316px')
  press('ArrowLeft')
  expect(panel().style.width).toBe('300px')
  expect(save.mock.calls.map(call => call[0])).toEqual([252, 316, 300])
})

it('stops at the bounds, and Home and End go to them', () => {
  render(<Panel options={options({ side: 'end', bounds: () => navigation })} />)
  press('Home')
  expect(panel().style.width).toBe('200px')
  press('ArrowLeft', { shiftKey: true })
  expect(panel().style.width).toBe('200px')
  press('End')
  expect(panel().style.width).toBe('480px')
  press('ArrowRight', { shiftKey: true })
  expect(panel().style.width).toBe('480px')
})

it('keeps the rules of the slide deck on the right edge: the left arrow makes it wider, within 320 pixels and the free space', () => {
  const save = vi.fn()
  render(<Panel options={options({ initial: 400, save })} />)
  expect(panel().style.width).toBe('400px')
  press('ArrowLeft')
  expect(panel().style.width).toBe('416px')
  press('ArrowRight', { shiftKey: true })
  expect(panel().style.width).toBe('352px')
  press('Home')
  expect(panel().style.width).toBe('320px')
  // The window is 1024 pixels wide and the navigation takes none in jsdom: the conversation keeps 320 pixels.
  press('End')
  expect(panel().style.width).toBe('704px')
  expect(save).toHaveBeenLastCalledWith(704)
})

it('gives the width back to the stylesheet on a double press and tells the owner, when the owner can reset', () => {
  const reset = vi.fn()
  render(<Panel options={options({ initial: 300, side: 'end', bounds: () => navigation, reset })} />)
  expect(panel().style.width).toBe('300px')
  fireEvent.doubleClick(screen.getByRole('separator'))
  expect(panel().style.width).toBe('')
  expect(reset).toHaveBeenCalledTimes(1)
})

it('keeps the width on a double press when there is nothing to reset to', () => {
  render(<Panel options={options({ initial: 400 })} />)
  fireEvent.doubleClick(screen.getByRole('separator'))
  expect(panel().style.width).toBe('400px')
})

it('does nothing while the panel is inactive, and takes its width back when it is active again', () => {
  const save = vi.fn()
  const active = options({ initial: 300, side: 'end', bounds: () => navigation, save })
  const view = render(<Panel options={{ ...active, disabled: true }} />)
  expect(panel().style.width).toBe('')
  expect(screen.getByRole('separator')).toHaveAttribute('tabindex', '-1')
  press('ArrowRight')
  expect(panel().style.width).toBe('')
  expect(save).not.toHaveBeenCalled()
  view.rerender(<Panel options={{ ...active, disabled: false }} />)
  expect(panel().style.width).toBe('300px')
  expect(screen.getByRole('separator')).toHaveAttribute('tabindex', '0')
})
