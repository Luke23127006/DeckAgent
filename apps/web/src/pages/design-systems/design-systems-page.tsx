import type { DesignSystemView } from '@deckagent/host-contracts'
import { Ellipsis, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { DesignSample, Swatches } from '../../components/design-sample.tsx'
import { Button } from '../../components/ui/button.tsx'
import { Dialog } from '../../components/ui/dialog.tsx'
import {
  designSystemsError as errorCode,
  useDeleteDesignSystem,
  useDesignSystems,
} from '../../hooks/use-design-systems.ts'
import { useMenu } from '../../hooks/use-menu.ts'
import { designSystemsText as text, errorText } from '../../text.ts'
import { settingsBackground } from '../settings/settings-page.tsx'

const grid = 'grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4'

function hasBackground(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'background' in state && state.background !== undefined
}

function historyIndex(): number | undefined {
  const state: unknown = window.history.state
  if (typeof state !== 'object' || state === null || !('idx' in state)) return undefined
  return typeof state.idx === 'number' ? state.idx : undefined
}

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

/** The library of design systems, as a dialog over the screen that opened it (FR-144, FR-144.b). */
export function DesignSystemsDialog() {
  const navigate = useNavigate()
  const location = useLocation()
  const designSystems = useDesignSystems()
  const [closing, setClosing] = useState(false)
  const [target, setTarget] = useState<DesignSystemView | undefined>()
  const left = useRef(false)

  // The dialog goes back in the history when the chat opened it, so Back does not open it again.
  useEffect(() => {
    if (!closing || left.current) return
    left.current = true
    const index = historyIndex()
    if (hasBackground(location.state) && index !== undefined && index > 0) navigate(-1)
    else navigate({ pathname: settingsBackground(location.state), hash: location.hash }, { replace: true })
  }, [closing, location, navigate])

  if (closing) return null

  const data = designSystems.data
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
  else {
    const builtIn = data.designSystems.filter(item => item.origin === 'built-in')
    const custom = data.designSystems.filter(item => item.origin === 'custom')
    body = (
      <>
        <section className="grid gap-3">
          <h3 className="m-0 text-(length:--t-sm) font-semibold text-(--mut)">{text.builtIn}</h3>
          <div className={grid}>
            {builtIn.map(item => (
              <DesignSystemCard key={item.id} item={item} />
            ))}
          </div>
          <p className="m-0 text-xs text-(--mut)">{text.builtInNote}</p>
        </section>
        <section className="grid gap-3">
          <h3 className="m-0 text-(length:--t-sm) font-semibold text-(--mut)">{text.yours}</h3>
          {custom.length ? (
            <div className={grid}>
              {custom.map(item => (
                <DesignSystemCard key={item.id} item={item} onDelete={() => setTarget(item)} />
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
    <>
      <Dialog open className="design-systems-dialog w-[min(960px,calc(100vw-32px))]" onClose={() => setClosing(true)}>
        <div className="grid gap-6 p-6">
          <header className="flex items-start gap-4">
            <div className="grid flex-1 gap-1">
              <h2 className="m-0 text-xl font-semibold">{text.title}</h2>
              <p className="m-0 max-w-[60ch] text-(length:--t-sm) text-(--mut)">{text.intro}</p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={text.close}
              title={text.close}
              onClick={() => setClosing(true)}
            >
              <X size={17} strokeWidth={1.75} aria-hidden />
            </Button>
          </header>
          {body}
        </div>
      </Dialog>
      {target && data && (
        <DeleteConfirmation
          item={target}
          listVersion={data.version}
          onRefetch={() => void designSystems.refetch()}
          onDone={() => setTarget(undefined)}
        />
      )}
    </>
  )
}

function DesignSystemCard(props: { readonly item: DesignSystemView; readonly onDelete?: () => void }) {
  const { item } = props
  return (
    <article aria-label={item.name} className="grid gap-2.5 rounded-lg border border-(--line) bg-(--card) p-3">
      <DesignSample theme={item.theme} size="card" />
      <div className="flex items-center gap-2">
        <h4 className="m-0 min-w-0 flex-1 truncate text-(length:--t-sm) font-semibold">{item.name}</h4>
        {item.id === 'deckagent-neutral' && (
          <span className="rounded-full border border-(--line) px-2 text-xs text-(--mut)">{text.defaultBadge}</span>
        )}
        {props.onDelete && <CardMenu name={item.name} onDelete={props.onDelete} />}
      </div>
      <div className="flex items-center justify-between gap-2">
        <Swatches theme={item.theme} />
        <span className="text-xs text-(--mut)">
          {item.savedAt === null ? text.builtInMeta : text.saved(shortDate(item.savedAt))}
        </span>
      </div>
    </article>
  )
}

function CardMenu(props: { readonly name: string; readonly onDelete: () => void }) {
  const menu = useMenu({ width: 200 })
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-haspopup="menu"
        aria-label={text.actions(props.name)}
        title={text.actions(props.name)}
        {...menu.triggerProps}
      >
        <Ellipsis size={16} strokeWidth={1.75} aria-hidden />
      </Button>
      <div
        {...menu.menuProps}
        role="menu"
        aria-label={text.actions(props.name)}
        className="fixed z-50 grid gap-0.5 overflow-auto rounded-2xl border border-(--edge) bg-(--card) p-1 text-(length:--t-sm) text-(--ink) shadow-(--pop) transition-[opacity,transform] duration-150 ease-(--ease-out) data-[side=above]:origin-bottom-right data-[side=below]:origin-top-right starting:scale-95 starting:opacity-0 motion-reduce:transition-none"
      >
        <Button
          type="button"
          variant="menu"
          role="menuitem"
          className="text-(--err)"
          onClick={() => {
            menu.close(true)
            props.onDelete()
          }}
        >
          <Trash2 size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
          <span>{text.delete}</span>
        </Button>
      </div>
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
