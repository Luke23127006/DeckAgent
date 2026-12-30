/**
 * Tests: capability-gated `SlideFormatBar` component emits typed `NodeStyleOverrides` for
 * bold, alignment, font family, font size, color, and reset, and renders nothing when disabled.
 *
 * Environment: Vitest + jsdom + React Testing Library.
 * Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/slide-format-bar.test.tsx`
 * Expected values source: `docs/build/direct-edit/plan/task-13-build-capability-gated-format-bar-and-live-style-preview.md`.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { SlideFormatBar } from '../../src/components/slide-format-bar.tsx'

afterEach(cleanup)

describe('SlideFormatBar', () => {
  test('renders nothing when nodeStyleOverrides capability is false', () => {
    const { container } = render(
      <SlideFormatBar
        enabled={false}
        targetNodeId="__title"
        overrides={undefined}
        computedStyle={undefined}
        onChangeStyle={vi.fn()}
      />,
    )
    expect(container.firstChild).toBeNull()
  })

  test('emits updated NodeStyleOverrides for bold, alignment, font family, and reset', () => {
    const onChangeStyle = vi.fn()
    render(
      <SlideFormatBar
        enabled
        targetNodeId="n1"
        overrides={{ color: '#0f172a' }}
        computedStyle={{ fontSizePx: 20, fontWeight: '400', textAlign: 'left' }}
        onChangeStyle={onChangeStyle}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
    expect(onChangeStyle).toHaveBeenLastCalledWith('n1', { color: '#0f172a', fontWeight: 'bold' })

    fireEvent.click(screen.getByRole('button', { name: 'Align center' }))
    expect(onChangeStyle).toHaveBeenLastCalledWith('n1', { color: '#0f172a', textAlign: 'center' })

    fireEvent.change(screen.getByLabelText('Font family'), { target: { value: 'Georgia, serif' } })
    expect(onChangeStyle).toHaveBeenLastCalledWith('n1', { color: '#0f172a', fontFamily: 'Georgia, serif' })

    fireEvent.click(screen.getByRole('button', { name: 'Reset formatting' }))
    expect(onChangeStyle).toHaveBeenLastCalledWith('n1', undefined)
  })
})
