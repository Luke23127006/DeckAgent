import type { DesignSystemView } from '@deckagent/host-contracts'
import { Check, Ellipsis, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { DesignSample, Swatches } from '../../components/design-sample.tsx'
import { Button } from '../../components/ui/button.tsx'
import { Dialog } from '../../components/ui/dialog.tsx'
import { MenuSurface } from '../../components/ui/menu-surface.tsx'
import { InfoTip } from './info-tip.tsx'
import { PageBar, pageClass } from './page-bar.tsx'
import {
  designSystemsError as errorCode,
  useDesignReport,
  useDeleteDesignSystem,
  useDesignSystems,
} from '../../hooks/use-design-systems.ts'
import { useMenu } from '../../hooks/use-menu.ts'
import { designSystemsText as text, errorText } from '../../text.ts'
import { PreviewSession } from './components/design-workspace.tsx'
import { ProposalBody } from './components/proposal-body.tsx'
import { PricingStart } from './pricing-start.tsx'
import { PricingPage } from './pricing-page.tsx'
import { pricingText } from '../../text.ts'
import { DesignSystemSetup, type SetupStart } from './design-system-setup.tsx'

const grid = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] gap-6'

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

  const [detailsId, setDetailsId] = useState<string>()
  const [pricingId, setPricingId] = useState<string>()
  const data = designSystems.data
  const details = data?.designSystems.find(item => item.id === detailsId)
  if (details)
    return (
      <PreviewSession>
        <DesignDetails item={details} onBack={() => setDetailsId(undefined)} />
      </PreviewSession>
    )
  const pricing = data?.designSystems.find(item => item.id === pricingId)
  if (pricing) return <PricingPage key={pricing.id} item={pricing} onBack={() => setPricingId(undefined)} />
  const neutral = data?.designSystems.find(item => item.id === 'deckagent-neutral')
  let body
  if (designSystems.isPending)
    body = (
      <p role="status" className="m-0 text-(length:--t-sm) text-(--mut)">
        {text.loading}
      </p>
    )
  else if (!data)
    body = (
      <div className="flex items-center gap-3">
        <p role="alert" className="m-0 text-(length:--t-sm)">
          {errorText[errorCode(designSystems.error)]}
        </p>
        <Button type="button" onClick={() => void designSystems.refetch()}>
          {text.retry}
        </Button>
      </div>
    )
  else if (setup)
    return (
      <section data-design-setup="" className="flex h-dvh min-w-0 flex-1 flex-col bg-(--content) text-foreground">
        <DesignSystemSetup
          start={setup}
          designSystems={data.designSystems}
          listVersion={data.version}
          background={props.background}
          onDone={() => setSetup(undefined)}
        />
      </section>
    )
  else {
    const builtIn = data.designSystems.filter(item => item.origin === 'built-in')
    const custom = data.designSystems.filter(item => item.origin === 'custom')
    body = (
      <>
        <section className="grid gap-3">
          <h3 className="m-0 text-(length:--t-sm) font-semibold text-(--mut)">{text.yours}</h3>
          {custom.length ? (
            <div className={grid}>
              {custom.map(item => (
                <DesignSystemCard
                  key={item.id}
                  item={item}
                  onEdit={() => setSetup({ from: item, change: true, chooseStart: false })}
                  onNewFrom={() => setSetup({ from: item, change: false, chooseStart: false })}
                  onDetails={() => setDetailsId(item.id)}
                  onPricing={() => setPricingId(item.id)}
                  onDelete={() => setTarget(item)}
                />
              ))}
            </div>
          ) : (
            <p className="m-0 text-(length:--t-sm) text-(--mut)">{text.empty}</p>
          )}
        </section>
        <section className="grid gap-3">
          <div className="flex items-center gap-1.5">
            <h3 className="m-0 text-(length:--t-sm) font-semibold text-(--mut)">{text.builtIn}</h3>
            <InfoTip text={text.builtInNote} />
          </div>
          <div className={grid}>
            {builtIn.map(item => (
              <DesignSystemCard
                key={item.id}
                item={item}
                onNewFrom={() => setSetup({ from: item, change: false, chooseStart: false })}
              />
            ))}
          </div>
        </section>
      </>
    )
  }

  return (
    <section className={`${pageClass} bg-(--content) text-foreground`}>
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto grid w-full max-w-292 gap-8 px-4 py-6 sm:px-7 sm:py-9">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div className="grid min-w-0 gap-1 sm:flex-1">
              <h2 className="m-0 text-2xl font-semibold tracking-tight">{text.title}</h2>
              <p className="m-0 max-w-prose text-base text-(--mut)">{text.intro}</p>
            </div>
            {neutral && (
              <Button
                type="button"
                variant="primary"
                onClick={() => setSetup({ from: neutral, change: false, chooseStart: false })}
              >
                <Plus size={16} strokeWidth={1.75} aria-hidden />
                {text.newDesignSystem}
              </Button>
            )}
          </header>
          {body}
          {data && neutral && (
            <div className="border-t border-(--line) pt-3">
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

function DesignSystemCard(props: {
  readonly item: DesignSystemView
  readonly onEdit?: () => void
  readonly onNewFrom: () => void
  readonly onDetails?: () => void
  readonly onPricing?: () => void
  readonly onDelete?: () => void
}) {
  const { item } = props
  return (
    <article aria-label={item.name} className="grid min-w-0 content-start gap-2.5">
      <Button
        type="button"
        variant="thumbnail"
        aria-label={props.onDetails ? text.details : text.newFrom(item.name)}
        title={props.onDetails ? text.details : text.newFrom(item.name)}
        onClick={props.onDetails ?? props.onNewFrom}
      >
        <DesignSample theme={item.theme} size="cover" assets={item.brandAssets} frame={item.frame} />
      </Button>
      <div className="flex items-center gap-2">
        <h4 className="m-0 min-w-0 flex-1 truncate text-base font-semibold">{item.name}</h4>
        {item.id === 'deckagent-neutral' && (
          <span className="flex items-center gap-1 rounded-full bg-(--accent-soft) px-2 text-xs/5 font-medium text-(--accent-text)">
            <Check size={12} strokeWidth={2} aria-hidden />
            {text.defaultBadge}
          </span>
        )}
        {props.onEdit && props.onDelete && (
          <CardMenu name={item.name} onEdit={props.onEdit} onDelete={props.onDelete} />
        )}
      </div>
      <div className="flex items-center gap-2.5">
        <Swatches theme={item.theme} />
        <span className="text-xs text-(--mut)">
          {item.savedAt === null ? text.builtInMeta : text.saved(shortDate(item.savedAt))}
        </span>
      </div>
      {props.onDetails && (
        <div className="flex flex-wrap items-center gap-1">
          <Button type="button" aria-label={text.newFrom(item.name)} onClick={props.onNewFrom}>
            {text.startFromDesign}
          </Button>
          {props.onPricing && (
            <Button type="button" variant="ghost" onClick={props.onPricing}>
              {pricingText.open}
            </Button>
          )}
        </div>
      )}
    </article>
  )
}

function CardMenu(props: { readonly name: string; readonly onEdit: () => void; readonly onDelete: () => void }) {
  const menu = useMenu({ width: 200 })
  const { onEdit, onDelete } = props
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-haspopup="menu"
        className="relative"
        aria-label={text.actions(props.name)}
        title={text.actions(props.name)}
        {...menu.triggerProps}
      >
        <Ellipsis size={16} strokeWidth={1.75} aria-hidden />
      </Button>
      <MenuSurface {...menu.menuProps} role="menu" aria-label={text.actions(props.name)}>
        <Button
          type="button"
          variant="menu"
          role="menuitem"
          onClick={() => {
            menu.close(true)
            onEdit()
          }}
        >
          <Pencil size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
          <span>{text.edit}</span>
        </Button>
        <div role="separator" className="my-0.5 h-px bg-(--line)" />
        <Button
          type="button"
          variant="menu"
          role="menuitem"
          className="text-(--err)"
          onClick={() => {
            menu.close(true)
            onDelete()
          }}
        >
          <Trash2 size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
          <span>{text.delete}</span>
        </Button>
      </MenuSurface>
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
        <h2 className="m-0 text-base font-semibold">{text.deleteTitle(item.name)}</h2>
        <p className="m-0 text-(length:--t-sm) text-(--mut)">{text.deleteBody(item.name)}</p>
        <p className="m-0 text-sm text-muted-foreground">{pricingText.deleteNote}</p>
        {code && (
          <p role="alert" className="m-0 text-(length:--t-sm)">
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

function DesignDetails({ item, onBack }: { readonly item: DesignSystemView; readonly onBack: () => void }) {
  const report = useDesignReport(item.id, item.version)
  return (
    <section className={`${pageClass} bg-(--content) text-foreground`}>
      <PageBar>
        <Button type="button" onClick={onBack}>
          {text.backToLibrary}
        </Button>
        <h2 className="m-0 min-w-0 flex-1 truncate text-base font-semibold">{item.name}</h2>
      </PageBar>
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="@container/studio mx-auto grid w-full max-w-292 gap-5 px-4 pt-5 pb-12 sm:px-7 sm:pt-7">
          {report.isPending && <p role="status">{text.loading}</p>}
          {report.error && <p role="alert">{errorText[errorCode(report.error)]}</p>}
          {report.data === null && (
            <>
              <DesignSample theme={item.theme} size="cover" assets={item.brandAssets} frame={item.frame} />
              <ul>
                {item.rules.map((rule, i) => (
                  <li key={i}>{rule}</li>
                ))}
              </ul>
              <p className="m-0 text-sm text-(--mut)">{text.noReport}</p>
            </>
          )}
          {report.data && (
            <>
              <p className="m-0 text-sm text-(--mut)">
                {text.original(report.data.from.name, report.data.from.version)}
              </p>
              <ProposalBody
                proposal={{
                  ...report.data,
                  theme: item.theme,
                  rules: item.rules,
                  brandAssets: item.brandAssets,
                  frame: item.frame,
                  slideLayout: item.slideLayout ?? null,
                  ...(item.profile ? { profile: item.profile } : {}),
                }}
              />
            </>
          )}
        </div>
      </div>
    </section>
  )
}
