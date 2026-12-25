import type { DeckStartView, DesignSystemProposal, DesignSystemView, ModelSelection } from '@deckagent/host-contracts'
import { ArrowLeft, ArrowRight, LoaderCircle } from 'lucide-react'
import { type ReactNode, useId, useState } from 'react'
import { DesignSample, Swatches } from '../../components/design-sample.tsx'
import { Button } from '../../components/ui/button.tsx'
import { cn } from '../../components/ui/cn.ts'
import { useChats } from '../../hooks/use-chats.ts'
import {
  designSystemsError,
  proposalError,
  readerSelection,
  useBrandFiles,
  useDesignSystemProposal,
  useStartDesignSystemProposal,
  useStopDesignSystemProposal,
} from '../../hooks/use-design-systems.ts'
import { useSettings } from '../../hooks/use-settings.ts'
import { designSystemSetupText as text, designSystemsText, errorText } from '../../text.ts'
import { BrandFilesArea } from './brand-files.tsx'
import { DeckChoices } from './components/deck-choices.tsx'
import { type PlacementChoice, chosenPlacement, withPlacement } from './components/logo-placement-fields.tsx'
import { ReviewStep } from './components/review-step.tsx'
import { SaveStep } from './components/save-step.tsx'
import { field, panel } from './components/setup-classes.ts'
import { ToolbarSlot, SetupToolbar } from './components/setup-toolbar.tsx'
import { DesignWorkspace, PreviewSession } from './components/design-workspace.tsx'
import { InfoTip } from './info-tip.tsx'

export interface SetupStart {
  readonly from: DesignSystemView
  readonly change: boolean
  readonly chooseStart: boolean
}

type Step = 'start' | 'rules'

type Stage = 'review' | 'save'

/** How the last reading ended without a proposal. */
type Ended = { readonly kind: 'stopped' } | { readonly kind: 'failed'; readonly code: string | null }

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
  const [previousStart, setPreviousStart] = useState<{ from: DesignSystemView; deck: DeckStartView | undefined }>()
  const [choice, setChoice] = useState<PlacementChoice>({})
  const [purpose, setPurpose] = useState('')
  const [audience, setAudience] = useState('')
  const [direction, setDirection] = useState('')
  const intent = {
    ...(purpose.trim() ? { purpose: purpose.trim() } : {}),
    ...(audience.trim() ? { audience: audience.trim() } : {}),
    ...(direction.trim() ? { direction: direction.trim() } : {}),
  }
  const hasIntent = Object.keys(intent).length > 0
  const [contextOpen, setContextOpen] = useState(false)
  const [inspectVisuals, setInspectVisuals] = useState(false)
  const [words, setWords] = useState('')
  const [chosen, setChosen] = useState<ModelSelection | undefined>()
  const [requestId, setRequestId] = useState<string | undefined>()
  const [previous, setPrevious] = useState<{ id: string; design: DesignSystemProposal; instructions: string }>()
  const [draftName, setDraftName] = useState('')
  const [lastRevision, setLastRevision] = useState('')
  const [ended, setEnded] = useState<Ended | undefined>()
  const [stage, setStage] = useState<Stage>('review')
  const [toolbarSlot, setToolbarSlot] = useState<HTMLElement | null>(null)
  const settings = useSettings()
  const chats = useChats()
  const reading = useStartDesignSystemProposal()
  const proposal = useDesignSystemProposal(requestId)
  const stop = useStopDesignSystemProposal()
  const files = useBrandFiles(setupId)

  const visualInput = files.rows.some(
    row => row.state === 'ready' && (row.use === 'reference' || /\.(pptx|pdf)$/i.test(row.name)),
  )
  const status = requestId === undefined ? undefined : proposal.data?.status
  if (status === 'stopped' || status === 'failed') {
    setRequestId(previous?.id)
    setPrevious(undefined)
    setEnded(status === 'stopped' ? { kind: 'stopped' } : { kind: 'failed', code: proposal.data?.errorCode ?? null })
  }

  if (status === 'proposed' && previous) {
    setLastRevision(previous.instructions)
    setPrevious(undefined)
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
  const changeStart = () => {
    setPreviousStart({ from, deck })
    setStep('start')
  }
  const cancelStart = () => {
    if (!previousStart) {
      cancel()
      return
    }
    setFrom(previousStart.from)
    setDeck(previousStart.deck)
    setPreviousStart(undefined)
    setStep('rules')
  }
  const backToRules = () => {
    setRequestId(undefined)
    setEnded(undefined)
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
    <Button type="button" onClick={cancelStart}>
      <ArrowLeft size={15} aria-hidden />
      {text.cancel}
    </Button>
  )

  let body: ReactNode
  if (requestId !== undefined && reviewed && stage === 'save')
    body = (
      <SaveStep
        name={draftName}
        onName={setDraftName}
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
        request={words.trim()}
        revision={lastRevision}
        requestId={requestId}
        proposal={reviewed}
        source={proposed ?? reviewed}
        choice={choice}
        onChoose={next => setChoice(current => ({ ...current, ...next }))}
        onAnswer={backToRules}
        pending={reading.isPending}
        refineError={reading.error}
        revisionNotice={
          ended?.kind === 'failed' ? text.revisionFailed : ended?.kind === 'stopped' ? text.stopped : undefined
        }
        onRefine={instructions => {
          if (!selection) return
          setEnded(undefined)
          reading.mutate(
            {
              setupId,
              selection,
              words: instructions,
              previousRequestId: requestId,
              from: deck ? deck.designSystem : { id: from.id, version: from.version },
              change: start.change,
              ...(deck ? { deck: deck.sessionId } : {}),
            },
            {
              onSuccess: view => {
                setPrevious({ id: requestId, design: reviewed, instructions })
                setRequestId(view.requestId)
              },
            },
          )
        }}
        onContinue={() => setStage('save')}
      />
    )
  else if (requestId !== undefined)
    body = (
      <>
        <DesignWorkspace
          design={previous?.design ?? deck ?? from}
          label={previous ? text.draftPreview : text.basePreview}
        >
          <div className="grid gap-3">
            <p role="status" className="m-0 flex items-center gap-2 text-sm font-medium">
              <LoaderCircle size={17} aria-hidden className="text-primary motion-safe:animate-spin" />
              {text.running(proposal.data?.selection.model ?? selection?.model ?? '')}
            </p>
            <p className="m-0 text-sm text-muted-foreground">{previous ? text.revisionPending : text.previewPending}</p>
            {(previous?.instructions || words.trim()) && (
              <p className="m-0 rounded-lg bg-muted p-3 text-sm wrap-anywhere whitespace-pre-wrap">
                {previous?.instructions ?? words.trim()}
              </p>
            )}
          </div>
        </DesignWorkspace>
        <SetupToolbar
          title={text.readingTitle}
          lead={
            <Button type="button" onClick={cancel}>
              <ArrowLeft size={15} aria-hidden />
              {designSystemsText.title}
            </Button>
          }
        >
          <Button
            type="button"
            disabled={stop.isPending}
            onClick={() =>
              stop.mutate(requestId, {
                onSuccess: view => {
                  if (view.status !== 'stopped') return
                  setRequestId(previous?.id)
                  setPrevious(undefined)
                  setEnded({ kind: 'stopped' })
                },
              })
            }
          >
            {text.stop}
          </Button>
        </SetupToolbar>
      </>
    )
  else if (step === 'start')
    body = (
      <>
        <DesignWorkspace design={deck ?? from} label={text.basePreview}>
          <p className="m-0 text-(length:--t-sm) text-(--mut)">{text.startIntro}</p>
          <div className={cn(panel, 'grid gap-3 p-4')}>
            <h3 className="m-0 px-1 text-base font-semibold">{text.startOptionTitle}</h3>
            <div role="radiogroup" aria-label={text.startOptionTitle} className="grid gap-0.5">
              {props.designSystems.map(item => (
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
                  <span className="ml-auto text-xs text-(--mut)">
                    {item.origin === 'built-in' ? designSystemsText.builtIn : designSystemsText.yours}
                  </span>
                </label>
              ))}
            </div>
          </div>
          <DeckChoices name={`start-${setupId}`} chosen={deck?.sessionId} onChoose={setDeck} />
        </DesignWorkspace>
        <SetupToolbar title={text.startTitle} lead={cancelButton}>
          <Button type="button" variant="primary" onClick={() => setStep('rules')}>
            {text.continue}
          </Button>
        </SetupToolbar>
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
        <DesignWorkspace design={deck ?? from} label={text.basePreview}>
          <div className="grid min-w-0 gap-2">
            <label htmlFor={`${ids}-words`} className="text-base font-semibold">
              {text.rulesLabel}
            </label>
            <p className="m-0 text-sm leading-relaxed text-muted-foreground">
              {deck ? text.keepStyle : text.rulesIntro}
            </p>
            <textarea
              id={`${ids}-words`}
              rows={3}
              placeholder={text.rulesHint}
              className={cn(
                field,
                'min-h-32 resize-y rounded-lg px-4 py-3 text-base leading-relaxed shadow-lift placeholder:text-muted-foreground',
              )}
              value={words}
              onChange={event => setWords(event.target.value)}
            />
          </div>
          <div className="flex min-w-0 items-center gap-2.5">
            <Swatches theme={(deck ?? from).theme} />
            <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground" title={startName}>
              {text.startsFrom(startName)}
            </span>
            {!start.change && (
              <Button type="button" variant="link" size="compact" onClick={changeStart}>
                {text.change}
              </Button>
            )}
          </div>
          <BrandFilesArea files={files} />
          {visualInput && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={inspectVisuals}
                onChange={event => setInspectVisuals(event.target.checked)}
              />
              {text.visualConsent}
            </label>
          )}
          <details open={contextOpen} onToggle={event => setContextOpen(event.currentTarget.open)} className="text-sm">
            <summary className="cursor-pointer text-(length:--t-sm) font-medium">{text.contextLabel}</summary>
            <div className="mt-3 grid gap-3">
              <div className="grid gap-3">
                <label className="grid gap-1.5 text-(length:--t-sm) font-semibold">
                  {text.purpose}
                  <input
                    className={field}
                    maxLength={200}
                    placeholder={text.purposeHint}
                    value={purpose}
                    onChange={e => setPurpose(e.target.value)}
                  />
                </label>
                <label className="grid gap-1.5 text-(length:--t-sm) font-semibold">
                  {text.audience}
                  <input
                    className={field}
                    maxLength={200}
                    placeholder={text.audienceHint}
                    value={audience}
                    onChange={e => setAudience(e.target.value)}
                  />
                </label>
              </div>
              <label className="grid gap-1.5 text-(length:--t-sm) font-semibold">
                {text.direction}
                <input
                  className={field}
                  maxLength={200}
                  placeholder={text.directionHint}
                  value={direction}
                  onChange={e => setDirection(e.target.value)}
                />
              </label>
            </div>
          </details>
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
          <div className="border-t border-(--line) pt-4">
            {options.length > 0 ? (
              <div className="flex min-w-0 items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  <label htmlFor={`${ids}-model`} className="text-(length:--t-sm) font-semibold">
                    {text.readWith}
                  </label>
                  <InfoTip text={text.readWithNote} />
                </div>
                <select
                  id={`${ids}-model`}
                  className={cn(field, 'min-w-0 w-auto max-w-full py-1.5')}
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
          </div>
        </DesignWorkspace>
        <SetupToolbar
          title={start.change ? text.editTitle(from.name) : text.rulesTitle}
          lead={
            <Button type="button" onClick={() => (start.chooseStart ? setStep('start') : cancel())}>
              <ArrowLeft size={15} strokeWidth={1.75} aria-hidden />
              {text.back}
            </Button>
          }
        >
          <Button
            type="button"
            variant="primary"
            disabled={
              (!deck &&
                !words.trim() &&
                !hasIntent &&
                !files.readable &&
                !files.rows.some(
                  row =>
                    row.state === 'ready' &&
                    ((row.use !== null && row.use !== 'reference') ||
                      (inspectVisuals && (row.use === 'reference' || /\.pdf$/i.test(row.name)))),
                )) ||
              files.uploading ||
              !selection ||
              options.length === 0 ||
              reading.isPending
            }
            onClick={() => {
              if (!selection) return
              setEnded(undefined)
              setLastRevision('')
              setChoice({})
              reading.mutate(
                {
                  setupId,
                  selection,
                  words,
                  ...(hasIntent ? { intent } : {}),
                  ...(visualInput && inspectVisuals ? { inspectVisuals: true } : {}),
                  from: deck ? deck.designSystem : { id: from.id, version: from.version },
                  change: start.change,
                  ...(deck ? { deck: deck.sessionId } : {}),
                },
                { onSuccess: view => setRequestId(view.requestId) },
              )
            }}
          >
            {text.read}
            <ArrowRight size={15} aria-hidden />
          </Button>
        </SetupToolbar>
      </>
    )
  }

  return (
    <PreviewSession>
      <ToolbarSlot value={toolbarSlot}>
        <div ref={setToolbarSlot} className="shrink-0" />
        <div key={reviewed ? stage : requestId ? 'reading' : step} className="min-h-0 flex-1 overflow-auto">
          <div className="@container/studio mx-auto grid w-full max-w-292 gap-6 px-4 pt-5 pb-12 sm:px-7 sm:pt-7">
            {body}
          </div>
        </div>
      </ToolbarSlot>
    </PreviewSession>
  )
}
