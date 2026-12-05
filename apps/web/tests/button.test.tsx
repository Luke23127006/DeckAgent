// What this file checks: cn merges conflicting Tailwind classes, and Button renders the classes of each variant of
// the button of apps/web/DESIGN.md.
// Environment: Vitest with jsdom and Testing Library. There is no network, no HTTP fake and no fake clock. jsdom does
// not apply the style sheet, so the test checks the class names; the look in a browser is compared by
// test:ui-visual.
// How to run: corepack pnpm@11.28.5 test:web
// Expected result: the two tests pass. The class literals come from apps/web/DESIGN.md (Components, Buttons: light
// glass with a hairline and 1px lift, primary is solid blue, ghost has no edge; Sidebar behaviour, the rows of the
// glass Settings menu; Settings popup, the round close mark) and the theme tokens of apps/web/src/styles/app.css.
// Break-once: with bg-card of the default variant changed to bg-primary, the second test failed; with text-base of the
// menu variant removed, it failed too.
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Button } from '../src/components/ui/button.tsx'
import { cn } from '../src/components/ui/cn.ts'

describe('Button and cn', () => {
  it('merges Tailwind classes', () => {
    expect(cn('px-2', 'px-4')).toBe('px-4')
  })

  it('renders the glass, primary, ghost, destructive, menu and close buttons of the design system', () => {
    render(
      <>
        <Button>Close</Button>
        <Button variant="primary">Save</Button>
        <Button variant="ghost">More</Button>
        <Button variant="destructive">Delete</Button>
        <Button variant="menu">Keyboard shortcuts</Button>
        <Button variant="close" size="icon" aria-label="Close the dialog" />
      </>,
    )
    const glass = screen.getByRole('button', { name: 'Close' }).className
    expect(glass).toContain('bg-card')
    expect(glass).toContain('border-border')
    expect(glass).toContain('shadow-lift')
    expect(glass).toContain('rounded-sm')
    expect(glass).toContain('min-h-7.5')
    expect(glass).toContain('text-sm')
    expect(glass).not.toContain('bg-primary')
    const primary = screen.getByRole('button', { name: 'Save' }).className
    expect(primary).toContain('bg-primary')
    expect(primary).toContain('text-primary-foreground')
    const ghost = screen.getByRole('button', { name: 'More' }).className
    expect(ghost).toContain('border-transparent')
    expect(ghost).toContain('shadow-none')
    expect(screen.getByRole('button', { name: 'Delete' }).className).toContain('text-destructive')
    const menuRow = screen.getByRole('button', { name: 'Keyboard shortcuts' }).className
    expect(menuRow).toContain('justify-start')
    expect(menuRow).toContain('text-base')
    expect(menuRow).toContain('rounded-md')
    expect(menuRow).not.toContain('min-h-7.5')
    const close = screen.getByRole('button', { name: 'Close the dialog' }).className
    expect(close).toContain('rounded-full')
    expect(close).toContain('text-muted-foreground')
    expect(close).toContain('size-8')
  })
})
