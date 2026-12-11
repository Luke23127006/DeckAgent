import type { DeckSnapshot, DesignChangeResult } from '@deckagent/host-contracts'
import { Palette } from 'lucide-react'
import {
  designSystemName,
  designSystemsError,
  useDeckDesignChange,
  useDesignSystemList,
} from '../hooks/use-design-systems.ts'
import { useMenu } from '../hooks/use-menu.ts'
import { deckDesignText as text, errorText } from '../text.ts'
import { DesignSample, Swatches } from './design-sample.tsx'
import { Button } from './ui/button.tsx'

export type DesignOutcome =
  | { readonly kind: 'changed'; readonly name: string; readonly result: DesignChangeResult }
  | { readonly kind: 'failed'; readonly code: ReturnType<typeof designSystemsError> }

/** The menu of the deck panel that gives the deck another design system (FR-093.c to FR-093.g). */
export function DeckDesignPicker(props: {
  readonly sessionId: string
  readonly version: number
  readonly design: DeckSnapshot['design']
  readonly ready: boolean
  readonly disabled: boolean
  readonly onApplied: (deck: DeckSnapshot) => void
  readonly onOutcome: (outcome: DesignOutcome) => void
}) {
  const list = useDesignSystemList()
  const menu = useMenu({ width: 280 })
  const deckDesign = useDeckDesignChange()
  const current = props.design?.designSystem
  const name = current ? designSystemName(current.id, list) : ''
  const blocked = !current || !props.ready || props.disabled || deckDesign.running

  const choose = async (item: { readonly id: string; readonly version: number; readonly name: string }) => {
    menu.close(true)
    try {
      const result = await deckDesign.change(props.sessionId, {
        changeId: crypto.randomUUID(),
        expectedVersion: props.version,
        designSystem: { id: item.id, version: item.version },
      })
      props.onApplied(result.deck)
      props.onOutcome({ kind: 'changed', name: item.name, result })
    } catch (error) {
      props.onOutcome({ kind: 'failed', code: designSystemsError(error) })
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        aria-haspopup="menu"
        aria-label={text.button(name)}
        title={props.ready ? undefined : errorText.DESIGN_CHANGE_UNAVAILABLE}
        disabled={blocked}
        {...menu.triggerProps}
      >
        <Palette size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
        <span className="max-w-40 truncate">{name}</span>
      </Button>
      <div
        {...menu.menuProps}
        role="menu"
        aria-label={text.button(name)}
        className="fixed z-50 grid gap-0.5 overflow-auto rounded-2xl border border-(--edge) bg-(--card) p-1 text-(length:--t-sm) text-(--ink) shadow-(--pop) transition-[opacity,transform] duration-150 ease-(--ease-out) data-[side=above]:origin-bottom-right data-[side=below]:origin-top-right starting:scale-95 starting:opacity-0 motion-reduce:transition-none"
      >
        {(list ?? []).map(item => {
          const same = item.id === current?.id
          const unchanged = same && item.version === current?.version
          const newer = same && current !== undefined && item.version > current.version
          return (
            <Button
              key={item.id}
              type="button"
              variant="menu"
              role="menuitemradio"
              aria-checked={same}
              aria-disabled={unchanged ? 'true' : undefined}
              onClick={() => {
                if (!unchanged) void choose(item)
              }}
            >
              <DesignSample theme={item.theme} size="row" assets={item.brandAssets} frame={item.frame} />
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              {newer && <span className="text-xs text-(--mut)">{text.newerVersion(item.version)}</span>}
              <Swatches theme={item.theme} />
            </Button>
          )
        })}
      </div>
    </>
  )
}

/** The result of a change of the design system of the deck, over the slides of the deck panel. */
export function DeckDesignNotice(props: { readonly outcome: DesignOutcome; readonly onDismiss: () => void }) {
  const { outcome } = props
  return (
    <div
      role="status"
      className="mx-3 mb-2 rounded-lg border border-(--line) bg-(--card) px-4 py-3 text-(length:--t-sm)"
    >
      {outcome.kind === 'changed' ? (
        <ChangedNotice name={outcome.name} result={outcome.result} />
      ) : (
        <p role="alert" className="m-0">
          {errorText[outcome.code]}
        </p>
      )}
      <Button type="button" variant="ghost" onClick={props.onDismiss}>
        {text.dismiss}
      </Button>
    </div>
  )
}

function ChangedNotice(props: { readonly name: string; readonly result: DesignChangeResult }) {
  const { result } = props
  const warned = new Set(result.checked.warnings.map(warning => warning.slideId))
  const titles = result.deck.slides.filter(slide => warned.has(slide.slideId)).map(slide => slide.title)
  return (
    <>
      <p className="m-0 font-semibold">{text.changed(props.name)}</p>
      <p className="m-0">{text.kept}</p>
      {result.replaced.length > 0 && (
        <>
          <p className="m-0">{text.replaced}</p>
          {result.replaced.map(value => (
            <p key={value.role} className="m-0 flex gap-2">
              <code>{value.role}</code>
              <span>{text.values(String(value.from), String(value.to))}</span>
            </p>
          ))}
        </>
      )}
      <p className="m-0">{text.checked(result.checked.slides, titles)}</p>
    </>
  )
}
