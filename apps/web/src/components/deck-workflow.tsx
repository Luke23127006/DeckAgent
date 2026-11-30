import { answerTopics } from '@deckagent/host-contracts'
import type { AnswerTopic, InterviewView, OutlineProposal } from '@deckagent/host-contracts'
import { Check, ChevronLeft, ChevronRight, MessageSquare, Presentation } from 'lucide-react'
import { useId, useState } from 'react'
import type { DeckScreens } from '../hooks/use-deck-screens.ts'
import { deckText } from '../text.ts'
import { BriefRows } from './brief-details.tsx'
import { ChipMenu, chipClass, ghostClass } from './chip.tsx'
import type { ChipOption } from './chip.tsx'
import { cn } from './ui/cn.ts'

const text = deckText.workflow

const modeOptions: readonly ChipOption[] = [
  { value: 'chat', label: text.chatMode, description: text.chatModeHint, icon: MessageSquare },
  { value: 'deck', label: text.deckMode, description: text.deckModeHint, icon: Presentation },
]

/**
 * The mode of the conversation, in the bar of the composer: a normal chat, or the preparation of a deck. The choice
 * does not send a request.
 */
export function ModeChip(props: { readonly deck: DeckScreens; readonly busy: boolean }) {
  const { deck } = props
  const value = deck.active ? 'deck' : 'chat'
  return (
    <ChipMenu
      name="mode"
      label={text.mode}
      value={value}
      options={modeOptions}
      tinted={deck.active}
      disabled={props.busy || !deck.interview}
      width={320}
      onChoose={choice => deck.setMode(choice === 'deck')}
    />
  )
}

type Question = InterviewView['state']['questions'][number]

/** The interview topic that each item to resolve belongs to, when a question of the card asks it. */
const blockerTopics: Readonly<Record<string, string>> = {
  TOPIC_REQUIRED: 'topic',
  SOURCE_CHOICE_REQUIRED: 'sources',
}

/** One choice of a question. `checked` comes from the deck screens, so the card and the plus menu always agree. */
interface Choice {
  readonly key: string
  readonly label: string
  readonly checked: boolean
  readonly disabled?: boolean
  readonly toggle: () => void
}

function isAnswerTopic(topic: string): topic is AnswerTopic {
  return (answerTopics as readonly string[]).includes(topic)
}

/**
 * The choices of a question. Sources, images and format use the choices of a deck request; the other topics give
 * an answer that the next request sends as a selection, not as typed text.
 */
function choicesOf(question: Question, deck: DeckScreens, researchAvailable: boolean): readonly Choice[] {
  if (question.topic === 'sources') {
    const boxes = [
      ['material', text.materialChip],
      ['knowledge', text.knowledgeChip],
      ['research', text.researchChip],
    ] as const
    return boxes.map(([name, label]) => {
      const box = deck.controls[name]
      const checked = box?.checked ?? false
      return {
        key: name,
        label,
        checked,
        disabled: !box || (name === 'research' && !researchAvailable && !checked),
        toggle: () => box?.click(),
      }
    })
  }
  if (question.topic === 'images' || question.topic === 'format') {
    const name = question.topic
    const options = name === 'images' ? text.imageOptions : text.formatOptions
    return options
      .filter(([value]) => value)
      .map(([value, label]) => ({
        key: value,
        label,
        checked: deck.choices[name] === value,
        toggle: () => deck.choose(name, deck.choices[name] === value ? '' : value),
      }))
  }
  const topic = question.topic
  if (!isAnswerTopic(topic)) return []
  return question.suggestions.map(suggestion => ({
    key: suggestion,
    label: suggestion,
    checked: deck.answers.get(topic) === suggestion,
    toggle: () => deck.answer(topic, deck.answers.get(topic) === suggestion ? undefined : suggestion),
  }))
}

/** The answer of a question that shows on its pill, or `undefined` while it has none. */
function answerOf(question: Question, deck: DeckScreens, researchAvailable: boolean): string | undefined {
  const chosen = choicesOf(question, deck, researchAvailable).filter(choice => choice.checked)
  return chosen.length ? chosen.map(choice => choice.label).join(', ') : undefined
}

/**
 * The interview of the Brief as a card next to the composer: one question at a time, its choices as chips that the
 * user selects, the answered questions as pills, the way to skip the questions, the items to resolve and the current
 * Brief. A selection does not write text into the composer: the next request sends it. The card shows only while the
 * deck mode is on.
 */
export function DeckWorkflow(props: {
  readonly deck: DeckScreens
  readonly proposal: OutlineProposal | undefined
  readonly busy: boolean
  readonly onPage: boolean
  readonly researchAvailable: boolean
  readonly onWrite: () => void
  readonly onSkip: () => void
}) {
  const { deck, researchAvailable } = props
  const [position, setPosition] = useState(0)
  const ids = useId()
  const interview = deck.interview
  const locked = deck.locked
  const active = deck.active
  const disabled = props.busy || locked || !interview
  const showChoices = active && !locked
  const questions = (showChoices && !props.proposal && interview?.state.questions) || []
  const showQuestions = questions.length > 0
  const at = Math.min(position, Math.max(questions.length - 1, 0))
  const brief = interview?.brief.current
  const summary = locked ? text.lockedSummary : brief ? text.currentSummary(brief.version) : text.summary
  const blockers = showChoices ? (interview?.state.blockers ?? []) : []
  // An item to resolve that a question of the card asks shows under that question, not again in the list.
  const asked = new Set<string>(questions.map(question => question.topic))
  const noteOf = (topic: string) => blockers.find(blocker => blockerTopics[blocker.code] === topic)?.message
  const looseBlockers = blockers.filter(blocker => !asked.has(blockerTopics[blocker.code] ?? ''))

  // A new question gives the focus to its first choice, after it shows.
  const show = (next: number) => {
    setPosition(next)
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-question="${questions[next]?.topic}"] [data-choice-of]`)?.focus(),
    )
  }

  return (
    <section
      className="deck-workflow"
      data-page={props.onPage ? 'true' : undefined}
      aria-label={text.label}
      hidden={!active}
    >
      <div aria-label={text.questions} hidden={!showQuestions} className="grid gap-3">
        {questions.map((question, index) => {
          const promptId = `${ids}-${question.topic}`
          const choices = choicesOf(question, deck, researchAvailable)
          const multiple = question.topic === 'sources'
          return (
            <div key={question.topic} data-question={question.topic} hidden={index !== at} className="grid gap-3">
              <div className="flex items-start justify-between gap-3">
                <p id={promptId} className="m-0! text-[15px]/6 font-medium text-(--ink)">
                  {question.prompt}
                  {question.required && (
                    <span className="ml-2 inline-block rounded-md bg-(--fill) px-1.5 align-[2px] text-xs/5 font-normal text-(--mut)">
                      {text.required}
                    </span>
                  )}
                </p>
                <span aria-live="polite" className="shrink-0 pt-0.5 text-xs/5 text-(--mut) tabular-nums">
                  {text.progress(index + 1, questions.length)}
                </span>
              </div>
              {choices.length > 0 ? (
                <div
                  role={multiple ? 'group' : 'radiogroup'}
                  aria-labelledby={promptId}
                  className="flex flex-wrap gap-2"
                >
                  {choices.map(choice => (
                    <button
                      key={choice.key}
                      type="button"
                      role={multiple ? 'checkbox' : 'radio'}
                      aria-checked={choice.checked}
                      data-choice-of={question.topic}
                      data-value={choice.key}
                      disabled={disabled || choice.disabled}
                      className={cn(
                        chipClass,
                        'hover:bg-(--hover)! disabled:cursor-not-allowed disabled:text-(--mut)!',
                        choice.checked && 'border-transparent! bg-(--accent-soft)! text-(--accent-text)!',
                      )}
                      onClick={() => {
                        const choosing = !choice.checked
                        choice.toggle()
                        // A single choice moves on to the next question, as a form step does.
                        if (choosing && !multiple && index < questions.length - 1) show(index + 1)
                      }}
                    >
                      {choice.checked && <Check size={16} strokeWidth={1.5} aria-hidden className="shrink-0" />}
                      {choice.label}
                    </button>
                  ))}
                  {!multiple && isAnswerTopic(question.topic) && (
                    <button
                      type="button"
                      data-choice-of={question.topic}
                      className={cn(chipClass, 'text-(--mut)! hover:bg-(--hover)!')}
                      onClick={props.onWrite}
                    >
                      {text.other}
                    </button>
                  )}
                </div>
              ) : (
                <p className="m-0! text-sm text-(--mut)">{text.typeTopic}</p>
              )}
              {noteOf(question.topic) && (
                <p data-question-note className="m-0! text-xs/4 text-(--mut)">
                  {noteOf(question.topic)}
                </p>
              )}
            </div>
          )
        })}
        <div className="flex flex-wrap items-center gap-1.5">
          {questions.map((question, index) => {
            const answer = index === at ? undefined : answerOf(question, deck, researchAvailable)
            if (!answer) return null
            return (
              <button
                key={question.topic}
                type="button"
                data-answered={question.topic}
                className={cn(ghostClass, 'min-h-[28px]! bg-(--fill)! px-2! text-xs/4! text-(--ink)!')}
                onClick={() => show(index)}
              >
                {text.answered(text.topics[question.topic] ?? question.topic, answer)}
              </button>
            )
          })}
        </div>
        {deck.hasAnswers() && <p className="m-0! text-xs/4 text-(--mut)">{text.sendAnswers}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={cn(ghostClass, 'narrow:order-last narrow:w-full')}
            disabled={disabled}
            onClick={props.onSkip}
          >
            {text.skip}
          </button>
          <button type="button" className={cn(ghostClass, 'ml-auto')} disabled={at === 0} onClick={() => show(at - 1)}>
            <ChevronLeft size={16} strokeWidth={1.5} aria-hidden />
            {text.back}
          </button>
          <button
            type="button"
            className={cn(chipClass, 'hover:bg-(--hover)! disabled:cursor-not-allowed disabled:text-(--mut)!')}
            disabled={at >= questions.length - 1}
            onClick={() => show(at + 1)}
          >
            {text.next}
            <ChevronRight size={16} strokeWidth={1.5} aria-hidden />
          </button>
        </div>
      </div>
      <div aria-label={text.blockers} hidden={!looseBlockers.length} className="grid gap-1">
        {looseBlockers.map(blocker => (
          <p key={`${blocker.code}:${blocker.message}`} className="m-0! text-xs/4 text-(--mut)">
            {blocker.message}
          </p>
        ))}
      </div>
      <details hidden={!active || !brief}>
        <summary>{summary}</summary>
        {brief && <BriefRows brief={brief} />}
      </details>
    </section>
  )
}
