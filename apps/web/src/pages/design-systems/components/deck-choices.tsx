import type { DeckStartView } from '@deckagent/host-contracts'
import { DesignSample } from '../../../components/design-sample.tsx'
import { cn } from '../../../components/ui/cn.ts'
import { useDeckStarts } from '../../../hooks/use-design-systems.ts'
import { useWorkspaces } from '../../../hooks/use-workspaces.ts'
import { designSystemSetupText as text } from '../../../text.ts'
import { InfoTip } from '../info-tip.tsx'
import { panel } from './setup-classes.ts'

function changedDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(date)
}

/** The decks with slides that a setup can start from, in every workspace (UC-010.A11, FR-097.h). */
export function DeckChoices(props: {
  readonly name: string
  readonly chosen: string | undefined
  readonly onChoose: (deck: DeckStartView) => void
}) {
  const decks = useDeckStarts()
  const workspaces = useWorkspaces()
  const names = new Map((workspaces.data?.workspaces ?? []).map(item => [item.id, item.name]))
  return (
    <div className={cn(panel, 'grid gap-3 p-4')}>
      <div className="flex items-center gap-2 px-1">
        <h3 className="m-0 text-base font-semibold">{text.deckStartTitle}</h3>
        <InfoTip text={text.deckStartNote} />
      </div>
      {decks.data && decks.data.decks.length === 0 && (
        <p className="m-0 px-1 text-(length:--t-sm) text-(--mut)">{text.noDecks}</p>
      )}
      {decks.data && decks.data.decks.length > 0 && (
        <div role="radiogroup" aria-label={text.decksLabel} className="grid gap-0.5">
          {decks.data.decks.map(item => (
            <label
              key={item.sessionId}
              className="flex cursor-pointer flex-row items-center gap-3 rounded-xl px-2.5 py-2 has-checked:bg-(--accent-soft)"
            >
              <input
                type="radio"
                className="peer sr-only"
                name={props.name}
                checked={item.sessionId === props.chosen}
                onChange={() => props.onChoose(item)}
              />
              <span
                aria-hidden
                className="size-4 shrink-0 rounded-full border-[1.5px] border-(--line-strong) bg-(--card) peer-checked:border-[5px] peer-checked:border-(--accent-fill) peer-focus-visible:outline-2 peer-focus-visible:outline-(--ring)"
              />
              <DesignSample theme={item.theme} size="row" assets={item.brandAssets} frame={item.frame} />
              <span className="min-w-0 truncate text-(length:--t-sm) font-medium">
                {item.title ?? text.untitledDeck}
              </span>
              <span className="text-xs text-(--mut)">{names.get(item.workspaceId) ?? item.workspaceId}</span>
              <span className="ml-auto text-xs text-(--mut)">{text.deckChanged(changedDate(item.updatedAt))}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
