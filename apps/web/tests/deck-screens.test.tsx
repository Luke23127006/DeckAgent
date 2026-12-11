// Checks the React deck screens of the chat screen: the Brief workflow, the Outline proposal with its actions, and the
// published deck with its stage and filmstrip. Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary.
// Run: corepack pnpm@11.28.5 test:web
// Expected values follow UC-004 (Brief and Outline), the deck routes of the Host and the preview security rule of
// docs/build/refactor/web-react/web-rules.md (empty sandbox, slide CSP in srcdoc), docs/UCs/deck.md (FR-021.h, FR-021.i, FR-021.l) and
// docs/UCs/design-systems.md (FR-144.b).
// Phase 2 mutations: remove the confirmed overview and Brief assumptions. The affected assertions fail.
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type {
  BriefRecord,
  BriefView,
  DeckChange,
  DeckSnapshot,
  DesignSystemView,
  InterviewState,
  InterviewView,
  OutlineProposal,
} from '@deckagent/host-contracts'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { useEffect, useReducer } from 'react'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { configureApiClient } from '../src/api/client.ts'
import { ComposerMenu } from '../src/components/composer-menu.tsx'
import { DeckWorkflow, ModeChip } from '../src/components/deck-workflow.tsx'
import { OutlineCard, OutlineDock } from '../src/components/outline-card.tsx'
import type { OutlineActions } from '../src/components/outline-card.tsx'
import { PublishedDeck } from '../src/components/published-deck.tsx'
import { slideCsp } from '../src/components/slide-frame.tsx'
import { DeckModel } from '../src/hooks/use-deck-model.ts'
import type { DeckApi } from '../src/hooks/use-deck-model.ts'
import { DeckScreens } from '../src/hooks/use-deck-screens.ts'
import { DesignSystemsContext } from '../src/hooks/use-design-systems.ts'

const origin = 'http://localhost:4321'
const chatId = 'chat-1'

const server = setupServer()

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  configureApiClient({ origin, token: 'test-token' })
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  vi.restoreAllMocks()
})

afterAll(() => server.close())

function briefRecord(fields: Partial<BriefRecord['draft']> = {}): BriefRecord {
  return {
    sessionId: chatId,
    briefId: 'brief-1',
    version: 1,
    createdAt: '2026-11-01T00:00:00.000Z',
    draft: {
      topic: 'Solar energy',
      requirements: [],
      answers: [],
      assumptions: ['The audience consists of students'],
      sources: { material: false, modelKnowledge: true, publicResearch: false, refs: [] },
      images: { mode: 'none', attachmentIds: [], unmetRequirements: [] },
      ...fields,
    },
    design: null,
  }
}

function interview(brief: Partial<BriefView> = {}, state: Partial<InterviewState> = {}): InterviewView {
  return {
    brief: { sessionId: chatId, version: 0, current: null, locked: false, sourceStates: [], ...brief },
    state: {
      questions: [
        { topic: 'audience', prompt: 'Who is the audience?', suggestions: ['Students', 'Teachers'], required: true },
      ],
      blockers: [],
      readyForOutline: false,
      skipAllowed: true,
      notice: 'Answer required',
      ...state,
    },
  }
}

const idleDeck: DeckApi = {
  snapshot: async id => ({ sessionId: id, deckId: id, outlineId: null, version: 0, slides: [] }),
  content: async () => {
    throw new Error('NO_CONTENT')
  },
  // A connection always starts with a notice of the current version, also for an empty deck.
  async *watch(id, signal): AsyncGenerator<DeckChange> {
    yield { sessionId: id, deckId: id, version: 0 }
    await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
  },
}

const theme = {
  'color.background': '#FBFAF5',
  'color.surface': '#F1F5F9',
  'color.text': '#1E1B18',
  'color.muted': '#6B625A',
  'color.accent': '#2F6F4F',
  'color.accent2': '#0D9488',
  'color.accent3': '#D97706',
  'color.onAccent': '#FFFFFF',
  'color.border': '#E8DDD3',
  'font.heading': 'Georgia, serif',
  'font.body': 'system-ui, sans-serif',
  'type.display': 48,
  'type.heading': 36,
  'type.body': 24,
  'type.caption': 16,
  'space.unit': 8,
  'type.lineHeight': 1.35,
} as const

const garden = {
  id: 'custom-garden',
  version: 2,
  name: 'Acme Brand',
  origin: 'custom',
  theme,
  rules: ['Use generous white space.'],
  brandAssets: [],
  frame: [],
  savedAt: '2026-11-12T09:00:00.000Z',
} as const

const twin = { ...garden, id: 'custom-twin', name: 'Twin' } as const

/** Renders the workflow again on each change of the deck screens, as the conversation does. */
function mountWorkflow(
  view: InterviewView,
  props: {
    researchAvailable?: boolean
    proposal?: OutlineProposal
    filesDisabled?: boolean
    designSystems?: readonly DesignSystemView[]
    onManageDesignSystems?: () => void
  } = {},
) {
  let rerender = () => {}
  const deck = new DeckScreens(
    () => rerender(),
    idleDeck,
    async () => view,
  )
  const onWrite = vi.fn()
  const onSettings = vi.fn()
  const onAddFiles = vi.fn()
  const research = { checked: false }
  function Harness() {
    const [, force] = useReducer((n: number) => n + 1, 0)
    useEffect(() => {
      rerender = force
    }, [])
    return (
      <DesignSystemsContext value={props.designSystems}>
        <ComposerMenu
          deck={deck}
          proposal={props.proposal}
          busy={false}
          files={{ disabled: props.filesDisabled ?? false, onAdd: onAddFiles }}
          research={{
            configured: props.researchAvailable ?? false,
            checked: research.checked,
            disabled: !(props.researchAvailable ?? false),
            sourcesDisabled: false,
            onChange: checked => {
              research.checked = checked
              force()
            },
            onSettings,
            onSources: () => {},
          }}
        >
          <ModeChip deck={deck} busy={false} />
        </ComposerMenu>
        <DeckWorkflow
          deck={deck}
          proposal={props.proposal}
          busy={false}
          onPage={false}
          researchAvailable={props.researchAvailable ?? false}
          onWrite={onWrite}
          onSkip={() => {}}
          {...(props.onManageDesignSystems ? { onManageDesignSystems: props.onManageDesignSystems } : {})}
        />
      </DesignSystemsContext>
    )
  }
  const { container } = render(<Harness />)
  return {
    deck,
    onWrite,
    onSettings,
    onAddFiles,
    root: container.querySelector('.deck-workflow') as HTMLElement,
    options: container.querySelector('[data-deck-options]') as HTMLElement,
  }
}

/** Opens the menu of a chip and chooses one of its items, as a user does. */
async function pickFrom(chip: string | RegExp, item: string | RegExp) {
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: chip }))
  await user.click(await screen.findByRole('menuitemradio', { name: item }))
}

const plus = () => screen.getByRole('button', { name: 'Add files and options' })
const menuOpen = () => !(document.querySelector('[data-composer-menu]') as HTMLElement).hidden

async function openMenu() {
  if (!menuOpen()) await userEvent.setup().click(plus())
}

/** Opens a list of the plus menu and picks one of its values, as a user does. */
async function chooseIn(list: RegExp, value: RegExp) {
  const user = userEvent.setup()
  await openMenu()
  await user.click(screen.getByRole('menuitem', { name: list }))
  await user.click(screen.getByRole('menuitemradio', { name: value }))
}

async function deckMode(deck: DeckScreens) {
  await act(() => deck.openWorkflow(chatId))
  await pickFrom('Conversation mode: Chat', /^Deck/)
}

it('switches to the deck mode from the chip of the mode and sends the choices of the plus menu', async () => {
  const { deck, options } = mountWorkflow(interview())
  await act(() => deck.openWorkflow(chatId))
  expect(screen.getByRole('button', { name: 'Conversation mode: Chat' })).toBeEnabled()
  expect(screen.getByLabelText('Open questions')).not.toBeVisible()
  expect(options).not.toBeVisible()
  await pickFrom('Conversation mode: Chat', /^Deck/)
  expect(deck.preparingDeck).toBe(true)
  await openMenu()
  expect(options).toBeVisible()
  expect(
    within(options)
      .getAllByRole('menuitemcheckbox')
      .map(
        box =>
          box.getAttribute('aria-labelledby') &&
          document.getElementById(box.getAttribute('aria-labelledby') ?? '')?.textContent,
      ),
  ).toEqual(['Chat documents', 'Model knowledge', 'Public sources'])
  expect(
    screen.getByRole('menuitemcheckbox', { name: 'Public sources' }),
    'unconfigured research is off',
  ).toBeDisabled()
  // A suggestion is selected for the system: it writes no text, and the next collect request sends it.
  fireEvent.click(within(screen.getByLabelText('Open questions')).getByRole('radio', { name: 'Teachers' }))
  expect(screen.getByRole('radio', { name: 'Teachers' })).toHaveAttribute('aria-checked', 'true')
  await openMenu()
  await userEvent.setup().click(screen.getByRole('menuitemcheckbox', { name: 'Model knowledge' }))
  expect(screen.getByRole('menuitemcheckbox', { name: 'Model knowledge' })).toBeChecked()
  expect(menuOpen(), 'a choice that is on or off leaves the menu open').toBe(true)
  await chooseIn(/^Image options/, /Wikimedia Commons/)
  expect(screen.getByRole('menuitem', { name: 'Image options: Web images - Commons' })).toBeVisible()
  expect(deck.command(false, undefined)).toEqual({
    action: 'collect',
    expectedBriefVersion: 0,
    expectedOutline: null,
    sourceChoice: { material: false, modelKnowledge: true, publicResearch: false },
    imageChoice: 'public-research',
    imageProviderChoice: 'commons',
    answers: [{ topic: 'audience', value: 'Teachers' }],
  })
  expect(deck.command(true, undefined), 'a skip sends no answer').not.toHaveProperty('answers')
  expect(deck.inputHint(undefined)).toBe('collect')
  // Chat mode again: the deck choices go away and a request carries no deck fields.
  await userEvent.setup().keyboard('{Escape}')
  await pickFrom('Conversation mode: Deck', /^Chat/)
  expect(options).not.toBeVisible()
  expect(deck.command(false, undefined)).toBeUndefined()
})

it('takes the source choices of a saved Brief and asks about the current Outline with the chosen action', async () => {
  const brief = briefRecord()
  const view = interview({ version: 1, current: brief }, { questions: [] })
  const proposal = boundProposal()
  const { deck, root } = mountWorkflow(view, { proposal })
  await act(() => deck.openWorkflow(chatId))
  expect(screen.getByRole('button', { name: 'Conversation mode: Deck' })).toBeInTheDocument()
  await openMenu()
  expect(screen.getByRole('menuitemcheckbox', { name: 'Model knowledge' })).toBeChecked()
  expect(root.querySelector('details summary')).toHaveTextContent('Current Brief - v1 and assumptions')
  expect(screen.getByText('Assumptions', { selector: 'dt' })).toBeInTheDocument()
  expect(root.querySelector('details')).toHaveTextContent('The audience consists of students')
  expect(screen.getByRole('menuitem', { name: 'Outline request type: Revise' })).toBeVisible()
  const skip = [...root.querySelectorAll('button')].find(
    button => button.textContent === 'Skip the remaining questions',
  )
  expect(skip).not.toBeVisible()
  await chooseIn(/^Outline request type/, /Only ask about the Outline/)
  expect(deck.command(false, proposal)).toMatchObject({
    action: 'question',
    expectedBriefVersion: 1,
    expectedOutline: { outlineId: 'out-2', version: 2 },
  })
  expect(deck.inputHint(proposal)).toBe('question')
  act(() => deck.requestRevision())
  expect(screen.getByRole('menuitem', { name: 'Outline request type: Revise' })).toBeInTheDocument()
  expect(deck.inputHint(proposal)).toBe('revise')
})

it('shows no Outline request type before there is an Outline', async () => {
  const { deck } = mountWorkflow(interview())
  await deckMode(deck)
  await openMenu()
  expect(screen.queryByRole('menuitem', { name: /Outline request type/ })).toBeNull()
})

it('keeps the menu of a chip closed until it is pressed, and closes it with Escape and returns the focus', async () => {
  const user = userEvent.setup()
  const { deck } = mountWorkflow(interview())
  await act(() => deck.openWorkflow(chatId))
  const chip = screen.getByRole('button', { name: 'Conversation mode: Chat' })
  const menu = document.querySelector('[role=menu][aria-label="Conversation mode"]') as HTMLElement
  expect(menu).not.toBeVisible()
  expect(chip).toHaveAttribute('aria-expanded', 'false')
  await user.click(chip)
  expect(chip).toHaveAttribute('aria-expanded', 'true')
  expect(menu).toBeVisible()
  expect(screen.getByRole('menuitemradio', { name: /^Chat/ })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByRole('menuitemradio', { name: /^Deck/ })).toHaveAttribute('aria-checked', 'false')
  await user.keyboard('{Escape}')
  expect(menu).not.toBeVisible()
  expect(chip).toHaveFocus()
  expect(deck.preparingDeck).toBe(false)
})

it('says in the menu why public sources are off, and the user can set them up from there', async () => {
  const { deck, onSettings } = mountWorkflow(interview())
  await deckMode(deck)
  await openMenu()
  const research = screen.getByRole('menuitemcheckbox', { name: 'Public sources' })
  expect(research).toBeDisabled()
  expect(research).toHaveAccessibleDescription('Not set up')
  expect(
    screen.queryByRole('menuitem', { name: 'Found sources' }),
    'no found sources without public sources',
  ).toBeNull()
  await userEvent.setup().click(screen.getByRole('menuitem', { name: 'Set up public sources' }))
  expect(onSettings).toHaveBeenCalledTimes(1)
  expect(menuOpen(), 'a command closes the menu').toBe(false)
})

it('tells what public sources send, in the menu, when they are set up', async () => {
  const { deck } = mountWorkflow(interview(), { researchAvailable: true })
  await deckMode(deck)
  await openMenu()
  const research = screen.getByRole('menuitemcheckbox', { name: 'Public sources' })
  expect(research).toBeEnabled()
  expect(research).toHaveAccessibleDescription(
    'DeckAgent sends the query to Tavily. It can contain data from your documents. Free plan only.',
  )
  // The key is in the settings; the menu offers only the found sources of the chat once public sources are set up.
  expect(screen.queryByRole('menuitem', { name: 'Set up public sources' })).toBeNull()
  expect(screen.getByRole('menuitem', { name: 'Found sources' })).toBeInTheDocument()
})

it('shows a pill for each choice that is on or not at its default; a pill turns its choice off or opens its list', async () => {
  const user = userEvent.setup()
  const { deck } = mountWorkflow(interview())
  await deckMode(deck)
  expect(document.querySelectorAll('[data-pill]')).toHaveLength(0)
  await openMenu()
  await user.click(screen.getByRole('menuitemcheckbox', { name: 'Chat documents' }))
  await chooseIn(/^Image options/, /^No images/)
  await user.keyboard('{Escape}')
  const documents = screen.getByRole('button', { name: 'Chat documents is on. Press to turn it off' })
  expect(screen.getByRole('button', { name: 'Image options: No images. Press to change it' })).toBeVisible()
  await user.click(documents)
  expect(screen.queryByRole('button', { name: /Chat documents is on/ })).toBeNull()
  expect(deck.command(false, undefined)?.sourceChoice.material).toBe(false)
  await user.click(screen.getByRole('button', { name: 'Image options: No images. Press to change it' }))
  expect(menuOpen()).toBe(true)
  expect(screen.getByRole('menuitemradio', { name: /^No images/ })).toHaveFocus()
  await user.click(screen.getByRole('menuitemradio', { name: /Keep the current image request/ }))
  expect(screen.queryByRole('button', { name: /Image options: .*Press to change it/ })).toBeNull()
})

it('turns a choice of the menu on and off with Enter and Space, as a menu item', async () => {
  const user = userEvent.setup()
  const { deck } = mountWorkflow(interview())
  await deckMode(deck)
  await openMenu()
  const knowledge = screen.getByRole('menuitemcheckbox', { name: 'Model knowledge' })
  knowledge.focus()
  await user.keyboard('{Enter}')
  expect(knowledge).toBeChecked()
  await user.keyboard(' ')
  expect(knowledge).not.toBeChecked()
  expect(menuOpen()).toBe(true)
})

it('moves the focus only between the items that show, and back to the list row after a pick', async () => {
  const user = userEvent.setup()
  const { deck } = mountWorkflow(interview())
  await deckMode(deck)
  await openMenu()
  expect(screen.getByRole('menuitem', { name: 'Add files' })).toHaveFocus()
  await user.keyboard('{ArrowUp}')
  expect(screen.getByRole('menuitem', { name: /^Image options/ }), 'the last item that shows').toHaveFocus()
  for (let step = 0; step < 12; step++) {
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement?.closest('[hidden]'), 'the focus never goes into a hidden part').toBeNull()
  }
  await user.click(screen.getByRole('menuitem', { name: /^Image options/ }))
  await waitFor(() =>
    expect(screen.getByRole('menuitemradio', { name: /Keep the current image request/ })).toHaveFocus(),
  )
  await user.click(screen.getByRole('menuitemradio', { name: /^No images/ }))
  await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Image options: No images' })).toHaveFocus())
})

it('opens the plus menu while there is no draft, and only adding files is off then', async () => {
  const { deck, onAddFiles } = mountWorkflow(interview(), { filesDisabled: true })
  await deckMode(deck)
  expect(plus()).toBeEnabled()
  await openMenu()
  const files = screen.getByRole('menuitem', { name: 'Add files' })
  expect(files).toHaveAttribute('aria-disabled', 'true')
  await userEvent.setup().click(files)
  expect(onAddFiles).not.toHaveBeenCalled()
  expect(screen.getByRole('menuitemcheckbox', { name: 'Chat documents' })).toBeEnabled()
})

it('puts the focus on the item in use when a menu opens with the keyboard', async () => {
  const user = userEvent.setup()
  const { deck } = mountWorkflow(interview())
  await deckMode(deck)
  screen.getByRole('button', { name: 'Conversation mode: Deck' }).focus()
  await user.keyboard('{ArrowDown}')
  expect(screen.getByRole('menuitemradio', { name: /^Deck/ })).toHaveFocus()
})

const twoQuestions = () =>
  interview(
    {},
    {
      questions: [
        { topic: 'audience', prompt: 'Who is the audience?', suggestions: ['Students', 'Teachers'], required: false },
        {
          topic: 'duration',
          prompt: 'How long is the presentation?',
          suggestions: ['5 minutes', '10 minutes'],
          required: false,
        },
        {
          topic: 'sources',
          prompt: 'Which sources should we use?',
          suggestions: ['Documents that you sent', 'General knowledge of the model'],
          required: true,
        },
      ],
    },
  )

it('shows one question at a time; a single choice moves on, and an answered question becomes a pill', async () => {
  const user = userEvent.setup()
  const { deck } = mountWorkflow(twoQuestions())
  await deckMode(deck)
  expect(screen.getByText('Who is the audience?')).toBeVisible()
  expect(screen.getByText('How long is the presentation?')).not.toBeVisible()
  expect(screen.getByText('1 of 3')).toBeVisible()
  expect(screen.getByText('Next: Duration, Sources')).toBeVisible()
  await user.click(screen.getByRole('radio', { name: 'Students' }))
  expect(screen.getByText('How long is the presentation?')).toBeVisible()
  await waitFor(() => expect(screen.getByRole('radio', { name: '5 minutes' })).toHaveFocus())
  const pill = screen.getByRole('button', { name: 'Audience: Students' })
  expect(screen.getByText('Next: Sources'), 'only the questions after the one that shows').toBeVisible()
  expect(screen.getByText('Press Send to give the selected answers to DeckAgent.')).toBeVisible()
  await user.click(pill)
  expect(screen.getByText('Who is the audience?')).toBeVisible()
  // A second press takes the answer back.
  await user.click(screen.getByRole('radio', { name: 'Students' }))
  expect(deck.hasAnswers()).toBe(false)
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByText('How long is the presentation?')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Back' }))
  expect(screen.getByText('Who is the audience?')).toBeVisible()
})

it('answers the sources question with the same choices as the plus menu, never as text', async () => {
  const user = userEvent.setup()
  const { deck } = mountWorkflow(twoQuestions())
  await deckMode(deck)
  await user.click(screen.getByRole('button', { name: 'Next' }))
  await user.click(screen.getByRole('button', { name: 'Next' }))
  const knowledge = screen.getByRole('checkbox', { name: 'Model knowledge' })
  expect(screen.getByRole('checkbox', { name: 'Public sources' }), 'unconfigured research is off').toBeDisabled()
  await user.click(knowledge)
  expect(knowledge).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByText('Which sources should we use?'), 'a choice of many does not move on').toBeVisible()
  await openMenu()
  expect(screen.getByRole('menuitemcheckbox', { name: 'Model knowledge' })).toBeChecked()
  const request = deck.command(false, undefined)
  expect(request?.sourceChoice).toEqual({ material: false, modelKnowledge: true, publicResearch: false })
  expect(request).not.toHaveProperty('answers')
})

it('keeps selected answers until a request takes them, and forgets them in another chat', async () => {
  const user = userEvent.setup()
  const { deck, onWrite } = mountWorkflow(twoQuestions())
  await deckMode(deck)
  expect(deck.hasAnswers()).toBe(false)
  await user.click(screen.getByRole('radio', { name: 'Teachers' }))
  await user.click(screen.getByRole('radio', { name: '10 minutes' }))
  expect(deck.command(false, undefined)?.answers).toEqual([
    { topic: 'audience', value: 'Teachers' },
    { topic: 'duration', value: '10 minutes' },
  ])
  expect(deck.hasAnswers()).toBe(true)
  await user.click(screen.getByRole('button', { name: 'Back' }))
  await user.click(
    within(document.querySelector('[data-question="duration"]') as HTMLElement).getByRole('button', { name: 'Other…' }),
  )
  expect(onWrite).toHaveBeenCalledTimes(1)
  act(() => deck.clearAnswers())
  expect(deck.command(false, undefined)).not.toHaveProperty('answers')
  await user.click(screen.getByRole('radio', { name: '10 minutes' }))
  await act(() => deck.openWorkflow(chatId))
  expect(deck.answers.size, 'a chat starts with no selection').toBe(0)
})

it('shows an item to resolve under the question that asks it, and only the other items in the list', async () => {
  const view = interview(
    {},
    {
      questions: [
        { topic: 'topic', prompt: 'What is the topic?', suggestions: [], required: true },
        { topic: 'audience', prompt: 'Who is the audience?', suggestions: ['Students'], required: false },
      ],
      blockers: [
        { code: 'TOPIC_REQUIRED', message: 'DeckAgent must know the topic before it makes an Outline.' },
        { code: 'FORMAT_UNAVAILABLE', message: 'DeckAgent cannot make the pptx format.' },
      ],
    },
  )
  const { deck, root } = mountWorkflow(view)
  await deckMode(deck)
  const topic = root.querySelector('[data-question="topic"]') as HTMLElement
  expect(within(topic).getByText('Required')).toBeVisible()
  expect(within(topic).getByText('DeckAgent must know the topic before it makes an Outline.')).toBeVisible()
  expect(within(root.querySelector('[data-question="audience"]') as HTMLElement).queryByText('Required')).toBeNull()
  const list = screen.getByLabelText('Items to resolve')
  expect(list).toHaveTextContent('DeckAgent cannot make the pptx format.')
  expect(list).not.toHaveTextContent('must know the topic')
})

it('hides the current Brief until DeckAgent has one', async () => {
  const { deck, root } = mountWorkflow(interview())
  await deckMode(deck)
  // A closed <details> counts as not visible for jest-dom, so the check is on its summary, which a closed one shows.
  expect(root.querySelector('details summary')).not.toBeVisible()
})

it('opens a list beside the menu when the pointer rests on its row, and closes it on another row', async () => {
  const user = userEvent.setup()
  const { deck } = mountWorkflow(interview())
  await deckMode(deck)
  await openMenu()
  const main = document.querySelector('[data-view="main"]') as HTMLElement
  const images = document.querySelector('[data-view="images"]') as HTMLElement
  const row = screen.getByRole('menuitem', { name: /^Image options/ })
  expect(images).not.toBeVisible()
  await user.hover(row)
  expect(images).toBeVisible()
  expect(main, 'the menu stays beside the list').toBeVisible()
  expect(row).toHaveAttribute('aria-expanded', 'true')
  await user.hover(screen.getByRole('menuitem', { name: /^Deck format/ }))
  expect(images).not.toBeVisible()
  expect(document.querySelector('[data-view="format"]')).toBeVisible()
  await user.hover(screen.getByRole('menuitem', { name: 'Add files' }))
  expect(document.querySelector('[data-view="format"]')).not.toBeVisible()
  expect(screen.getByRole('menuitem', { name: /^Deck format/ })).toHaveAttribute('aria-expanded', 'false')
})

it('opens a list with the right arrow, and closes only the list with the left arrow or Escape', async () => {
  const user = userEvent.setup()
  const { deck } = mountWorkflow(interview())
  await deckMode(deck)
  await openMenu()
  const row = screen.getByRole('menuitem', { name: /^Image options/ })
  row.focus()
  await user.keyboard('{ArrowRight}')
  await waitFor(() =>
    expect(screen.getByRole('menuitemradio', { name: /Keep the current image request/ })).toHaveFocus(),
  )
  await user.keyboard('{ArrowUp}')
  expect(
    screen.getByRole('menuitemradio', { name: /Wikimedia Commons/ }),
    'the arrows stay inside the list and wrap around in it',
  ).toHaveFocus()
  await user.keyboard('{ArrowLeft}')
  await waitFor(() => expect(row).toHaveFocus())
  expect(document.querySelector('[data-view="images"]')).not.toBeVisible()
  await user.keyboard('{ArrowRight}')
  await user.keyboard('{Escape}')
  await waitFor(() => expect(row).toHaveFocus())
  expect(menuOpen(), 'Escape in a list keeps the menu open').toBe(true)
})

it('shows a list in the place of the menu when there is no room beside it', async () => {
  const width = window.innerWidth
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 300 })
  try {
    const user = userEvent.setup()
    const { deck } = mountWorkflow(interview())
    await deckMode(deck)
    await openMenu()
    await user.click(screen.getByRole('menuitem', { name: /^Image options/ }))
    expect(document.querySelector('[data-view="main"]')).not.toBeVisible()
    await user.click(screen.getByRole('menuitem', { name: 'Image options' }))
    expect(document.querySelector('[data-view="main"]')).toBeVisible()
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
  }
})

it('keeps a locked Brief read-only and sends a chat request without deck fields', async () => {
  const view = interview({ version: 2, current: { ...briefRecord(), version: 2 }, locked: true }, { questions: [] })
  const { deck, root, options } = mountWorkflow(view)
  await act(() => deck.openWorkflow(chatId))
  expect(root.querySelector('details summary')).toHaveTextContent('The Brief is locked for this deck')
  await openMenu()
  expect(options).not.toBeVisible()
  expect(deck.preparingDeck).toBe(false)
  expect(deck.command(false, undefined)).toBeUndefined()
  expect(deck.inputHint(undefined)).toBe('chat')
})

function boundProposal(fields: Partial<OutlineProposal> = {}): OutlineProposal {
  return {
    outlineId: 'out-2',
    requestId: 'req-2',
    version: 2,
    responseIndex: 1,
    overview: 'Three main sections',
    status: 'current',
    brief: briefRecord(),
    slides: [
      {
        slideId: 's1',
        title: 'Introduction',
        content: 'Opening',
        blocks: [
          { kind: 'bullets', items: ['Opening'] },
          { kind: 'web-image', query: 'solar panel', required: true },
        ],
      },
      { slideId: 's2', title: 'Conclusion', content: 'Summary' },
    ],
    imageReview: [
      {
        needId: 'need-1',
        slideIndex: 0,
        blockIndex: 1,
        required: true,
        status: 'unavailable',
        failure: 'RESEARCH_IMAGE_NO_MATCH',
      },
    ],
    ...fields,
  }
}

function actions(fields: Partial<OutlineActions> = {}): OutlineActions {
  return { busy: false, confirm: vi.fn(), revise: vi.fn(), ...fields }
}

it('blocks the confirmation while a required image is missing and asks for another image of that slide', () => {
  const proposal = boundProposal()
  const handlers = actions()
  const { container } = render(
    <>
      <OutlineCard proposal={proposal} actions={handlers} />
      <OutlineDock proposal={proposal} actions={handlers} />
    </>,
  )
  const card = container.querySelector('.outline-proposal[data-status=current]') as HTMLElement
  expect(card.querySelector('.outline-status')).toHaveTextContent(
    'You cannot confirm yet - required images not ready: 1',
  )
  const planned = card.querySelector('.planned-slide [aria-label="Planned content"]')
  expect(
    planned?.textContent?.split('Opening').length,
    'structured content does not repeat the content paragraph',
  ).toBe(2)
  const dock = container.querySelector('.outline-dock') as HTMLElement
  expect(dock.dataset.outlineId).toBe('out-2')
  expect(dock).toHaveTextContent('Outline v2 - 2 slides - Brief v1')
  expect(within(dock).getByRole('button', { name: 'Confirm the outline and make slides' })).toBeDisabled()
  expect(within(dock).queryByRole('button', { name: 'Cancel the outline' })).toBeNull()
  fireEvent.click(within(card).getByRole('button', { name: 'Find a different image', hidden: true }))
  expect(handlers.revise).toHaveBeenCalledWith(
    expect.stringContaining('Replace the image on slide 1 “Introduction”, image position 2.'),
  )
  fireEvent.click(within(dock).getByRole('button', { name: 'Ask for outline changes' }))
  expect(handlers.revise).toHaveBeenLastCalledWith()
})

it('confirms the current Outline once it is ready and keeps an older proposal read-only', () => {
  const ready = boundProposal({ imageReview: [] })
  const handlers = actions()
  const { container, rerender } = render(<OutlineDock proposal={ready} actions={handlers} />)
  fireEvent.click(screen.getByRole('button', { name: 'Confirm the outline and make slides' }))
  expect(handlers.confirm).toHaveBeenCalledWith(ready)
  rerender(<OutlineDock proposal={ready} actions={actions({ busy: true })} />)
  expect(screen.getByRole('button', { name: 'Confirm the outline and make slides' })).toBeDisabled()
  rerender(<OutlineDock proposal={{ ...ready, status: 'superseded' }} actions={handlers} />)
  expect(container.querySelector('.outline-dock')).not.toBeVisible()
  cleanup()
  render(<OutlineCard proposal={{ ...boundProposal(), status: 'superseded' }} actions={handlers} />)
  expect(screen.getByText('Old proposal - no longer current')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Find a different image', hidden: true })).toBeDisabled()
})

function deckSnapshot(): DeckSnapshot {
  return {
    sessionId: chatId,
    deckId: chatId,
    outlineId: 'out-2',
    version: 3,
    slides: [
      { slideId: 'a', title: 'Introduction', order: 0, revision: 1, status: 'published' },
      { slideId: 'b', title: 'Conclusion', order: 1, revision: 0, status: 'pending' },
    ],
  }
}

it('shows confirmed slide titles and Brief rows while keeping slide content available', () => {
  render(<OutlineCard proposal={boundProposal({ status: 'confirmed', imageReview: [] })} actions={actions()} />)
  const overview = screen.getByRole('list', { name: 'Slide overview' })
  expect(
    within(overview)
      .getAllByRole('listitem')
      .map(item => item.textContent),
  ).toEqual(['Introduction', 'Conclusion'])
  expect(screen.getByText('Outline v2 - 2 slides - Brief v1')).toBeVisible()
  fireEvent.click(screen.getByText('Brief of proposal v1'))
  expect(screen.getByText('Topic', { selector: 'dt' })).toBeVisible()
  expect(screen.getByText('Solar energy', { selector: 'dd' })).toBeVisible()
  expect(screen.getByText('The audience consists of students', { selector: 'dd' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Show details' }))
  expect(screen.getByText('Summary')).toBeVisible()
})

it('renders the saved slide in a sandboxed frame with the slide CSP and shows a pending slide as a placeholder', async () => {
  server.use(
    http.get(`${origin}/api/sessions/${chatId}/deck/slides/a/revisions/1`, () =>
      HttpResponse.json({ sessionId: chatId, slideId: 'a', revision: 1, html: '<h1>thumbnail</h1>' }),
    ),
  )
  const model = new DeckModel({
    snapshot: async () => deckSnapshot(),
    content: async (id, slideId, revision) => ({ sessionId: id, slideId, revision, html: '<h1>intro published</h1>' }),
    async *watch(id, signal): AsyncGenerator<DeckChange> {
      yield { sessionId: id, deckId: id, version: 3 }
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
    },
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { container } = render(
    <QueryClientProvider client={client}>
      <PublishedDeck model={model} open onClose={() => {}} />
    </QueryClientProvider>,
  )
  act(() => model.open(chatId))
  const stageFrame = () => container.querySelector('.deck-stage iframe') as HTMLIFrameElement
  await waitFor(() => expect(stageFrame().getAttribute('srcdoc')).toBe(`${slideCsp}<h1>intro published</h1>`))
  expect(stageFrame().getAttribute('sandbox')).toBe('')
  expect(container.querySelector('.deck-placeholder')).not.toBeVisible()
  expect(container.querySelector('.deck-progress')).toHaveTextContent('1/2 slides saved')
  expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
  const list = container.querySelector('.deck-slide-list') as HTMLElement
  expect(list.querySelector('[aria-current=true]')).toHaveAttribute('aria-label', '1. Introduction - Version 1')
  await waitFor(() => expect(list.querySelector('.thumbnail iframe')?.getAttribute('srcdoc')).toContain('thumbnail'))
  expect(list.querySelector('.thumbnail iframe')).toHaveAttribute('sandbox', '')
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(list.querySelector('[aria-current=true]')).toHaveAttribute('data-status', 'pending')
  expect(stageFrame()).not.toBeVisible()
  expect(container.querySelector('.deck-placeholder')).toHaveTextContent('This slide is not complete.')
  expect(container.querySelector('.slide-caption')).toHaveTextContent('Slide 2/2 - Not complete')
  act(() => model.close())
})

it('opens the published deck once for each chat with a confirmed Outline and hides the sample deck', async () => {
  const opened = vi.fn()
  const deck = new DeckScreens(opened, {
    ...idleDeck,
    snapshot: async () => deckSnapshot(),
    content: async (id, slideId, revision) => ({ sessionId: id, slideId, revision, html: '<h1>saved</h1>' }),
    async *watch(id, signal): AsyncGenerator<DeckChange> {
      yield { sessionId: id, deckId: id, version: 3 }
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
    },
  })
  deck.sampleOpen = true
  deck.openChat(chatId)
  await waitFor(() => expect(deck.publishedOpen).toBe(true))
  expect(deck.sampleOpen).toBe(false)
  deck.setPublishedOpen(false)
  await deck.model.refresh()
  expect(deck.publishedOpen, 'a closed deck stays closed until the chat opens again').toBe(false)
  deck.dispose()
})

it('selects the design system that matches the words of the user, and the selection does not block Skip', async () => {
  const user = userEvent.setup()
  const { deck } = mountWorkflow(
    interview(
      { version: 1, current: briefRecord() },
      {
        questions: [
          {
            topic: 'design-system',
            prompt: 'Which Design System do you want to use?',
            suggestions: ['Acme Brand', 'DeckAgent Neutral'],
            required: false,
            recommended: { value: 'Acme Brand', quote: 'our Acme brand' },
          },
        ],
      },
    ),
  )
  // A Brief version above 0 opens the deck mode, so the test does not press the mode chip.
  await act(() => deck.openWorkflow(chatId))
  expect(screen.getByRole('button', { name: 'Conversation mode: Deck' })).toBeVisible()
  expect(screen.getByRole('radio', { name: /^Acme Brand/ })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByText('Matches “our Acme brand”')).toBeVisible()
  expect(deck.command(false, undefined)?.answers).toEqual([{ topic: 'design-system', value: 'Acme Brand' }])
  expect(deck.hasAnswers()).toBe(true)
  expect(deck.hasChosenAnswers()).toBe(false)
  await user.click(screen.getByRole('radio', { name: 'DeckAgent Neutral' }))
  expect(deck.hasChosenAnswers()).toBe(true)
  expect(deck.command(false, undefined)?.answers).toEqual([{ topic: 'design-system', value: 'DeckAgent Neutral' }])
})

it('shows a sample slide and swatches on each design system choice, and opens the library', async () => {
  const user = userEvent.setup()
  const onManageDesignSystems = vi.fn()
  const { deck } = mountWorkflow(
    interview(
      { version: 1, current: briefRecord() },
      {
        questions: [
          {
            topic: 'design-system',
            prompt: 'Which Design System do you want to use?',
            suggestions: ['Acme Brand', 'Twin', 'Unknown name'],
            required: false,
          },
        ],
      },
    ),
    { designSystems: [garden, twin, { ...twin, id: 'custom-twin-2' }], onManageDesignSystems },
  )
  await act(() => deck.openWorkflow(chatId))
  const acme = screen.getByRole('radio', { name: 'Acme Brand' })
  expect(acme.querySelector('[data-part="design-sample"]')).toHaveStyle({ backgroundColor: '#FBFAF5' })
  expect(acme.querySelectorAll('[data-part="swatch"]')).toHaveLength(5)
  expect(screen.getByRole('radio', { name: 'Twin' }).querySelector('[data-part="design-sample"]')).toBeNull()
  expect(screen.getByRole('radio', { name: 'Unknown name' }).querySelector('[data-part="design-sample"]')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Manage design systems' }))
  expect(onManageDesignSystems).toHaveBeenCalledTimes(1)
})
