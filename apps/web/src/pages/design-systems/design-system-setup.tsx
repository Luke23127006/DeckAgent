import type { DeckStartView, DesignSystemProposal, DesignSystemView, ModelSelection } from '@deckagent/host-contracts'
import { ArrowLeft, ArrowRight, ChevronDown, Layers, LoaderCircle, SlidersHorizontal, Wand2, X } from 'lucide-react'
import { memo, type ReactNode, useCallback, useId, useMemo, useRef, useState } from 'react'
import { DesignSample, Swatches } from '../../components/design-sample.tsx'
import { Button } from '../../components/ui/button.tsx'
import { cn } from '../../components/ui/cn.ts'
import { Dialog } from '../../components/ui/dialog.tsx'
import { useChats } from '../../hooks/use-chats.ts'
import {
  designSystemsError,
  hostAnswer,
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
import { STYLE_PRESETS } from './components/design-colors.ts'
import type { RevisionInput } from './components/design-review.tsx'
import { DesignStage, PreviewSession } from './components/design-workspace.tsx'
import { type PlacementChoice, chosenPlacement, withPlacement } from './components/logo-placement-fields.tsx'
import { ReviewStep } from './components/review-step.tsx'
import { SaveStep } from './components/save-step.tsx'
import { field, panel } from './components/setup-classes.ts'
import { SetupToolbar, ToolbarSlot } from './components/setup-toolbar.tsx'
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

/** The start and the words of one reading. The user can change the form after it, and its draft keeps them. */
interface ReadingInput {
  readonly from: DesignSystemView
  readonly deck: DeckStartView | undefined
  readonly words: string
}

const NO_REVISION: RevisionInput = { words: '', answers: new Map() }

/** The start of a reading in the form of the request: a design system, or the design of a deck. */
function startOf({ from, deck }: ReadingInput) {
  return deck ? { from: deck.designSystem, deck: deck.sessionId } : { from: { id: from.id, version: from.version } }
}

/** The words without an example and without the line break that joined it. All other text stays. */
function withoutExample(words: string, example: string) {
  const at = words.indexOf(example)
  const before = words.slice(0, at)
  const after = words.slice(at + example.length)
  return before.endsWith('\n') ? before.slice(0, -1) + after : before + after.replace(/^\n/, '')
}

/** Lightweight SVG tiles (zero @container queries) so Setup stays responsive while typing. */
const StylePresetTiles = memo(function StylePresetTiles(props: {
  readonly activeKey: string
  readonly onPick: (words: string) => void
}) {
  const active = new Set(props.activeKey ? props.activeKey.split(',') : [])
  return (
    <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
      {STYLE_PRESETS.map(example => {
        const pressed = active.has(example.id)
        const { theme } = example
        return (
          <Button
            key={example.id}
            type="button"
            variant="thumbnail"
            aria-pressed={pressed}
            title={example.words}
            className={cn(
              'grid w-full min-w-0 grid-cols-1 justify-items-stretch gap-1.5 text-center text-xs text-muted-foreground',
              pressed && 'font-semibold text-accent-foreground',
            )}
            onClick={() => props.onPick(example.words)}
          >
            <span
              className={cn(
                'block overflow-hidden rounded-lg border border-border shadow-lift',
                pressed
                  ? 'outline-2 outline-offset-2 outline-primary'
                  : 'hover:outline-2 hover:outline-offset-1 hover:outline-border',
              )}
              style={{ backgroundColor: theme['color.background'] }}
            >
              <svg aria-hidden className="block aspect-video w-full" viewBox="0 0 160 90">
                <path fill={theme['color.accent']} d="M97 79V43a26 26 0 0 1 51 0v36Z" />
                <path fill={theme['color.accent2']} d="M97 79V51a28 28 0 0 1 28 28Z" />
                <circle fill={theme['color.accent3']} cx="135" cy="31" r="8.5" />
                <rect x="12" y="16" width="12" height="2.5" rx="1" fill={theme['color.accent']} />
                <rect x="12" y="34" width="54" height="7" rx="2" fill={theme['color.text']} />
                <rect x="12" y="45" width="40" height="7" rx="2" fill={theme['color.text']} />
                <rect x="12" y="61" width="38" height="3.5" rx="1.5" fill={theme['color.muted']} />
              </svg>
            </span>
            <span className="truncate">{example.label}</span>
          </Button>
        )
      })}
    </div>
  )
})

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
  const [startDialogOpen, setStartDialogOpen] = useState(false)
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
  const requestField = useRef<HTMLTextAreaElement>(null)
  const [chosen, setChosen] = useState<ModelSelection | undefined>()
  const [requestId, setRequestId] = useState<string | undefined>()
  const [input, setInput] = useState<ReadingInput>({ from, deck, words })
  // The draft that the user left to change the request. It stays until another reading gives a new draft.
  const [waiting, setWaiting] = useState<{ readonly id: string; readonly input: ReadingInput }>()
  const [previous, setPrevious] = useState<{ id: string; design: DesignSystemProposal; summary: string }>()
  const [revisionInput, setRevisionInput] = useState<RevisionInput>(NO_REVISION)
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
  const lostReading = requestId !== undefined && status !== 'proposed' ? hostAnswer(proposal.error) : undefined
  if (status === 'stopped' || status === 'failed') {
    setRequestId(previous?.id)
    setPrevious(undefined)
    setEnded(status === 'stopped' ? { kind: 'stopped' } : { kind: 'failed', code: proposal.data?.errorCode ?? null })
  } else if (lostReading) {
    // The Host does not have the reading, as after a restart, so it has no draft of the setup.
    setRequestId(undefined)
    setPrevious(undefined)
    setWaiting(undefined)
    setEnded({ kind: 'failed', code: lostReading })
  }

  if (status === 'proposed' && previous) {
    setLastRevision(previous.summary)
    setRevisionInput(NO_REVISION)
    setPrevious(undefined)
    // The revision had the chosen place, so the place in the new draft is that place or a later one from the words.
    if (proposal.data?.proposal?.brandAssets.some(asset => asset.placement)) setChoice({})
  } else if (status === 'proposed' && waiting) {
    // A new reading replaces the draft that waited, with its revisions and its logo place.
    setWaiting(undefined)
    setLastRevision('')
    setRevisionInput(NO_REVISION)
    setChoice({})
  }

  const providers = settings.data?.providers
  const options = useMemo(
    () =>
      (providers ?? []).flatMap(provider =>
        provider.models.map(model => ({
          key: JSON.stringify([provider.id, model]),
          selection: { provider: provider.id, model },
          label: text.modelOption(provider.displayName, model),
        })),
      ),
    [providers],
  )
  const selection = chosen ?? readerSelection(settings.data, chats.data, props.background)
  const selectedKey = selection ? JSON.stringify([selection.provider, selection.model]) : ''
  const proposed = proposal.data?.status === 'proposed' ? (proposal.data.proposal ?? undefined) : undefined
  const placement = useMemo(() => (proposed ? chosenPlacement(proposed, choice) : null), [proposed, choice])
  const reviewed = useMemo(() => (proposed ? withPlacement(proposed, placement) : undefined), [proposed, placement])
  const startName = deck ? (deck.title ?? text.untitledDeck) : from.name

  const pickStylePreset = useCallback((exampleWords: string) => {
    setWords(current => {
      if (current.includes(exampleWords)) return withoutExample(current, exampleWords)
      return current.trim() ? current.trimEnd() + '\n' + exampleWords : exampleWords
    })
    requestField.current?.focus()
  }, [])
  const activePresetKey = STYLE_PRESETS.filter(example => words.includes(example.words))
    .map(example => example.id)
    .join(',')

  const openStartPicker = () => {
    setPreviousStart({ from, deck })
    setStartDialogOpen(true)
  }
  const cancelStartPicker = () => {
    if (previousStart) {
      setFrom(previousStart.from)
      setDeck(previousStart.deck)
      setPreviousStart(undefined)
    }
    setStartDialogOpen(false)
  }
  const confirmStartPicker = () => {
    setPreviousStart(undefined)
    setStartDialogOpen(false)
  }
  const cancelStartStep = () => {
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
    if (requestId !== undefined) setWaiting({ id: requestId, input })
    setRequestId(undefined)
    setEnded(undefined)
    setStage('review')
  }
  const backToPreview = () => {
    if (!waiting) return
    reading.reset()
    setInput(waiting.input)
    setRequestId(waiting.id)
    setWaiting(undefined)
    setEnded(undefined)
  }
  const done = () => {
    files.discard()
    props.onDone()
  }
  const cancel = () => {
    if (requestId !== undefined && status === 'reading') stop.mutate(requestId, { onSettled: done })
    else done()
  }

  const renderStartPickerLists = () => (
    <div className="grid gap-4">
      <div className={cn(panel, 'grid gap-3 p-4')}>
        <h3 className="m-0 px-1 text-base font-semibold">{text.startOptionTitle}</h3>
        <div role="radiogroup" aria-label={text.startOptionTitle} className="grid gap-0.5">
          {props.designSystems.map(item => (
            <label
              key={item.id}
              className="flex cursor-pointer flex-row items-center gap-3 rounded-xl px-2.5 py-2 has-checked:bg-accent"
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
                className="size-4 shrink-0 rounded-full border-[1.5px] border-(--line-strong) bg-card peer-checked:border-[5px] peer-checked:border-primary peer-focus-visible:outline-2 peer-focus-visible:outline-(--ring)"
              />
              <DesignSample theme={item.theme} size="row" />
              <span className="min-w-0 truncate text-sm font-medium">{item.name}</span>
              {item.id === 'deckagent-neutral' && (
                <span className="rounded-full bg-accent px-2 text-xs/5 font-medium text-accent-foreground">
                  {designSystemsText.defaultBadge}
                </span>
              )}
              <span className="ml-auto text-xs text-muted-foreground">
                {item.origin === 'built-in' ? designSystemsText.builtIn : designSystemsText.yours}
              </span>
            </label>
          ))}
        </div>
      </div>
      <DeckChoices name={`start-${setupId}`} chosen={deck?.sessionId} onChoose={setDeck} />
    </div>
  )

  const canGenerate =
    (Boolean(deck) ||
      Boolean(words.trim()) ||
      hasIntent ||
      files.readable ||
      files.rows.some(
        row =>
          row.state === 'ready' &&
          ((row.use !== null && row.use !== 'reference') ||
            (inspectVisuals && (row.use === 'reference' || /\.pdf$/i.test(row.name)))),
      )) &&
    !files.uploading &&
    Boolean(selection) &&
    options.length > 0 &&
    !reading.isPending

  const isReviewStage = requestId !== undefined && reviewed && stage === 'review'
  const isSaveStage = requestId !== undefined && reviewed && stage === 'save'
  /** Why the last reading or its start gave no draft. */
  const failure = reading.error
    ? errorText[designSystemsError(reading.error)]
    : ended?.kind === 'failed'
      ? errorText[proposalError(ended.code)]
      : undefined

  let body: ReactNode
  if (isSaveStage) {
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
  } else if (isReviewStage) {
    body = (
      <ReviewStep
        startingStyle={input.deck ?? input.from}
        request={input.words.trim()}
        revision={lastRevision}
        requestId={requestId}
        proposal={reviewed}
        source={proposed ?? reviewed}
        choice={choice}
        onChoose={next => setChoice(current => ({ ...current, ...next }))}
        onAnswer={backToRules}
        pending={reading.isPending}
        refineError={reading.error}
        revisionAlert={ended?.kind === 'failed' && failure ? text.draftKept(failure) : undefined}
        revisionNotice={ended?.kind === 'stopped' ? text.draftKept(text.stopped) : undefined}
        onDismissEnd={() => setEnded(undefined)}
        input={revisionInput}
        onInput={setRevisionInput}
        onRefine={(instructions, summary) => {
          if (!selection) return
          setEnded(undefined)
          reading.mutate(
            {
              setupId,
              selection,
              words: instructions,
              previousRequestId: requestId,
              ...(placement ? { logoPlacement: placement } : {}),
              ...startOf(input),
              change: start.change,
            },
            {
              onSuccess: view => {
                setPrevious({ id: requestId, design: reviewed, summary })
                setRequestId(view.requestId)
              },
            },
          )
        }}
        onContinue={() => {
          setEnded(undefined)
          setStage('save')
        }}
      />
    )
  } else if (requestId !== undefined) {
    const modelLabel = proposal.data?.selection.model ?? selection?.model ?? ''
    body = (
      <>
        {previous ? (
          <div className="mx-auto grid w-full max-w-292 items-start gap-6 px-5 py-7 @2xl/studio:grid-cols-[minmax(300px,364px)_minmax(0,1fr)] sm:px-7">
            <div className="grid gap-3 rounded-2xl border border-border bg-card p-5 shadow-lift">
              <h1 className="m-0 text-xl font-semibold">{text.readingTitle}</h1>
              <p role="status" className="m-0 flex items-center gap-2 text-sm font-medium">
                <LoaderCircle size={17} aria-hidden className="text-primary motion-safe:animate-spin" />
                {text.running(modelLabel)}
              </p>
              <p className="m-0 text-sm text-muted-foreground">{text.revisionPending}</p>
              {previous.summary && (
                <p className="m-0 rounded-xl bg-muted p-3 text-sm wrap-anywhere whitespace-pre-wrap">
                  {previous.summary}
                </p>
              )}
            </div>
            <DesignStage design={previous.design} label={text.draftPreview} />
          </div>
        ) : (
          <div role="status" className="mx-auto grid max-w-[580px] justify-items-center gap-3.5 px-6 py-16 text-center">
            <LoaderCircle size={26} aria-hidden className="text-primary motion-safe:animate-spin" />
            <h1 className="m-0 text-2xl font-semibold tracking-tight">{text.readingTitle}</h1>
            <p className="m-0 text-sm font-medium text-muted-foreground">{text.running(modelLabel)}</p>
            <p className="m-0 text-sm text-muted-foreground">{text.previewPending}</p>
            {words.trim() && (
              <p className="m-0 w-full rounded-xl border border-border bg-card p-3.5 text-sm wrap-anywhere whitespace-pre-wrap">
                {words.trim()}
              </p>
            )}
          </div>
        )}
        <SetupToolbar
          title={text.readingTitle}
          step={previous ? 1 : 0}
          lead={
            <Button type="button" variant="ghost" onClick={cancel}>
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
  } else if (step === 'start') {
    body = (
      <>
        <div className="mx-auto grid w-full max-w-292 items-start gap-6 px-5 py-7 @2xl/studio:grid-cols-[minmax(320px,2fr)_minmax(0,3fr)] sm:px-7">
          <div className="grid min-w-0 gap-4">
            <div className="grid gap-1">
              <h1 className="m-0 text-2xl font-semibold tracking-tight">{text.startTitle}</h1>
              <p className="m-0 text-sm text-muted-foreground">{text.startIntro}</p>
            </div>
            {renderStartPickerLists()}
          </div>
          <div className="min-w-0 @2xl/studio:sticky @2xl/studio:top-5">
            <DesignStage design={deck ?? from} label={text.basePreview} note={text.baseNote} />
          </div>
        </div>
        <SetupToolbar
          title={text.startTitle}
          step={0}
          lead={
            <Button type="button" variant="ghost" onClick={cancelStartStep}>
              <ArrowLeft size={15} aria-hidden />
              {text.cancel}
            </Button>
          }
        >
          <Button type="button" variant="primary" onClick={() => setStep('rules')}>
            {text.continue}
          </Button>
        </SetupToolbar>
      </>
    )
  } else {
    body = (
      <>
        <div className="mx-auto grid w-full max-w-[810px] grid-cols-1 gap-6 px-5 pt-7 pb-14 sm:px-7 sm:pt-10">
          {waiting && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-muted/60 px-4 py-3 text-sm">
              <p className="m-0 min-w-56 flex-1 leading-relaxed">{text.draftWaits}</p>
              <Button type="button" onClick={backToPreview}>
                {text.backToPreview}
              </Button>
            </div>
          )}

          <div className="grid gap-2 text-center">
            <h1 className="m-0 text-2xl font-semibold tracking-tight wrap-anywhere sm:text-3xl">
              {start.change ? text.editTitle(from.name) : text.rulesTitle}
            </h1>
            <p id={`${ids}-description`} className="m-0 text-base text-muted-foreground">
              {deck ? text.keepStyle : text.rulesIntro}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2 rounded-2xl border border-border bg-card p-4 shadow-lift focus-within:border-accent-foreground focus-within:ring-2 focus-within:ring-(--ring)">
            <label htmlFor={`${ids}-words`} className="sr-only">
              {text.rulesLabel}
            </label>
            <textarea
              ref={requestField}
              id={`${ids}-words`}
              aria-describedby={`${ids}-description`}
              rows={3}
              placeholder={text.rulesHint}
              className="min-h-22 w-full resize-y border-0 bg-transparent p-1 text-base leading-relaxed text-foreground shadow-none outline-none focus-visible:border-0 focus-visible:shadow-none focus-visible:outline-none"
              value={words}
              onChange={event => setWords(event.target.value)}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex min-w-0 items-center gap-2">
                {!start.change ? (
                  <Button
                    type="button"
                    size="chip"
                    title={text.changeStartingStyle}
                    aria-label={text.change}
                    onClick={openStartPicker}
                  >
                    <Layers size={14} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
                    <span className="max-w-52 truncate">{startName}</span>
                    <ChevronDown size={14} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
                  </Button>
                ) : (
                  <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Layers size={14} strokeWidth={1.75} aria-hidden />
                    <span className="max-w-52 truncate">{startName}</span>
                  </span>
                )}
                <Swatches theme={(deck ?? from).theme} />
              </div>
              <span className="truncate text-xs text-muted-foreground" title={startName}>
                {text.startsFrom(startName)}
              </span>
            </div>
          </div>

          <section className="grid gap-3">
            <h3 className="m-0 text-base font-semibold">{text.examples}</h3>
            <StylePresetTiles activeKey={activePresetKey} onPick={pickStylePreset} />
          </section>

          <BrandFilesArea files={files} />

          {!inspectVisuals && files.rows.some(row => row.use === 'reference') && (
            <p className="m-0 text-sm font-medium">{text.imageHint}</p>
          )}

          {visualInput && (
            <label className="flex cursor-pointer flex-row items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0"
                checked={inspectVisuals}
                onChange={event => setInspectVisuals(event.target.checked)}
              />
              <span>{text.visualConsent}</span>
            </label>
          )}

          <section className="divide-y divide-border rounded-2xl border border-border bg-card shadow-lift">
            <details
              open={contextOpen}
              onToggle={event => setContextOpen(event.currentTarget.open)}
              className="px-4 py-3.5 text-sm"
            >
              <summary className="flex cursor-pointer items-center gap-2.5 font-medium">
                <SlidersHorizontal size={16} strokeWidth={1.75} aria-hidden className="text-muted-foreground" />
                <span className="flex-1">{text.contextLabel}</span>
              </summary>
              <div className="mt-3.5 grid gap-3">
                <label className="grid gap-1.5 text-sm font-medium">
                  {text.purpose}
                  <input
                    className={field}
                    maxLength={200}
                    placeholder={text.purposeHint}
                    value={purpose}
                    onChange={event => setPurpose(event.target.value)}
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  {text.audience}
                  <input
                    className={field}
                    maxLength={200}
                    placeholder={text.audienceHint}
                    value={audience}
                    onChange={event => setAudience(event.target.value)}
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  {text.direction}
                  <input
                    className={field}
                    maxLength={200}
                    placeholder={text.directionHint}
                    value={direction}
                    onChange={event => setDirection(event.target.value)}
                  />
                </label>
              </div>
            </details>

            {(options.length > 0 || settings.data) && (
              <div className="px-4 py-3.5">
                {options.length > 0 ? (
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Wand2 size={16} strokeWidth={1.75} aria-hidden className="text-muted-foreground" />
                      <label htmlFor={`${ids}-model`} className="text-sm font-medium">
                        {text.readWith}
                      </label>
                      <InfoTip text={text.readWithNote} />
                    </div>
                    <select
                      id={`${ids}-model`}
                      className={cn(field, 'w-auto max-w-full py-1.5')}
                      value={selectedKey}
                      onChange={event =>
                        setChosen(options.find(option => option.key === event.target.value)?.selection)
                      }
                    >
                      {options.map(option => (
                        <option key={option.key} value={option.key}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <p className="m-0 text-sm text-muted-foreground">{text.noModel}</p>
                )}
              </div>
            )}
          </section>
        </div>

        {startDialogOpen && (
          <Dialog
            open
            onClose={cancelStartPicker}
            aria-labelledby={`${ids}-start-title`}
            className="w-[min(560px,calc(100vw-32px))]"
          >
            <div className="grid gap-4 p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="grid gap-0.5">
                  <h2 id={`${ids}-start-title`} className="m-0 text-base font-semibold">
                    {text.startTitle}
                  </h2>
                  <p className="m-0 text-xs text-muted-foreground">{text.startIntro}</p>
                </div>
                <Button
                  type="button"
                  variant="close"
                  size="icon"
                  aria-label={designSystemsText.close}
                  onClick={cancelStartPicker}
                >
                  <X size={16} strokeWidth={1.75} aria-hidden />
                </Button>
              </div>
              {renderStartPickerLists()}
              <div className="flex justify-end gap-2">
                <Button type="button" onClick={cancelStartPicker}>
                  {text.cancel}
                </Button>
                <Button type="button" variant="primary" onClick={confirmStartPicker}>
                  {text.continue}
                </Button>
              </div>
            </div>
          </Dialog>
        )}

        <SetupToolbar
          title={start.change ? text.editTitle(from.name) : text.rulesTitle}
          step={0}
          lead={
            <Button type="button" variant="ghost" onClick={() => (start.chooseStart ? setStep('start') : cancel())}>
              <ArrowLeft size={15} strokeWidth={1.75} aria-hidden />
              {text.back}
            </Button>
          }
          alert={failure}
          notice={ended?.kind === 'stopped' ? text.stopped : undefined}
        >
          <Button
            type="button"
            variant="primary"
            disabled={!canGenerate}
            onClick={() => {
              if (!selection) return
              const next: ReadingInput = { from, deck, words }
              setEnded(undefined)
              reading.mutate(
                {
                  setupId,
                  selection,
                  words,
                  ...(hasIntent ? { intent } : {}),
                  ...(visualInput && inspectVisuals ? { inspectVisuals: true } : {}),
                  ...startOf(next),
                  change: start.change,
                },
                {
                  onSuccess: view => {
                    setInput(next)
                    setRequestId(view.requestId)
                  },
                },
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
        <div
          key={reviewed ? stage : requestId ? 'reading' : step}
          className={cn(
            '@container/studio min-h-0 flex-1',
            isReviewStage ? 'flex flex-col overflow-hidden' : 'overflow-auto',
          )}
        >
          {body}
        </div>
      </ToolbarSlot>
    </PreviewSession>
  )
}
