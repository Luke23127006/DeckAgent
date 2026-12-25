import type {
  DesignSystemView,
  PricingContent,
  PricingDeck,
  PricingLayout,
  PricingSlide,
} from '@deckagent/host-contracts'
import { Check, ChevronRight, Columns3, Download, Plus, Table2 } from 'lucide-react'
import { useState } from 'react'
import { usePricingDeck, usePricingSave, usePricingReload } from '../../hooks/use-pricing.ts'
import { SlideFrame } from '../../components/slide-frame.tsx'
import { Button } from '../../components/ui/button.tsx'
import { designSystemsError } from '../../hooks/use-design-systems.ts'
import { designSystemsText, errorText, pricingText as text } from '../../text.ts'
import { PageBar, pageClass } from './page-bar.tsx'
import { pricingHtml, downloadPricing } from './pricing-html.ts'
import { PricingFields } from './pricing-fields.tsx'

interface Props {
  readonly item: DesignSystemView
  readonly onBack: () => void
}

export function PricingPage(props: Props) {
  const deck = usePricingDeck(props.item.id)
  if (deck.data) return <PricingEditor {...props} initial={deck.data} />
  return (
    <section className={pageClass}>
      <PageBar>
        <Button variant="link" onClick={props.onBack}>
          {designSystemsText.title}
        </Button>
      </PageBar>
      {deck.error ? (
        <div className="grid justify-items-start gap-4 p-6">
          <p role="alert">{errorText[designSystemsError(deck.error)]}</p>
          <Button onClick={() => void deck.refetch()}>{designSystemsText.retry}</Button>
        </div>
      ) : (
        <p role="status" className="p-6">
          {text.loading}
        </p>
      )}
    </section>
  )
}

function start(deck: PricingDeck, slide?: PricingSlide) {
  return {
    id: slide?.id ?? crypto.randomUUID(),
    revision: slide?.revision ?? 0,
    layout: slide?.layout ?? deck.layout,
    content: slide?.content ?? text.sample,
  }
}

function PricingEditor({ item, onBack, initial }: Props & { readonly initial: PricingDeck }) {
  const [deck, setDeck] = useState(initial)
  const [draft, setDraft] = useState(() => start(initial, initial.slides.at(-1)))
  const [dirty, setDirty] = useState(false)
  const [generating, setGenerating] = useState(false)
  const saved = deck.slides.find(s => s.id === draft.id)
  const initialLayout = saved?.layout ?? deck.layout
  const layoutName = (layout: PricingLayout) => (layout === 'table' ? text.table : text.cards)
  const html = pricingHtml(saved?.theme ?? item.theme, draft.layout, draft.content)
  function openResult(result: PricingDeck) {
    setDeck(result)
    setDraft(
      start(
        result,
        result.slides.find(s => s.id === draft.id),
      ),
    )
    setDirty(false)
  }
  const save = usePricingSave(item.id, openResult)
  const reload = usePricingReload(item.id, result => {
    save.reset()
    openResult(result)
  })
  const code = save.error ? designSystemsError(save.error) : undefined
  const busy = generating || save.isPending || reload.isPending
  const canLeave = () => !busy && (!dirty || window.confirm(text.discard))
  function select(slide?: PricingSlide) {
    if (!canLeave()) return
    save.reset()
    setDraft(start(deck, slide))
    setDirty(false)
  }
  function update(patch: { content?: PricingContent; layout?: PricingLayout }) {
    save.reset()
    setDraft(current => ({ ...current, ...patch }))
    setDirty(true)
  }
  return (
    <section className={pageClass}>
      <PageBar>
        <Button
          type="button"
          variant="link"
          size="compact"
          disabled={busy}
          onClick={() => {
            if (canLeave()) onBack()
          }}
        >
          {designSystemsText.title}
        </Button>
        <ChevronRight size={14} strokeWidth={1.75} aria-hidden />
        <span className="truncate font-medium">{item.name}</span>
      </PageBar>
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto grid w-full max-w-6xl gap-5 px-5 py-6">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="m-0 text-2xl font-semibold">{text.open}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{text.defaultLayout(layoutName(deck.layout))}</p>
            </div>
            <Button type="button" disabled={busy} onClick={() => select()}>
              <Plus size={16} strokeWidth={1.75} aria-hidden />
              {text.newSlide}
            </Button>
          </header>
          <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="grid min-w-0 gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(['cards', 'table'] as const).map(layout => {
                  const Icon = layout === 'cards' ? Columns3 : Table2
                  return (
                    <Button
                      type="button"
                      key={layout}
                      variant={draft.layout === layout ? 'chipActive' : 'chip'}
                      aria-pressed={draft.layout === layout}
                      disabled={busy}
                      onClick={() => update({ layout })}
                    >
                      <Icon size={15} strokeWidth={1.75} aria-hidden />
                      {layoutName(layout)}
                    </Button>
                  )
                })}
                <Button
                  type="button"
                  variant="ghost"
                  className="ml-auto"
                  disabled={busy || dirty || !saved}
                  onClick={() => downloadPricing(html)}
                >
                  <Download size={15} strokeWidth={1.75} aria-hidden />
                  {text.export}
                </Button>
              </div>
              <div className="aspect-video w-full overflow-hidden rounded-lg border border-border bg-card shadow-lift [&_iframe]:block [&_iframe]:size-full [&_iframe]:border-0">
                <SlideFrame html={html} title={text.preview} interactive={false} />
              </div>
              {deck.slides.length > 0 && (
                <nav aria-label={text.gallery} className="flex flex-wrap gap-2">
                  {deck.slides.map((slide, i) => (
                    <Button
                      key={slide.id}
                      size="compact"
                      variant={draft.id === slide.id ? 'chipActive' : 'chip'}
                      aria-pressed={draft.id === slide.id}
                      disabled={busy}
                      onClick={() => select(slide)}
                    >
                      <span className="max-w-40 truncate">{text.slideLabel(i + 1, slide.content.title)}</span>
                    </Button>
                  ))}
                </nav>
              )}
            </div>
            <form
              className="grid min-w-0 gap-4 rounded-2xl border border-border bg-card p-4"
              onSubmit={event => {
                event.preventDefault()
                if (!busy)
                  save.mutate({
                    ...draft,
                    version: deck.version,
                    designVersion: deck.designVersion,
                    layout: draft.layout === initialLayout ? 'auto' : draft.layout,
                  })
              }}
            >
              <PricingFields
                key={draft.id}
                content={draft.content}
                onChange={content => update({ content })}
                disabled={save.isPending}
                onGenerating={setGenerating}
                designId={item.id}
              />
              <p className="m-0 text-sm text-muted-foreground">
                {draft.layout !== initialLayout ? text.changeNote : text.editNote}
              </p>
              {code && (
                <div className="grid gap-2">
                  <p role="alert" className="text-sm text-(--err)">
                    {code === 'DESIGN_SYSTEMS_STALE'
                      ? text.stale
                      : code === 'INVALID_REQUEST'
                        ? text.invalid
                        : errorText[code]}
                  </p>
                  {code === 'DESIGN_SYSTEMS_STALE' && (
                    <Button
                      type="button"
                      disabled={reload.isPending}
                      onClick={() => {
                        if (canLeave()) reload.mutate()
                      }}
                    >
                      {text.reload}
                    </Button>
                  )}
                  {reload.error && <p role="alert">{errorText[designSystemsError(reload.error)]}</p>}
                </div>
              )}
              <Button
                variant="primary"
                type="submit"
                disabled={busy || (!dirty && !!saved) || code === 'DESIGN_SYSTEMS_STALE'}
              >
                {save.isPending ? text.saving : text.save}
              </Button>
              {save.isSuccess && (
                <p role="status" className="m-0 flex items-center gap-2 text-sm">
                  <Check size={16} strokeWidth={1.75} aria-hidden />
                  {text.saved(item.name)}
                </p>
              )}
            </form>
          </div>
        </div>
      </div>
    </section>
  )
}
