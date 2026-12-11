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
  useDeleteDesignSystem,
  useDesignSystems,
} from '../../hooks/use-design-systems.ts'
import { useMenu } from '../../hooks/use-menu.ts'
import { designSystemsText as text, errorText } from '../../text.ts'
import { DesignSystemSetup, type SetupStart } from './design-system-setup.tsx'

const grid = 'grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4'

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
const kindIds = ['pitch', 'lecture', 'student', 'business'] as const

/** The meta line of a card, with the name of its deck kind when it has one (FR-144.e). */
function withKindName(meta: string, kind: DesignSystemView['deckKind']): string {
  return kind === undefined ? meta : text.withKind(meta, text.deckKindNames[kind])
}

export function DesignSystemsPage(props: { readonly background: string }) {
  const designSystems = useDesignSystems()
  const [target, setTarget] = useState<DesignSystemView | undefined>()
  const [setup, setSetup] = useState<SetupStart | undefined>()

  const data = designSystems.data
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
      <section className={pageClass}>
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
          <div className="flex items-center gap-1.5">
            <h3 className="m-0 text-(length:--t-sm) font-semibold text-(--mut)">{text.builtIn}</h3>
            <InfoTip text={text.builtInNote} />
          </div>
          <div className={grid}>
            {builtIn
              .filter(item => item.deckKind === undefined)
              .map(item => (
                <DesignSystemCard
                  key={item.id}
                  item={item}
                  onNewFrom={() => setSetup({ from: item, change: false, chooseStart: false })}
                />
              ))}
          </div>
          {kindIds.map(kind => {
            const items = builtIn.filter(item => item.deckKind === kind)
            if (items.length === 0) return null
            return (
              <div key={kind} className="grid gap-2">
                <h4 className="m-0 text-(length:--t-sm) font-semibold">{text.deckKindNames[kind]}</h4>
                <div className={grid}>
                  {items.map(item => (
                    <DesignSystemCard
                      key={item.id}
                      item={item}
                      onNewFrom={() => setSetup({ from: item, change: false, chooseStart: false })}
                    />
                  ))}
                </div>
              </div>
            )
          })}
        </section>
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
                  onDelete={() => setTarget(item)}
                />
              ))}
            </div>
          ) : (
            <p className="m-0 text-(length:--t-sm) text-(--mut)">{text.empty}</p>
          )}
        </section>
      </>
    )
  }

  return (
    <section className={pageClass}>
      <PageBar>
        <span className="font-medium">{text.title}</span>
      </PageBar>
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto grid w-full max-w-252 gap-8 px-6 py-8">
          <header className="flex items-start gap-4">
            <div className="flex flex-1 items-center gap-2">
              <h2 className="m-0 text-2xl font-semibold">{text.title}</h2>
              <InfoTip text={text.intro} />
            </div>
            {neutral && (
              <Button
                type="button"
                variant="primary"
                onClick={() => setSetup({ from: neutral, change: false, chooseStart: true })}
              >
                <Plus size={16} strokeWidth={1.75} aria-hidden />
                {text.newDesignSystem}
              </Button>
            )}
          </header>
          {body}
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
  readonly onDelete?: () => void
}) {
  const { item } = props
  return (
    <article
      aria-label={item.name}
      className="relative grid gap-2.5 rounded-[20px] border border-(--line) bg-(--card) p-3.5"
    >
      <Button
        type="button"
        variant="thumbnail"
        aria-label={text.newFrom(item.name)}
        title={text.newFrom(item.name)}
        className="absolute inset-0 rounded-[20px] active:not-disabled:scale-100"
        onClick={props.onNewFrom}
      />
      <DesignSample theme={item.theme} size="card" assets={item.brandAssets} frame={item.frame} />
      <div className="flex items-center gap-2">
        <h4 className="m-0 min-w-0 flex-1 truncate text-(length:--t-sm) font-semibold">{item.name}</h4>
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
          {withKindName(item.savedAt === null ? text.builtInMeta : text.saved(shortDate(item.savedAt)), item.deckKind)}
        </span>
      </div>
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
