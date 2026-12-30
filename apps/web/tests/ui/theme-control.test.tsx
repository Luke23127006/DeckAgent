// Checks the theme switch of the settings menu: the write it sends, the theme it paints before the Host answers, the
// circle reveal, the refusal of a write, and the system theme listener.
// Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary.
// The reveal test fakes `document.startViewTransition` and `Element.animate`, which jsdom lacks.
// Checked by breaking the code once: with the view transition path turned off, the reveal test failed; with the
// theme painted only after the Host answers, the "before the Host answers" test failed.
// Run: corepack pnpm@11.28.5 test:web
// Expected values follow the preferences HTTP contract: PUT /api/preferences takes { theme, expectedVersion }.
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { configureApiClient } from '../../src/api/client.ts'
import { ThemeControl } from '../../src/components/theme-control.tsx'

const origin = 'http://localhost:4321'

const server = setupServer(
  http.get(`${origin}/api/preferences`, () => HttpResponse.json({ theme: 'light', background: 'none', version: 2 })),
)

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  })
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  document.documentElement.classList.remove('dark')
})

afterAll(() => server.close())

function mount() {
  configureApiClient({ origin, token: 'test-token' })
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ThemeControl />
    </QueryClientProvider>,
  )
}

it('saves theme using the read version and applies the saved theme', async () => {
  let saved = false
  server.use(
    http.put(`${origin}/api/preferences`, async ({ request }) => {
      expect(await request.json()).toEqual({ theme: 'dark', expectedVersion: 2 })
      saved = true
      return HttpResponse.json({ theme: 'dark', background: 'none', version: 3 })
    }),
    http.get(`${origin}/api/preferences`, () =>
      HttpResponse.json({ theme: saved ? 'dark' : 'light', background: 'none', version: saved ? 3 : 2 }),
    ),
  )
  mount()
  const user = userEvent.setup()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true'))
  await user.click(screen.getByRole('button', { name: 'Dark' }))
  await waitFor(() => expect(document.documentElement).toHaveClass('dark'))
})

it('shows the chosen theme before the Host answers the write', async () => {
  let answer: () => void = () => {}
  const answered = new Promise<void>(resolve => {
    answer = resolve
  })
  server.use(
    http.put(`${origin}/api/preferences`, async () => {
      await answered
      return HttpResponse.json({ theme: 'dark', background: 'none', version: 3 })
    }),
  )
  mount()
  const user = userEvent.setup()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true'))
  await user.click(screen.getByRole('button', { name: 'Dark' }))
  await waitFor(() => expect(document.documentElement).toHaveClass('dark'))
  expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true')
  answer()
})

it('opens the new theme as a circle from the pressed point', async () => {
  // jsdom has no view transitions. The fake runs the update at once, as a browser does after its snapshot.
  const animate = vi.fn()
  Object.defineProperty(document, 'startViewTransition', {
    configurable: true,
    value: (update: () => void) => {
      update()
      return { ready: Promise.resolve(), updateCallbackDone: Promise.resolve(), finished: Promise.resolve() }
    },
  })
  Object.defineProperty(document.documentElement, 'animate', { configurable: true, value: animate })
  server.use(
    http.put(`${origin}/api/preferences`, () => HttpResponse.json({ theme: 'dark', background: 'none', version: 3 })),
  )
  try {
    mount()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true'))
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }), { clientX: 40, clientY: 30, detail: 1 })
    await waitFor(() => expect(animate).toHaveBeenCalledTimes(1))
    // jsdom's viewport is 1024 × 768, so the farthest corner from (40, 30) is 1230 px away.
    expect(animate.mock.calls[0]?.[0]).toEqual({
      clipPath: ['circle(0px at 40px 30px)', 'circle(1230px at 40px 30px)'],
    })
    expect(animate.mock.calls[0]?.[1]).toMatchObject({ pseudoElement: '::view-transition-new(root)' })
    expect(document.documentElement).toHaveClass('dark')
  } finally {
    Reflect.deleteProperty(document, 'startViewTransition')
    Reflect.deleteProperty(document.documentElement, 'animate')
  }
})

it('keeps the saved theme when the Host refuses a preference write, and says so on the switch', async () => {
  server.use(
    http.put(`${origin}/api/preferences`, () =>
      HttpResponse.json({ error: { code: 'PREFERENCES_STALE' } }, { status: 409 }),
    ),
  )
  mount()
  const user = userEvent.setup()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true'))
  await user.click(screen.getByRole('button', { name: 'Dark' }))
  await waitFor(() =>
    expect(screen.getByRole('group', { name: 'Theme' })).toHaveAttribute(
      'title',
      'The theme selection was not saved. Try again.',
    ),
  )
  expect(document.documentElement).not.toHaveClass('dark')
  expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true')
})

it('follows system theme changes and removes the listener when the switch unmounts', async () => {
  const original = window.matchMedia
  let matches = false
  const listeners = new Set<() => void>()
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: () => ({
      get matches() {
        return matches
      },
      addEventListener: (_name: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_name: string, listener: () => void) => listeners.delete(listener),
    }),
  })
  server.use(
    http.get(`${origin}/api/preferences`, () => HttpResponse.json({ theme: 'system', background: 'none', version: 2 })),
  )
  try {
    const rendered = mount()
    await screen.findByRole('button', { name: 'System', pressed: true })
    expect(document.documentElement).not.toHaveClass('dark')
    matches = true
    for (const listener of listeners) listener()
    expect(document.documentElement).toHaveClass('dark')
    rendered.unmount()
    expect(listeners.size).toBe(0)
  } finally {
    window.matchMedia = original
  }
})
