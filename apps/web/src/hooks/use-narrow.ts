import { useSyncExternalStore } from 'react'

/** The width of the narrow layout of `legacy.css`: 720 px and narrower. */
const query = '(max-width:720px)'

function subscribe(onChange: () => void): () => void {
  if (typeof matchMedia !== 'function') return () => {}

  const media = matchMedia(query)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

function read(): boolean {
  return typeof matchMedia === 'function' && matchMedia(query).matches
}

/** True while the window has the narrow layout. */
export function useNarrow(): boolean {
  return useSyncExternalStore(subscribe, read, () => false)
}
