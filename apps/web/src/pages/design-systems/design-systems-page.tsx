import type { DesignSystemView } from '@deckagent/host-contracts'
import { Check, Copy, Ellipsis, Layers, Maximize2, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { memo, useCallback, useState } from 'react'
import { DesignSample, Swatches } from '../../components/design-sample.tsx'
import { Button } from '../../components/ui/button.tsx'
import { Dialog } from '../../components/ui/dialog.tsx'
import { MenuSurface } from '../../components/ui/menu-surface.tsx'
import {
  designSystemsError as errorCode,
  useDeleteDesignSystem,
  useDesignSystems,
} from '../../hooks/use-design-systems.ts'
import { useMenu } from '../../hooks/use-menu.ts'
import { designSystemsText as text, errorText, pricingText } from '../../text.ts'
import { normalizeSearch } from './components/design-colors.ts'
import { PreviewSession } from './components/design-workspace.tsx'
import { SavedDesignView } from './components/saved-design-view.tsx'
import { DesignSystemSetup, type SetupStart } from './design-system-setup.tsx'
import { InfoTip } from './info-tip.tsx'
import { pageClass } from './page-bar.tsx'
import { PricingPage } from './pricing-page.tsx'
import { PricingStart } from './pricing-start.tsx'

const grid = 'grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3'

/** The date of a save, as the list of chats shows a date. */
function shortDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso

  const sameYear = date.getFullYear() === new Date().getFullYear()
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date)
}

/** The library of design systems, a page in the frame of the chat screen that opened it (FR-144, FR-144.b). */
export function DesignSystemsPage(props: { readonly background: string }) {
  const designSystems = useDesignSystems()
  const [target, setTarget] = useState<DesignSystemView | undefined>()
  const [setup, setSetup] = useState<SetupStart | undefined>()
  const [search, setSearch] = useState('')
  const [detailsId, setDetailsId] = useState<string>()
  const [pricingId, setPricingId] = useState<string>()

  const openDetails = useCallback((item: DesignSystemView) => setDetailsId(item.id), [])
  const openEdit = useCallback(
    (item: DesignSystemView) => setSetup({ from: item, change: true, chooseStart: false }),
    [],
  )
  const openNewFrom = useCallback(
    (item: DesignSystemView) => setSetup({ from: item, change: false, chooseStart: false }),
    [],
  )
  const openPricing = useCallback((item: DesignSystemView) => setPricingId(item.id), [])
  const openDelete = useCallback((item: DesignSystemView) => setTarget(item), [])

  const data = designSystems.data
  const details = data?.designSystems.find(item => item.id === detailsId)
  if (details) {
    return (
      <PreviewSession>
        <SavedDesignView
          item={details}
          onBack={() => setDetailsId(undefined)}
          onEdit={
            details.origin === 'custom'
              ? () => {
                  setDetailsId(undefined)
                  setSetup({ from: details, change: true, chooseStart: false })
                }
              : undefined
          }
          onCreateFrom={() => {
            setDetailsId(undefined)
            setSetup({ from: details, change: false, chooseStart: false })
          }}
          onPricing={
            details.origin === 'custom'
              ? () => {
                  setDetailsId(undefined)
                  setPricingId(details.id)
                }
              : undefined
          }
        />
      </PreviewSession>
    )
  }

  const pricing = data?.designSystems.find(item => item.id === pricingId)
  if (pricing) return <PricingPage key={pricing.id} item={pricing} onBack={() => setPricingId(undefined)} />

  const neutral = data?.designSystems.find(item => item.id === 'deckagent-neutral')
  if (setup && data) {
    return (
      <section
        data-design-setup=""
        data-design-fullscreen=""
        className="flex h-dvh min-w-0 flex-1 flex-col bg-(--content) text-foreground"
      >
        <DesignSystemSetup
          start={setup}
          designSystems={data.designSystems}
          listVersion={data.version}
          background={props.background}
          onDone={() => setSetup(undefined)}
        />
      </section>
    )
  }

  const query = normalizeSearch(search.trim())
  const matches = (item: DesignSystemView) => !query || normalizeSearch(item.name).includes(query)

  let body
  if (designSystems.isPending) {
    body = (
      <p role="status" className="m-0 text-sm text-muted-foreground">
        {text.loading}
      </p>
    )
  } else if (!data) {
    body = (
      <div className="flex items-center gap-3">
        <p role="alert" className="m-0 text-sm">
          {errorText[errorCode(designSystems.error)]}
        </p>
        <Button type="button" onClick={() => void designSystems.refetch()}>
          {text.retry}
        </Button>
      </div>
    )
  } else {
    const builtIn = data.designSystems.filter(item => item.origin === 'built-in' && matches(item))
    const custom = data.designSystems.filter(item => item.origin === 'custom' && matches(item))
    if (query && !builtIn.length && !custom.length) {
      body = (
        <div className="grid justify-items-center gap-3 rounded-2xl border border-dashed border-border px-5 py-11 text-center">
          <Search size={22} strokeWidth={1.75} aria-hidden className="text-accent-foreground" />
          <h3 className="m-0 text-base font-semibold">{text.noMatches}</h3>
          <Button type="button" onClick={() => setSearch('')}>
            {text.clearSearch}
          </Button>
        </div>
      )
    } else {
      body = (
        <>
          {(custom.length > 0 || !query) && (
            <section className="grid gap-4">
              <div className="flex items-center gap-2">
                <h3 className="m-0 text-base font-semibold tracking-tight">{text.yours}</h3>
                <span className="text-sm text-muted-foreground">{custom.length}</span>
              </div>
              {custom.length ? (
                <div className={grid}>
                  {custom.map(item => (
                    <DesignSystemCard
                      key={item.id}
                      item={item}
                      onDetails={openDetails}
                      onEdit={openEdit}
                      onNewFrom={openNewFrom}
                      onPricing={openPricing}
                      onDelete={openDelete}
                    />
                  ))}
                </div>
              ) : (
                <div className="grid justify-items-center gap-2.5 rounded-2xl border border-dashed border-border px-5 py-10 text-center">
                  <Layers size={24} strokeWidth={1.75} aria-hidden className="text-accent-foreground" />
                  <h4 className="m-0 text-base font-semibold">{text.emptyHeading}</h4>
                  <p className="m-0 text-sm text-muted-foreground">{text.empty}</p>
                  {neutral && (
                    <Button
                      type="button"
                      onClick={() => setSetup({ from: neutral, change: false, chooseStart: false })}
                    >
                      <Plus size={15} strokeWidth={1.75} aria-hidden />
                      {text.createDesignSystem}
                    </Button>
                  )}
                </div>
              )}
            </section>
          )}
          {builtIn.length > 0 && (
            <section className="grid gap-4">
              <div className="flex items-center gap-2">
                <h3 className="m-0 text-base font-semibold tracking-tight">{text.builtIn}</h3>
                <span className="text-sm text-muted-foreground">{builtIn.length}</span>
                <InfoTip text={text.builtInNote} />
              </div>
              <div className={grid}>
                {builtIn.map(item => (
                  <DesignSystemCard key={item.id} item={item} onDetails={openDetails} onNewFrom={openNewFrom} />
                ))}
              </div>
            </section>
          )}
        </>
      )
    }
  }

  return (
    <section className={`${pageClass} bg-(--content) text-foreground`}>
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto grid w-full max-w-292 gap-8 px-5 py-7 sm:px-9 sm:py-10">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div className="grid min-w-0 gap-1.5 sm:flex-1">
              <h2 className="m-0 text-2xl font-semibold tracking-tight sm:text-3xl">{text.title}</h2>
              <p className="m-0 max-w-prose text-sm text-muted-foreground">{text.intro}</p>
            </div>
            <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
              <label className="relative min-w-36 flex-1 sm:w-48 sm:flex-none">
                <Search
                  size={15}
                  strokeWidth={1.75}
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  type="search"
                  aria-label={text.searchLabel}
                  placeholder={text.searchPlaceholder}
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  className="min-h-9 w-full rounded-lg border border-border bg-card py-1.5 pr-3 pl-9 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-(--ring)"
                />
              </label>
              {neutral && (
                <Button
                  type="button"
                  variant="primary"
                  className="min-h-9 px-4"
                  onClick={() => setSetup({ from: neutral, change: false, chooseStart: false })}
                >
                  <Plus size={16} strokeWidth={1.75} aria-hidden />
                  {text.newDesignSystem}
                </Button>
              )}
            </div>
          </header>
          {body}
          {data && neutral && (
            <div className="border-t border-border pt-4">
              <PricingStart version={data.version} onStart={setPricingId} />
            </div>
          )}
        </div>
      </div>
      {target && data && (
        <DeleteConfirmation
          item={target}
          listVersion={data.version}
          onRefetch={() => void designSystems.refetch()}
          onDone={() => setTarget(undefined)}
        />
      )}
    </section>
  )
}

function DesignCover({ item }: { readonly item: DesignSystemView }) {
  const cover = item.preview?.cover ?? item
  return (
    <DesignSample
      theme={cover.theme}
      size="cover"
      assets={item.brandAssets}
      frame={cover.frame}
      hasFrame={item.frame.length > 0}
      cover={cover.slideLayout?.cover}
      slideLayout={cover.slideLayout}
    />
  )
}

const DesignSystemCard = memo(function DesignSystemCard(props: {
  readonly item: DesignSystemView
  readonly onDetails: (item: DesignSystemView) => void
  readonly onEdit?: (item: DesignSystemView) => void
  readonly onNewFrom: (item: DesignSystemView) => void
  readonly onPricing?: (item: DesignSystemView) => void
  readonly onDelete?: (item: DesignSystemView) => void
}) {
  const { item, onDetails, onEdit, onNewFrom, onPricing, onDelete } = props
  return (
    <article aria-label={item.name} className="grid min-w-0 content-start gap-2.5">
      <Button
        type="button"
        variant="thumbnail"
        aria-label={text.details}
        title={text.details}
        className="w-full overflow-hidden rounded-xl shadow-lift transition-none hover:bg-none"
        onClick={() => onDetails(item)}
      >
        <DesignCover item={item} />
      </Button>
      <div className="flex items-start justify-between gap-2 pl-0.5">
        <div className="grid min-w-0 flex-1 gap-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              className="h-auto min-h-0 max-w-full justify-start p-0 text-left text-base font-semibold text-foreground hover:bg-transparent hover:text-accent-foreground"
              onClick={() => onDetails(item)}
            >
              <span className="truncate">{item.name}</span>
            </Button>
            {item.id === 'deckagent-neutral' && (
              <span className="flex shrink-0 items-center gap-1 rounded-full bg-accent px-2 text-xs/5 font-medium text-accent-foreground">
                <Check size={11} strokeWidth={2} aria-hidden />
                {text.defaultBadge}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Swatches theme={item.theme} />
            <span className="text-xs text-muted-foreground">
              {item.savedAt === null ? text.builtInMeta : text.saved(shortDate(item.savedAt))}
            </span>
          </div>
        </div>
        <CardMenu
          name={item.name}
          onDetails={() => onDetails(item)}
          onNewFrom={() => onNewFrom(item)}
          onEdit={onEdit ? () => onEdit(item) : undefined}
          onPricing={onPricing ? () => onPricing(item) : undefined}
          onDelete={onDelete ? () => onDelete(item) : undefined}
        />
      </div>
    </article>
  )
})

function CardMenu(props: {
  readonly name: string
  readonly onDetails: () => void
  readonly onNewFrom: () => void
  readonly onEdit?: (() => void) | undefined
  readonly onPricing?: (() => void) | undefined
  readonly onDelete?: (() => void) | undefined
}) {
  const menu = useMenu({ width: 210 })
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-haspopup="menu"
        className="relative shrink-0"
        aria-label={text.actions(props.name)}
        title={text.actions(props.name)}
        {...menu.triggerProps}
      >
        <Ellipsis size={16} strokeWidth={1.75} aria-hidden />
      </Button>
      {menu.open && (
        <MenuSurface {...menu.menuProps} role="menu" aria-label={text.actions(props.name)}>
          <Button
            type="button"
            variant="menu"
            role="menuitem"
            onClick={() => {
              menu.close(true)
              props.onDetails()
            }}
          >
            <Maximize2 size={15} strokeWidth={1.75} aria-hidden className="shrink-0" />
            <span>{text.details}</span>
          </Button>
          <Button
            type="button"
            variant="menu"
            role="menuitem"
            aria-label={text.newFrom(props.name)}
            onClick={() => {
              menu.close(true)
              props.onNewFrom()
            }}
          >
            <Copy size={15} strokeWidth={1.75} aria-hidden className="shrink-0" />
            <span>{text.createFromThis}</span>
          </Button>
          {props.onPricing && (
            <Button
              type="button"
              variant="menu"
              role="menuitem"
              onClick={() => {
                menu.close(true)
                props.onPricing?.()
              }}
            >
              <Layers size={15} strokeWidth={1.75} aria-hidden className="shrink-0" />
              <span>{pricingText.open}</span>
            </Button>
          )}
          {props.onEdit && (
            <Button
              type="button"
              variant="menu"
              role="menuitem"
              onClick={() => {
                menu.close(true)
                props.onEdit?.()
              }}
            >
              <Pencil size={15} strokeWidth={1.75} aria-hidden className="shrink-0" />
              <span>{text.edit}</span>
            </Button>
          )}
          {props.onDelete && (
            <>
              <div role="separator" className="my-0.5 h-px bg-border" />
              <Button
                type="button"
                variant="menu"
                role="menuitem"
                className="text-destructive"
                onClick={() => {
                  menu.close(true)
                  props.onDelete?.()
                }}
              >
                <Trash2 size={15} strokeWidth={1.75} aria-hidden className="shrink-0" />
                <span>{text.delete}</span>
              </Button>
            </>
          )}
        </MenuSurface>
      )}
    </>
  )
}

function DeleteConfirmation(props: {
  readonly item: DesignSystemView
  readonly listVersion: number
  readonly onRefetch: () => void
  readonly onDone: () => void
}) {
  const remove = useDeleteDesignSystem()
  const { item } = props
  const code = remove.error ? errorCode(remove.error) : undefined
  return (
    <Dialog open onClose={props.onDone}>
      <div className="grid gap-4 p-5">
        <h2 className="m-0 text-base font-semibold wrap-anywhere">{text.deleteTitle(item.name)}</h2>
        <p className="m-0 text-sm text-muted-foreground wrap-anywhere">{text.deleteBody(item.name)}</p>
        <p className="m-0 text-sm text-muted-foreground">{pricingText.deleteNote}</p>
        {code && (
          <p role="alert" className="m-0 text-sm">
            {errorText[code]}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" disabled={remove.isPending} onClick={props.onDone}>
            {text.cancel}
          </Button>
          <Button
            type="button"
            variant="destructive"
            aria-label={text.confirmDelete(item.name)}
            disabled={remove.isPending}
            onClick={() =>
              remove.mutate(
                { id: item.id, expectedVersion: props.listVersion },
                {
                  onSuccess: props.onDone,
                  onError: error => {
                    const failed = errorCode(error)
                    if (failed === 'DESIGN_SYSTEMS_STALE' || failed === 'DESIGN_SYSTEM_NOT_FOUND') props.onRefetch()
                  },
                },
              )
            }
          >
            {text.delete}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
