# Task 15: Preselect the recommended answer

Read this file to learn the steps of Task 15, which makes the Browser select the recommended answer (FR-021.h, FR-021.i).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `docs/build/refactor/web-react/web-rules.md`
- `apps/web/src/hooks/use-deck-screens.ts` (the class `DeckScreens`: `answers`, `openWorkflow`, `refreshWorkflow`, `answer`, `hasAnswers`, `clearAnswers`)
- `apps/web/src/hooks/use-conversation.ts` (the interface `ConversationDeck`, the method `skipQuestions`)
- `apps/web/src/components/deck-workflow.tsx` (the interface `Choice`, the function `choicesOf`, the radio buttons)
- `apps/web/src/text.ts` (the block of the deck workflow that has `sendAnswers`)
- `apps/web/tests/deck-screens.test.tsx` (the functions `interview`, `briefRecord`, `mountWorkflow`, `deckMode`)

**Files:**
- Change: `apps/web/src/hooks/use-deck-screens.ts`
- Change: `apps/web/src/hooks/use-conversation.ts` (`ConversationDeck`, `skipQuestions`)
- Change: `apps/web/src/components/deck-workflow.tsx`
- Change: `apps/web/src/text.ts`
- Test: `apps/web/tests/deck-screens.test.tsx`

**Interfaces:**
- Uses, from `@deckagent/host-contracts`: each question of `InterviewState` may have `recommended?: { value: string; quote: string }`. `value` is one of the suggestions.
- Produces: `DeckScreens.hasChosenAnswers(): boolean` and the same method in `ConversationDeck`.
- Produces: the text `matches: (quote: string) => string` in the deck workflow block of `text.ts`, which gives `'Matches “' + quote + '”'`.

**STOP when:** Task protocol only.

**Forbidden:** Do not change `hasAnswers`. Do not add CSS to `apps/web/src/styles/`.

- [x] **Step 1: Write the failing test**

Add this code to the end of `apps/web/tests/deck-screens.test.tsx`. Add `docs/UCs/deck.md (FR-021.h, FR-021.i)` to the expected values in the comment at the top of the file:

```tsx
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
  await deckMode(deck)
  expect(screen.getByRole('radio', { name: /^Acme Brand/ })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByText('Matches “our Acme brand”')).toBeVisible()
  expect(deck.command(false, undefined)?.answers).toEqual([{ topic: 'design-system', value: 'Acme Brand' }])
  expect(deck.hasAnswers()).toBe(true)
  expect(deck.hasChosenAnswers()).toBe(false)
  await user.click(screen.getByRole('radio', { name: 'DeckAgent Neutral' }))
  expect(deck.hasChosenAnswers()).toBe(true)
  expect(deck.command(false, undefined)?.answers).toEqual([{ topic: 'design-system', value: 'DeckAgent Neutral' }])
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 test:web`
Expected: FAIL. The exit code is not 0.

- [x] **Step 3: Implement the preselection**

- `DeckScreens`: add `private readonly preselected = new Map<AnswerTopic, string>()`. In `refreshWorkflow`, when `versionChanged` is true, for each question of `next.state.questions` that has `recommended`, an answer topic and no value in `answers`: set `answers` and `preselected` for that topic to `recommended.value`. Do this before `this.changed()`.
- `answer(topic, value)`: also delete `topic` from `preselected`.
- `openWorkflow` and `clearAnswers`: also clear `preselected`.
- `hasChosenAnswers()`: returns `this.preparingDeck` and the result that one entry of `answers` has a value that is not equal to `preselected.get(topic)`.
- `ConversationDeck`: add `hasChosenAnswers(): boolean` with the comment `/** Whether the user selected an answer that the Host did not preselect. Only these answers block Skip. */`.
- `skipQuestions`: use `this.deck.hasChosenAnswers()`, not `this.deck.hasAnswers()`. The other uses of `hasAnswers` do not change.
- `deck-workflow.tsx`: add `readonly match?: string` to `Choice`. `choicesOf` sets `match` to `question.recommended.quote` on the choice whose label equals `question.recommended.value`. In the radio button, after `{choice.label}`, render `{choice.match && <span className="ml-auto text-xs/4 text-(--mut)">{text.matches(choice.match)}</span>}`, where `text` is the deck workflow text block that the file already uses.
- `text.ts`: add `matches` after `sendAnswers`, with the comment `/** Beside the preselected choice: the words of the user that name this design system. */`.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web`
Expected: PASS. Exit code 0.

Run: `corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
