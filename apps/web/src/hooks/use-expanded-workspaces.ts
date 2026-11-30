import { useEffect, useState } from 'react'

const storageKey = 'deckagent-expanded'

function read(): ReadonlyMap<string, boolean> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
    if (!value || typeof value !== 'object' || Array.isArray(value)) return new Map()

    return new Map(Object.entries(value).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'))
  } catch {
    return new Map()
  }
}

/**
 * Which workspaces show their chats. A workspace that the user has not opened or closed shows its chats when it is in
 * `shown`: the workspace in use, and the workspace of the open chat. The choice of the user stays in this browser, like
 * the state of the navigation.
 */
export function useExpandedWorkspaces(shown: readonly (string | undefined)[]) {
  const [choice, setChoice] = useState<ReadonlyMap<string, boolean>>(read)

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(choice)))
    } catch {
      /* Optional layout preference. */
    }
  }, [choice])

  const isOpen = (id: string) => choice.get(id) ?? shown.includes(id)
  const set = (id: string, open: boolean) => setChoice(previous => new Map(previous).set(id, open))
  return { isOpen, toggle: (id: string) => set(id, !isOpen(id)), open: (id: string) => set(id, true) }
}
