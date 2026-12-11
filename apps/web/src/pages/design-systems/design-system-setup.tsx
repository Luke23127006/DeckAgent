import type {
  DeckStartView,
  DesignSystemProposal,
  DesignSystemView,
  LogoCorner,
  LogoPlacement,
  LogoSize,
  ModelSelection,
} from '@deckagent/host-contracts'
import { Check, ChevronLeft, ChevronRight, TriangleAlert, X } from 'lucide-react'
import { createContext, type ReactNode, useContext, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { DesignSample, Swatches } from '../../components/design-sample.tsx'
import { Button } from '../../components/ui/button.tsx'
import { cn } from '../../components/ui/cn.ts'
import { useChats } from '../../hooks/use-chats.ts'
import {
  designSystemName,
  designSystemsError,
  nameTakenBy,
  proposalError,
  readerSelection,
  useBrandFiles,
  useDeckStarts,
  useDesignSystemProposal,
  useRemoveProposalAsset,
  useRemoveProposalFrame,
  useRemoveProposalSlideLayout,
  useSaveDesignSystem,
  useStartDesignSystemProposal,
  useStopDesignSystemProposal,
} from '../../hooks/use-design-systems.ts'
import { useSettings } from '../../hooks/use-settings.ts'
import { useWorkspaces } from '../../hooks/use-workspaces.ts'
import { deckText, designSystemSetupText as text, designSystemsText, errorText } from '../../text.ts'
import { BrandFilesArea } from './brand-files.tsx'
import { InfoTip } from './info-tip.tsx'
import { PageBar } from './page-bar.tsx'

export interface SetupStart {
  readonly from: DesignSystemView
  readonly change: boolean
  readonly chooseStart: boolean
}

type Step = 'start' | 'rules'

type KindChoice = (typeof text.kinds)[number][0]

/** The design systems that a setup can start from: those of the kind, then DeckAgent Neutral, or each one for `other`. */
function startList(designSystems: readonly DesignSystemView[], kind: KindChoice): readonly DesignSystemView[] {
  if (kind === 'other') return designSystems
  return [
    ...designSystems.filter(item => item.deckKind === kind),
    ...designSystems.filter(item => item.id === 'deckagent-neutral'),
  ]
}

type Stage = 'review' | 'save'

/** How the last reading ended without a proposal. */
type Ended = { readonly kind: 'stopped' } | { readonly kind: 'failed'; readonly code: string | null }

const field =
  'w-full rounded-md border border-(--line) bg-(--card) px-3 py-2 text-(length:--t-sm) text-(--ink) focus-visible:outline-2 focus-visible:outline-(--ring)'

const panel = 'rounded-2xl border border-(--line) bg-(--card)'

/** The corner and the size of the logo that the user chose in the review. */
type PlacementChoice = { readonly corner?: LogoCorner | undefined; readonly size?: LogoSize | undefined }

/** The placement of the logo: the choice of the user, else the placement of the proposal (FR-099.h). */
function chosenPlacement(proposal: DesignSystemProposal, choice: PlacementChoice): LogoPlacement | null {
  const logo = proposal.brandAssets.find(asset => asset.kind === 'logo')
  if (!logo) return null
  const corner = choice.corner ?? logo.placement?.corner
  const size = choice.size ?? logo.placement?.size
  return corner && size ? { corner, size } : null
}

/** The proposal with the placement that the user sees on the sample slide. */
function withPlacement(proposal: DesignSystemProposal, placement: LogoPlacement | null): DesignSystemProposal {
  return {
    ...proposal,
    brandAssets: proposal.brandAssets.map(asset => {
      if (asset.kind !== 'logo') return asset
      const bare = { id: asset.id, kind: asset.kind, name: asset.name, mediaType: asset.mediaType, role: asset.role }
      return placement ? { ...bare, placement } : bare
    }),
  }
}

const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const
const sizes = ['small', 'medium', 'large'] as const

function changedDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(date)
}

/** The decks with slides that a setup can start from, in every workspace (UC-010.A11, FR-097.h). */
function DeckChoices(props: {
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

/** The corner and the size of the logo on the slides. The user chooses them when no rule gives them (FR-099.h). */
function LogoPlacementFields(props: {
  readonly source: DesignSystemProposal
  readonly placement: LogoPlacement | undefined
  readonly choice: PlacementChoice
  readonly onChoose: (choice: PlacementChoice) => void
}) {
  const id = useId()
  const { source } = props
  const corner = props.choice.corner ?? source.brandAssets.find(asset => asset.kind === 'logo')?.placement?.corner
  const size = props.choice.size ?? source.brandAssets.find(asset => asset.kind === 'logo')?.placement?.size
  const fromText = !props.placement
    ? text.placementNeeded
    : props.choice.corner || props.choice.size
      ? text.placementChosen
      : source.logoPlacementFrom === 'kept'
        ? text.keptFrom(source.from.name)
        : source.logoPlacementFrom === 'file' && source.logoPlacementFile
          ? text.fromFile(source.logoPlacementFile.file, source.logoPlacementFile.location)
          : text.placementFromRules
  return (
    <section className={cn(panel, 'grid gap-3 p-4')}>
      <div className="grid min-w-0 gap-3">
        <div className="flex items-center gap-2">
          <h3 className="m-0 text-(length:--t-sm) font-semibold">{text.logoPlacementTitle}</h3>
          <InfoTip text={text.logoPlacementNote} />
        </div>
        <div className="flex flex-wrap gap-3">
          <div className="grid min-w-40 gap-1">
            <label htmlFor={`${id}-corner`} className="text-xs font-medium">
              {text.logoCornerLabel}
            </label>
            <select
              id={`${id}-corner`}
              className={field}
              value={corner ?? ''}
              onChange={event => props.onChoose({ corner: corners.find(item => item === event.target.value) })}
            >
              {!corner && <option value="">{text.choosePlacement}</option>}
              {corners.map(item => (
                <option key={item} value={item}>
                  {text.logoCorners[item]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid min-w-32 gap-1">
            <label htmlFor={`${id}-size`} className="text-xs font-medium">
              {text.logoSizeLabel}
            </label>
            <select
              id={`${id}-size`}
              className={field}
              value={size ?? ''}
              onChange={event => props.onChoose({ size: sizes.find(item => item === event.target.value) })}
            >
              {!size && <option value="">{text.choosePlacement}</option>}
              {sizes.map(item => (
                <option key={item} value={item}>
                  {text.logoSizes[item]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className={cn('m-0 text-xs', props.placement ? 'text-(--mut)' : 'text-(--err)')}>{fromText}</p>
      </div>
    </section>
  )
}

/** The place under the scroll area where the footer of the step shows. */
const FooterSlot = createContext<HTMLElement | null>(null)

/** The steps of a new or a changed custom design system: start, brand rules, reading and review (UC-010). */
export function DesignSystemSetup(props: {
  readonly start: SetupStart
  readonly designSystems: readonly DesignSystemView[]
  readonly listVersion: number
  readonly background: string
  readonly onDone: () => void
}) {
  const { start } = props
  const [setupId] = useState(() => crypto.randomUUID())
  const ids = useId()
  const [step, setStep] = useState<Step>(start.chooseStart ? 'start' : 'rules')
  const [from, setFrom] = useState(start.from)
  const [deck, setDeck] = useState<DeckStartView | undefined>()
  const [choice, setChoice] = useState<PlacementChoice>({})
  const [words, setWords] = useState('')
  const [kind, setKind] = useState<KindChoice>(
    props.designSystems.find(item => item.id === start.from.id)?.deckKind ?? 'other',
  )
  const [content, setContent] = useState('')
  const [chosen, setChosen] = useState<ModelSelection | undefined>()
  const [requestId, setRequestId] = useState<string | undefined>()
  const [ended, setEnded] = useState<Ended | undefined>()
  const [stage, setStage] = useState<Stage>('review')
  const [footerSlot, setFooterSlot] = useState<HTMLElement | null>(null)
  const settings = useSettings()
  const chats = useChats()
  const reading = useStartDesignSystemProposal()
  const proposal = useDesignSystemProposal(requestId)
  const stop = useStopDesignSystemProposal()
  const files = useBrandFiles(setupId)

  const status = requestId === undefined ? undefined : proposal.data?.status
  if (status === 'stopped' || status === 'failed') {
    setRequestId(undefined)
    setEnded(status === 'stopped' ? { kind: 'stopped' } : { kind: 'failed', code: proposal.data?.errorCode ?? null })
  }

  const options = (settings.data?.providers ?? []).flatMap(provider =>
    provider.models.map(model => ({
      key: JSON.stringify([provider.id, model]),
      selection: { provider: provider.id, model },
      label: text.modelOption(provider.displayName, model),
    })),
  )
  const selection = chosen ?? readerSelection(settings.data, chats.data, props.background)
  const selectedKey = selection ? JSON.stringify([selection.provider, selection.model]) : ''
  const proposed = proposal.data?.status === 'proposed' ? (proposal.data.proposal ?? undefined) : undefined
  const placement = proposed ? chosenPlacement(proposed, choice) : null
  const reviewed = proposed ? withPlacement(proposed, placement) : undefined
  const startName = deck ? (deck.title ?? text.untitledDeck) : from.name
  const current = reviewed ? (stage === 'save' ? 3 : 2) : step === 'start' ? 0 : 1
  const backToRules = () => {
    setRequestId(undefined)
    setStage('review')
  }
  const done = () => {
    files.discard()
    props.onDone()
  }
  const cancel = () => {
    if (requestId !== undefined && status === 'reading') stop.mutate(requestId, { onSettled: done })
    else done()
  }
  const cancelButton = (
    <Button type="button" variant="ghost" onClick={cancel}>
      {text.cancel}
    </Button>
  )

  let body: ReactNode
  if (requestId !== undefined && reviewed && stage === 'save')
    body = (
      <SaveStep
        requestId={requestId}
        proposal={reviewed}
        logoPlacement={placement}
        designSystems={props.designSystems}
        listVersion={props.listVersion}
        onBack={() => setStage('review')}
        onDone={done}
      />
    )
  else if (requestId !== undefined && reviewed)
    body = (
      <ReviewStep
        requestId={requestId}
        proposal={reviewed}
        source={proposed ?? reviewed}
        choice={choice}
        onChoose={next => setChoice(current => ({ ...current, ...next }))}
        onAnswer={backToRules}
        onContinue={() => setStage('save')}
      />
    )
  else if (requestId !== undefined)
    body = (
      <>
        <section className="grid gap-2">
          <h2 className="m-0 text-xl font-semibold">{text.readingTitle}</h2>
          <p role="status" className="m-0 flex items-center gap-2 text-(length:--t-sm) text-(--mut)">
            <span aria-hidden className="size-2 rounded-full bg-(--accent-fill)" />
            {text.running(proposal.data?.selection.model ?? selection?.model ?? '')}
          </p>
        </section>
        <SetupFooter note={text.nothingSavedYet}>
          <Button
            type="button"
            disabled={stop.isPending}
            onClick={() =>
              stop.mutate(requestId, {
                onSuccess: () => {
                  setRequestId(undefined)
                  setEnded({ kind: 'stopped' })
                },
              })
            }
          >
            {text.stop}
          </Button>
        </SetupFooter>
      </>
    )
  else if (step === 'start')
    body = (
      <>
        <section className="grid gap-4">
          <div className="flex items-center gap-2">
            <h2 className="m-0 text-xl font-semibold">{text.startTitle}</h2>
            <InfoTip text={text.startIntro} />
          </div>
          <div role="radiogroup" aria-label={text.kindLabel} className="flex flex-wrap items-center gap-2">
            <span className="text-(length:--t-sm) font-semibold">{text.kindLabel}</span>
            {text.kinds.map(([value, label]) => (
              <label
                key={value}
                className="flex cursor-pointer items-center gap-2 rounded-full border border-(--line) px-3 py-1 text-(length:--t-sm) has-checked:border-(--accent-fill) has-checked:bg-(--accent-soft)"
              >
                <input
                  type="radio"
                  className="accent-(--accent-fill)"
                  name={`kind-${setupId}`}
                  checked={kind === value}
                  onChange={() => {
                    setKind(value)
                    const list = startList(props.designSystems, value)
                    if (!list.some(item => item.id === from.id)) {
                      const neutral = list.find(item => item.id === 'deckagent-neutral')
                      if (neutral) setFrom(neutral)
                    }
                  }}
                />
                {label}
              </label>
            ))}
          </div>
          <div className={cn(panel, 'grid gap-3 p-4 ring-2 ring-(--ring)')}>
            <div className="flex items-start gap-3 px-1">
              <span
                aria-hidden
                className="mt-0.5 size-4.5 shrink-0 rounded-full border-[5px] border-(--accent-fill) bg-(--card)"
              />
              <div className="flex items-center gap-2">
                <h3 className="m-0 text-base font-semibold">{text.startOptionTitle}</h3>
                <InfoTip text={text.startOptionDescription} />
              </div>
            </div>
            <div role="radiogroup" aria-label={text.steps[0]} className="grid gap-0.5 pl-7">
              {startList(props.designSystems, kind).map(item => (
                <label
                  key={item.id}
                  className="flex cursor-pointer flex-row items-center gap-3 rounded-xl px-2.5 py-2 has-checked:bg-(--accent-soft)"
                >
                  <input
                    type="radio"
                    className="peer sr-only"
                    name={`start-${setupId}`}
                    checked={!deck && item.id === from.id}
                    onChange={() => {
                      setFrom(item)
                      setDeck(undefined)
                    }}
                  />
                  <span
                    aria-hidden
                    className="size-4 shrink-0 rounded-full border-[1.5px] border-(--line-strong) bg-(--card) peer-checked:border-[5px] peer-checked:border-(--accent-fill) peer-focus-visible:outline-2 peer-focus-visible:outline-(--ring)"
                  />
                  <DesignSample theme={item.theme} size="row" />
                  <span className="min-w-0 truncate text-(length:--t-sm) font-medium">{item.name}</span>
                  {item.id === 'deckagent-neutral' && (
                    <span className="rounded-full bg-(--accent-soft) px-2 text-xs/5 font-medium text-(--accent-text)">
                      {designSystemsText.defaultBadge}
                    </span>
                  )}
                  <span className="text-xs text-(--mut)">
                    {item.origin === 'built-in' ? designSystemsText.builtIn : designSystemsText.yours}
                  </span>
                  <span className="ml-auto">
                    <Swatches theme={item.theme} />
                  </span>
                </label>
              ))}
            </div>
          </div>
          <DeckChoices name={`start-${setupId}`} chosen={deck?.sessionId} onChoose={setDeck} />
        </section>
        <SetupFooter note={text.nothingSaved}>
          {cancelButton}
          <Button type="button" variant="primary" onClick={() => setStep('rules')}>
            {text.continue}
          </Button>
        </SetupFooter>
      </>
    )
  else {
    const code = reading.error
      ? designSystemsError(reading.error)
      : ended?.kind === 'failed'
        ? proposalError(ended.code)
        : undefined
    body = (
      <>
        <section className="grid gap-5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <h2 className="m-0 text-xl font-semibold">
                {start.change ? text.editTitle(from.name) : text.rulesTitle}
              </h2>
              <InfoTip text={text.rulesIntro} />
            </div>
            <p className="m-0 flex items-center gap-1.5 rounded-full bg-(--fill) py-1 pr-2 pl-3 text-xs">
              <span>{text.startsFrom(startName)}</span>
              {!start.change && (
                <Button type="button" variant="link" size="compact" onClick={() => setStep('start')}>
                  {text.change}
                </Button>
              )}
            </p>
          </div>
          <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
            <div className="grid gap-3">
              <div className="grid gap-1.5">
                <label htmlFor={`${ids}-words`} className="text-(length:--t-sm) font-semibold">
                  {text.rulesLabel}
                </label>
                <textarea
                  id={`${ids}-words`}
                  rows={9}
                  className={cn(field, 'resize-y leading-relaxed')}
                  value={words}
                  onChange={event => setWords(event.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <label htmlFor={`${ids}-content`} className="text-(length:--t-sm) font-semibold">
                  {text.contentLabel}
                </label>
                <textarea
                  id={`${ids}-content`}
                  rows={3}
                  maxLength={2000}
                  aria-describedby={`${ids}-content-hint`}
                  className={cn(field, 'resize-y leading-relaxed')}
                  value={content}
                  onChange={event => setContent(event.target.value)}
                />
                <p id={`${ids}-content-hint`} className="m-0 text-xs text-(--mut)">
                  {text.contentHint}
                </p>
              </div>
              <BrandFilesArea files={files} />
              {ended?.kind === 'stopped' && (
                <p role="status" className="m-0 text-(length:--t-sm) text-(--mut)">
                  {text.stopped}
                </p>
              )}
              {code && (
                <p role="alert" className="m-0 text-(length:--t-sm) text-(--err)">
                  {errorText[code]}
                </p>
              )}
            </div>
            <aside className={cn(panel, 'grid gap-3 p-4')}>
              {options.length > 0 ? (
                <div className="grid gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <label htmlFor={`${ids}-model`} className="text-(length:--t-sm) font-semibold">
                      {text.readWith}
                    </label>
                    <InfoTip text={text.readWithNote} />
                  </div>
                  <select
                    id={`${ids}-model`}
                    className={field}
                    value={selectedKey}
                    onChange={event => setChosen(options.find(option => option.key === event.target.value)?.selection)}
                  >
                    {options.map(option => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                settings.data && <p className="m-0 text-(length:--t-sm) text-(--mut)">{text.noModel}</p>
              )}
              <hr className="m-0 border-0 border-t border-(--line)" />
              <div className="grid gap-1.5">
                <div className="flex items-center gap-1.5">
                  <h3 className="m-0 text-(length:--t-sm) font-semibold">{text.readsTitle}</h3>
                  <InfoTip text={text.readsNote} />
                </div>
                <ul className="m-0 grid list-none gap-1 p-0 text-xs">
                  {text.readsItems.map(item => (
                    <li key={item}>· {item}</li>
                  ))}
                </ul>
              </div>
            </aside>
          </div>
        </section>
        <SetupFooter
          alignEnd
          lead={
            <Button type="button" variant="ghost" onClick={() => (start.chooseStart ? setStep('start') : cancel())}>
              <ChevronLeft size={14} strokeWidth={1.75} aria-hidden />
              {text.back}
            </Button>
          }
          note={text.decksUnchanged}
        >
          <Button
            type="button"
            variant="primary"
            disabled={
              (!deck &&
                !words.trim() &&
                !content.trim() &&
                !files.readable &&
                !files.rows.some(row => row.state === 'ready' && row.use !== null)) ||
              files.uploading ||
              !selection ||
              options.length === 0 ||
              reading.isPending
            }
            onClick={() => {
              if (!selection) return
              setEnded(undefined)
              setChoice({})
              reading.mutate(
                {
                  setupId,
                  selection,
                  words,
                  from: deck ? deck.designSystem : { id: from.id, version: from.version },
                  change: start.change,
                  ...(deck ? { deck: deck.sessionId } : {}),
                  ...(kind !== 'other' ? { deckKind: kind } : {}),
                  ...(content.trim() ? { content } : {}),
                },
                { onSuccess: view => setRequestId(view.requestId) },
              )
            }}
          >
            {text.read}
          </Button>
        </SetupFooter>
      </>
    )
  }

  const wide = !(step === 'start' && requestId === undefined)
  return (
    <FooterSlot value={footerSlot}>
      <PageBar>
        <Button type="button" variant="link" size="compact" className="px-0 font-medium text-(--mut)" onClick={cancel}>
          {designSystemsText.title}
        </Button>
        <ChevronRight size={13} strokeWidth={1.75} aria-hidden className="text-(--mut)" />
        <span className="font-medium">{start.change ? text.editTitle(start.from.name) : text.breadcrumbNew}</span>
      </PageBar>
      <div className="min-h-0 flex-1 overflow-auto">
        <div className={cn('mx-auto grid w-full gap-6 px-6 py-8', wide ? 'max-w-252' : 'max-w-203')}>
          <ol aria-label={text.stepsLabel} className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0">
            {text.steps.map((name, index) => (
              <li
                key={name}
                aria-current={index === current ? 'step' : undefined}
                className="flex items-center gap-1.5"
              >
                {index > 0 && <span aria-hidden className="h-px w-4.5 bg-(--line-strong)" />}
                <span
                  className={cn(
                    'flex h-6 items-center gap-1.5 rounded-full pr-2.5 pl-1 text-xs text-(--mut)',
                    index === current && 'bg-(--accent-soft) font-medium text-(--accent-text)',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'grid size-4 place-items-center rounded-full border border-(--line-strong) text-[10px] font-semibold',
                      index === current && 'border-transparent bg-(--accent-fill) text-(--on-accent)',
                      index < current && 'border-transparent bg-(--ink) text-(--card)',
                    )}
                  >
                    {index < current ? <Check size={10} strokeWidth={3} /> : index + 1}
                  </span>
                  {name}
                </span>
              </li>
            ))}
          </ol>
          {body}
        </div>
      </div>
      <div ref={setFooterSlot} className="shrink-0" />
    </FooterSlot>
  )
}

/**
 * The bar under a step: the actions are at the right and a note is next to them. It spans the room of the page, and
 * its content has the width of the page.
 */
function SetupFooter(props: {
  readonly lead?: ReactNode
  readonly note?: string
  readonly notice?: string | undefined
  readonly alignEnd?: boolean
  readonly children: ReactNode
}) {
  const slot = useContext(FooterSlot)
  if (!slot) return null
  return createPortal(
    <footer className="border-t border-(--line) bg-(--fill)">
      <div className="mx-auto flex w-full max-w-252 flex-wrap items-center gap-3 px-6 py-3">
        {props.lead}
        <div className={cn('flex min-w-0 flex-1 items-center gap-2', props.alignEnd && 'justify-end')}>
          {props.notice && <p className="m-0 text-xs text-(--mut)">{props.notice}</p>}
          {props.note && <InfoTip text={props.note} />}
        </div>
        {props.children}
      </div>
    </footer>,
    slot,
  )
}

const pixelRoles = new Set(['type.display', 'type.heading', 'type.body', 'type.caption', 'space.unit'])

/** The proposal as the user checks it: the sample slide, the rules and the theme values with their source. */
function ProposalBody(props: {
  readonly proposal: DesignSystemProposal
  readonly logoFields?: ReactNode
  readonly onRemove?: (assetId: string) => void
  readonly onRemoveFrame?: () => void
  readonly onRemoveSlideLayout?: () => void
  readonly removing?: boolean
}) {
  const { proposal } = props
  const kept = text.keptFrom(proposal.from.name)
  const words = new Map(Object.entries(proposal.sources))
  const conflicted = new Set(proposal.conflicts.map(conflict => conflict.subject))
  const fromText = (role: string) => {
    const source = words.get(role)
    if (source === 'kept') return kept
    const file = source === 'file' ? new Map(Object.entries(proposal.fileSources)).get(role) : undefined
    return file ? text.fromFile(file.file, file.location) : text.yourRules
  }
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
      <div className="grid gap-4">
        {props.logoFields}
        <figure className="m-0 grid gap-1.5">
          <DesignSample
            theme={proposal.theme}
            size="card"
            assets={proposal.brandAssets}
            logoSlots={props.logoFields !== undefined}
            frame={proposal.frame}
          />
          <figcaption className="text-xs text-(--mut)">{text.sampleCaption}</figcaption>
        </figure>
        <section className="grid gap-1.5">
          <h3 className="m-0 text-(length:--t-sm) font-semibold text-(--mut)">{text.rulesInWords}</h3>
          <ul className="m-0 grid list-none gap-1.5 p-0 text-(length:--t-sm)">
            {proposal.rules.map((rule, index) => {
              const from = proposal.ruleSources[index]
              return (
                <li key={`${index}-${rule}`}>
                  {rule}
                  {from && (
                    <span className="ml-1.5 text-xs text-(--mut)">{text.fromFile(from.file, from.location)}</span>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
        {proposal.brandAssets.length > 0 && (
          <section className="grid gap-1.5">
            <h3 className="m-0 text-(length:--t-sm) font-semibold text-(--mut)">{text.assetsTitle}</h3>
            <ul className="m-0 grid list-none gap-1.5 p-0 text-(length:--t-sm)">
              {proposal.brandAssets.map(asset => (
                <li key={asset.id} className="flex min-h-6 items-center gap-1">
                  <span className="min-w-0 truncate">
                    {text.assetLine(
                      asset.kind === 'logo'
                        ? text.logoRole
                        : asset.role === 'font.heading'
                          ? text.headingFontRole
                          : text.bodyFontRole,
                      asset.name,
                    )}
                  </span>
                  {props.onRemove && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="compact"
                      aria-label={text.removeAsset(asset.name)}
                      title={text.removeAsset(asset.name)}
                      disabled={props.removing}
                      onClick={() => props.onRemove?.(asset.id)}
                    >
                      <X size={14} strokeWidth={1.75} aria-hidden />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {proposal.frame.length > 0 && (
          <section className="grid gap-1.5">
            <h3 className="m-0 text-(length:--t-sm) font-semibold text-(--mut)">{text.frameTitle}</h3>
            <p className="m-0 flex min-h-6 items-center gap-1 text-(length:--t-sm)">
              <span className="min-w-0 truncate">
                {proposal.frameFile
                  ? text.frameFromFile(proposal.frame.length, proposal.frameFile.file, proposal.frameFile.location)
                  : text.frameKept(proposal.frame.length, proposal.from.name)}
              </span>
              {props.onRemoveFrame && (
                <Button
                  type="button"
                  variant="ghost"
                  size="compact"
                  aria-label={text.removeFrame}
                  title={text.removeFrame}
                  disabled={props.removing}
                  onClick={props.onRemoveFrame}
                >
                  <X size={14} strokeWidth={1.75} aria-hidden />
                </Button>
              )}
            </p>
          </section>
        )}
        {proposal.slideLayout && (
          <section className="grid gap-1.5">
            <h3 className="m-0 text-(length:--t-sm) font-semibold text-(--mut)">{text.slideLayoutTitle}</h3>
            <p className="m-0 flex min-h-6 items-center gap-1 text-(length:--t-sm)">
              <span className="min-w-0 truncate">
                {proposal.slideLayoutFrom === 'file' && proposal.slideLayoutFile
                  ? text.slideLayoutFromFile(proposal.slideLayoutFile.file, proposal.slideLayoutFile.location)
                  : text.slideLayoutKept(proposal.from.name)}
              </span>
              {props.onRemoveSlideLayout && (
                <Button
                  type="button"
                  variant="ghost"
                  size="compact"
                  aria-label={text.removeSlideLayout}
                  title={text.removeSlideLayout}
                  disabled={props.removing}
                  onClick={props.onRemoveSlideLayout}
                >
                  <X size={14} strokeWidth={1.75} aria-hidden />
                </Button>
              )}
            </p>
            <ul className="m-0 grid list-none gap-1 p-0 text-(length:--t-sm)">
              {proposal.slideLayout.margin !== undefined && <li>{text.marginLine(proposal.slideLayout.margin)}</li>}
              {proposal.slideLayout.titleAlign && <li>{text.titleAlignLine(proposal.slideLayout.titleAlign)}</li>}
              {(
                [
                  ['cover', text.coverLine],
                  ['section', text.sectionLine],
                ] as const
              ).map(([kind, label]) => {
                const style = proposal.slideLayout?.[kind]
                return (
                  style && (
                    <li key={kind} className="flex items-center gap-1.5">
                      <span>{label}</span>
                      {[style.background, style.text].map((colour, at) => (
                        <span
                          key={at}
                          aria-hidden
                          className="size-3 shrink-0 rounded-full border border-(--line)"
                          style={{ backgroundColor: colour }}
                        />
                      ))}
                    </li>
                  )
                )
              })}
              {proposal.slideLayout.chrome?.map(item => (
                <li key={item.role}>{text.chromeLine(item.role, item.corner)}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <div className="grid gap-4">
        <section className="grid gap-1.5">
          <div className={cn(panel, 'px-3.5 py-1')}>
            <table className="w-full border-collapse text-left text-(length:--t-sm)">
              <caption className="pb-2 text-left font-semibold text-(--mut)">
                <span className="inline-flex items-center gap-1.5">
                  {text.themeValues}
                  <InfoTip text={text.missedNote} />
                </span>
              </caption>
              <thead>
                <tr className="text-xs text-(--mut)">
                  <th className="h-7 pr-3 font-normal">{text.role}</th>
                  <th className="h-7 pr-3 font-normal">{text.value}</th>
                  <th className="h-7 font-normal">{text.from}</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(proposal.theme).map(([role, value]) => {
                  const shown = pixelRoles.has(role) ? `${value} px` : String(value)
                  return (
                    <tr key={role} className={cn('border-t border-(--line)', conflicted.has(role) && 'bg-(--err)/10')}>
                      <td className="h-7 pr-3 font-mono text-xs">{role}</td>
                      <td className="h-7 pr-3">
                        <span className="flex items-center gap-1.5">
                          {typeof value === 'string' && value.startsWith('#') && (
                            <span
                              aria-hidden
                              className="size-3.5 shrink-0 rounded-full border border-(--line)"
                              style={{ backgroundColor: value }}
                            />
                          )}
                          <span>{shown}</span>
                        </span>
                      </td>
                      <td className={cn('h-7', words.get(role) === 'kept' && 'text-(--mut)')}>{fromText(role)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
        {proposal.notUsed.length > 0 && (
          <section className="grid gap-1.5">
            <h3 className="m-0 text-(length:--t-sm) font-semibold text-(--mut)">{text.notUsed}</h3>
            <ul className="m-0 grid list-none gap-1 p-0 text-(length:--t-sm) text-(--mut)">
              {proposal.notUsed.map(item =>
                item.kind === 'font' ? (
                  <li key={item.role + item.value}>{text.notUsedFont(item.role, item.value)}</li>
                ) : (
                  <li key={item.text}>{text.notUsedOther(item.text, item.reason, item.from)}</li>
                ),
              )}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}

function ReviewStep(props: {
  readonly requestId: string
  readonly proposal: DesignSystemProposal
  readonly source: DesignSystemProposal
  readonly choice: PlacementChoice
  readonly onChoose: (choice: PlacementChoice) => void
  readonly onAnswer: () => void
  readonly onContinue: () => void
}) {
  const { proposal } = props
  const blocked = proposal.conflicts.length > 0
  const logo = proposal.brandAssets.find(asset => asset.kind === 'logo')
  const remove = useRemoveProposalAsset(props.requestId)
  const removeFrame = useRemoveProposalFrame(props.requestId)
  const removeSlideLayout = useRemoveProposalSlideLayout(props.requestId)
  const removeError = remove.error ?? removeFrame.error ?? removeSlideLayout.error
  return (
    <>
      <section className="grid gap-4">
        <div className="flex items-center gap-2">
          <h2 className="m-0 text-xl font-semibold">{text.reviewTitle}</h2>
          <InfoTip text={text.reviewIntro(proposal.from.name)} />
        </div>
        {proposal.conflicts.map(conflict => (
          <div key={conflict.subject} className={cn(panel, 'flex items-center gap-3 px-4 py-3')}>
            <TriangleAlert size={18} strokeWidth={1.75} aria-hidden className="shrink-0 text-(--err)" />
            <p role="alert" className="m-0 flex-1 text-(length:--t-sm)">
              {text.conflict(conflict.subject, conflict.values)}
            </p>
            <Button type="button" onClick={props.onAnswer}>
              {text.answer}
            </Button>
          </div>
        ))}
        {removeError && (
          <p role="alert" className="m-0 text-(length:--t-sm) text-(--err)">
            {errorText[designSystemsError(removeError)]}
          </p>
        )}
        {proposal.preferredLayouts.length > 0 && (
          <p className="m-0 text-(length:--t-sm)">
            {text.preferredLayouts(proposal.preferredLayouts.map(id => deckText.editor.layouts[id] ?? id))}
          </p>
        )}
        {proposal.uncoveredContent.length > 0 && (
          <p className="m-0 text-(length:--t-sm) text-(--mut)">{text.uncoveredContent(proposal.uncoveredContent)}</p>
        )}
        <ProposalBody
          proposal={proposal}
          onRemove={assetId => remove.mutate(assetId)}
          onRemoveFrame={() => removeFrame.mutate()}
          onRemoveSlideLayout={() => removeSlideLayout.mutate()}
          removing={remove.isPending || removeFrame.isPending || removeSlideLayout.isPending}
          logoFields={
            logo && (
              <LogoPlacementFields
                source={props.source}
                placement={logo.placement}
                choice={props.choice}
                onChoose={props.onChoose}
              />
            )
          }
        />
      </section>
      <SetupFooter
        lead={
          <Button type="button" variant="ghost" onClick={props.onAnswer}>
            <ChevronLeft size={14} strokeWidth={1.75} aria-hidden />
            {text.rulesLabel}
          </Button>
        }
        note={text.decksUnchanged}
        notice={blocked ? text.saveBlocked : undefined}
        alignEnd
      >
        <Button
          type="button"
          variant="primary"
          disabled={blocked || (!!logo && !logo.placement)}
          onClick={props.onContinue}
        >
          {text.continueToSave}
        </Button>
      </SetupFooter>
    </>
  )
}

function SaveStep(props: {
  readonly requestId: string
  readonly proposal: DesignSystemProposal
  readonly logoPlacement: LogoPlacement | null
  readonly designSystems: readonly DesignSystemView[]
  readonly listVersion: number
  readonly onBack: () => void
  readonly onDone: () => void
}) {
  const { proposal } = props
  const id = useId()
  const [name, setName] = useState('')
  const save = useSaveDesignSystem()
  const target = proposal.target
  const takenBy = nameTakenBy(save.error)
  const failure = save.error
    ? takenBy === undefined
      ? errorText[designSystemsError(save.error)]
      : text.nameTaken(designSystemName(takenBy, props.designSystems))
    : undefined
  return (
    <>
      <section className="grid gap-4">
        <div className="flex items-center gap-2">
          <h2 className="m-0 text-xl font-semibold">{text.saveTitle}</h2>
          <InfoTip text={text.summary(proposal.rules.length)} />
        </div>
        {failure && (
          <p role="alert" className="m-0 text-(length:--t-sm) text-(--err)">
            {failure}
          </p>
        )}
        <ProposalBody proposal={proposal} />
      </section>
      <SetupFooter
        lead={
          target ? (
            <p className="m-0 text-(length:--t-sm)">{text.keepsName(target.name, target.version + 1)}</p>
          ) : (
            <div className="grid w-full max-w-100 gap-1">
              <label htmlFor={`${id}-name`} className="text-xs font-medium">
                {text.name}
              </label>
              <input
                id={`${id}-name`}
                type="text"
                className={cn(field, 'py-1.5')}
                value={name}
                onChange={event => setName(event.target.value)}
              />
            </div>
          )
        }
        note={target ? text.decksUnchanged : text.nameHint}
      >
        <Button type="button" onClick={props.onBack}>
          <ChevronLeft size={14} strokeWidth={1.75} aria-hidden />
          {text.reviewBack}
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={(!target && !name.trim()) || save.isPending}
          onClick={() =>
            save.mutate(
              {
                requestId: props.requestId,
                name: target ? null : name,
                expectedVersion: props.listVersion,
                ...(proposal.brandAssets.some(asset => asset.kind === 'logo')
                  ? { logoPlacement: props.logoPlacement }
                  : {}),
              },
              { onSuccess: props.onDone },
            )
          }
        >
          {text.save}
        </Button>
      </SetupFooter>
    </>
  )
}
