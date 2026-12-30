import { useEffect, useRef } from 'react'
import type { MouseEvent, RefObject } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getPreferences, preferencesKeys, saveBackground, savePreferences, saveTheme } from '../api/preferences.ts'
import type { PreferencesChange } from '../api/preferences.ts'
import type { BackgroundId, WebPreferences } from '@deckagent/host-contracts'
import { createBackdrop } from '../background/backdrop.ts'

type Theme = WebPreferences['theme']

/** The point in the viewport, in pixels, where the new theme starts to open. */
export type RevealOrigin = { readonly x: number; readonly y: number }

function paintTheme(theme: Theme): void {
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}

/**
 * Paints `theme`. The new theme opens as a circle from `origin`. Without view transitions, or when the user asks
 * for less motion, the theme changes at once. Resolves after the new theme is painted.
 */
function revealTheme(theme: Theme, origin: RevealOrigin): Promise<void> {
  if (typeof document.startViewTransition !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    paintTheme(theme)
    return Promise.resolve()
  }

  const { x, y } = origin
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  const transition = document.startViewTransition(() => paintTheme(theme))
  // `ready` rejects when the browser skips the transition. The theme is painted all the same; only the circle is lost.
  transition.ready
    .then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 700, easing: 'cubic-bezier(.23,1,.32,1)', pseudoElement: '::view-transition-new(root)' },
      )
    })
    .catch(() => {})
  return transition.updateCallbackDone
}

/** Where the theme reveal starts: the pointer for a click, the middle of the control for the keyboard. */
export function revealOrigin(event: MouseEvent<HTMLElement>): RevealOrigin {
  if (event.detail > 0) return { x: event.clientX, y: event.clientY }

  const box = event.currentTarget.getBoundingClientRect()
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

export function usePreferences() {
  const query = useQuery({
    queryKey: preferencesKeys.all,
    queryFn: ({ signal }) => getPreferences(signal),
    retry: false,
  })
  useEffect(() => {
    if (!query.data) return

    const theme = query.data.theme
    const media = matchMedia('(prefers-color-scheme: dark)')
    const paint = () => paintTheme(theme)
    paint()
    media.addEventListener('change', paint)
    return () => media.removeEventListener('change', paint)
  }, [query.data])
  return query
}

/**
 * Saves the theme. The choice shows at once, opening from `origin`; when the Host refuses it, the saved theme
 * shows again, so the screen always shows what the Host keeps.
 */
export function useThemeMutation() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: ({ theme, version }: { theme: Theme; version: number; origin: RevealOrigin }) =>
      saveTheme(theme, version),
    onMutate: async ({ theme, origin }) => {
      await cache.cancelQueries({ queryKey: preferencesKeys.all })
      const previous = cache.getQueryData<WebPreferences>(preferencesKeys.all)
      // The cache changes only after the paint. Otherwise the effect of `usePreferences` can paint the new theme
      // before the view transition takes its picture of the old one, and the circle shows no change.
      await revealTheme(theme, origin)
      if (previous) cache.setQueryData<WebPreferences>(preferencesKeys.all, { ...previous, theme })
      return { previous }
    },
    onError: (_error, _change, context) => {
      if (context?.previous) cache.setQueryData(preferencesKeys.all, context.previous)
    },
    onSettled: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: preferencesKeys.all }),
        cache.invalidateQueries({ queryKey: ['settings'] }),
      ])
    },
  })
}

/**
 * Saves the backdrop. The choice shows at once; when the Host refuses it, the saved choice shows again, so the
 * screen always shows what the Host keeps.
 */
export function useBackgroundMutation() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: ({ background, version }: { background: BackgroundId; version: number }) =>
      saveBackground(background, version),
    onMutate: async ({ background }) => {
      await cache.cancelQueries({ queryKey: preferencesKeys.all })
      const previous = cache.getQueryData<WebPreferences>(preferencesKeys.all)
      if (previous) cache.setQueryData<WebPreferences>(preferencesKeys.all, { ...previous, background })
      return { previous }
    },
    onError: (_error, _change, context) => {
      if (context?.previous) cache.setQueryData(preferencesKeys.all, context.previous)
    },
    onSettled: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: preferencesKeys.all }),
        cache.invalidateQueries({ queryKey: ['settings'] }),
      ])
    },
  })
}

/**
 * Saves one or more preferences with the read version. The new values show at once; when the Host refuses the write,
 * the previous values show again and the query is read again.
 */
export function usePreferencesMutation() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: ({ change, version }: { change: PreferencesChange; version: number }) =>
      savePreferences(change, version),
    onMutate: async ({ change }) => {
      await cache.cancelQueries({ queryKey: preferencesKeys.all })
      const previous = cache.getQueryData<WebPreferences>(preferencesKeys.all)
      if (previous) cache.setQueryData<WebPreferences>(preferencesKeys.all, { ...previous, ...change })
      return { previous }
    },
    onSuccess: data => {
      cache.setQueryData<WebPreferences>(preferencesKeys.all, data)
    },
    onError: (_error, _change, context) => {
      if (context?.previous) cache.setQueryData(preferencesKeys.all, context.previous)
    },
    onSettled: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: preferencesKeys.all }),
        cache.invalidateQueries({ queryKey: ['settings'] }),
      ])
    },
  })
}

/** Draws the saved backdrop on `canvas`. The backdrop `none` runs no animation. */
export function useBackdrop(canvas: RefObject<HTMLCanvasElement | null>) {
  const background = usePreferences().data?.background ?? 'none'
  const backdrop = useRef<ReturnType<typeof createBackdrop> | null>(null)
  useEffect(() => {
    const node = canvas.current
    if (!node) return
    const created = createBackdrop(node)
    backdrop.current = created
    return () => {
      created.set('none')
      created.dispose()
      backdrop.current = null
    }
  }, [canvas])
  useEffect(() => {
    backdrop.current?.set(background)
  }, [background])
}
