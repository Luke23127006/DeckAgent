import type { DeckStartView, DesignSystemView, ModelSelection } from '@deckagent/host-contracts'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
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
import { FooterSlot, SetupFooter } from './components/setup-footer.tsx'
import { InfoTip } from './info-tip.tsx'
import { PageBar } from './page-bar.tsx'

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
  const [choice, setChoice] = useState<PlacementChoice>({})
  const [words, setWords] = useState('')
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
