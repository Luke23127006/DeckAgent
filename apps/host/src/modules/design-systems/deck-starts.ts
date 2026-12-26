import { isLayoutId, type DesignProfile, type DesignSnapshot } from '@deckagent/design'
import type { DeckStartView } from '@deckagent/host-contracts'

/** The chats of every workspace. `ChatService` implements it. */
interface ChatLister {
  list(): Promise<
    readonly {
      readonly sessionId: string
      readonly title?: string
      readonly hasSlides?: boolean
      readonly workspaceId: string
      readonly updatedAt: string
    }[]
  >
}

/** The deck of a chat. `DeckService` implements it. */
interface DeckReader {
  snapshot(sessionId: string): {
    readonly design?: DesignSnapshot
    readonly slides?: readonly { readonly layout?: string }[]
  }
}

/**
 * The decks that a setup can start from: each chat with a slide and a design, the newest first. Each item has the
 * design of the deck only, and no text, image or slide (UC-010.A11, FR-097.h).
 */
export async function deckStarts(chats: ChatLister, decks: DeckReader): Promise<DeckStartView[]> {
  const items: DeckStartView[] = []
  for (const chat of await chats.list()) {
    if (chat.hasSlides !== true) continue
    const { design, slides } = decks.snapshot(chat.sessionId)
    if (!design) continue
    const layouts: DesignProfile['layouts'][number][] = []
    for (const { layout } of slides ?? []) {
      if (layout && isLayoutId(layout) && !layouts.some(l => l.id === layout))
        layouts.push({ id: layout, source: 'deck' })
    }
    const profile =
      layouts.length || design.ruleKinds
        ? {
            tokens: {},
            visual: {},
            ruleKinds: design.ruleKinds ?? design.rules.map(() => 'preferred' as const),
            layouts,
          }
        : undefined
    items.push({
      sessionId: chat.sessionId,
      title: chat.title ? [...chat.title].slice(0, 300).join('') : null,
      workspaceId: chat.workspaceId,
      updatedAt: chat.updatedAt,
      designSystem: { id: design.designSystem.id, version: design.designSystem.version },
      theme: design.theme,
      rules: design.rules,
      brandAssets: design.brandAssets,
      frame: design.frame ?? [],
      slideLayout: design.slideLayout ?? null,
      ...(profile ? { profile } : {}),
    })
  }
  return items.toSorted(
    (a, b) =>
      b.updatedAt.localeCompare(a.updatedAt) || (a.sessionId < b.sessionId ? -1 : a.sessionId > b.sessionId ? 1 : 0),
  )
}
