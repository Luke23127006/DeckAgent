# Task 21: Show the sample slide in the interview

Read this file to learn the steps of Task 21, which shows a sample slide on each design system choice (FR-021.l).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `docs/build/refactor/web-react/web-rules.md` and `apps/web/DESIGN.md`
- `docs/design/prototypes/design-systems/html/I-choose-design-system.html`
- `apps/web/src/components/deck-workflow.tsx` (`Choice`, `choicesOf`, `answerOf`, `DeckWorkflow`, the radio buttons)
- `apps/web/src/components/chat-screen.tsx` (the element `DeckWorkflow`)
- `apps/web/tests/deck-screens.test.tsx` (`interview`, `briefRecord`, `mountWorkflow`, and the test `selects the design system that matches the words of the user ...`)

**Files:**
- Change: `apps/web/src/components/deck-workflow.tsx`
- Change: `apps/web/src/components/chat-screen.tsx` (the element `DeckWorkflow` only)
- Change: `apps/web/src/text.ts`
- Test: `apps/web/tests/deck-screens.test.tsx`

**Interfaces:**
- Uses, from Task 19: `useDesignSystemList`, `DesignSystemsContext`, `DesignSample`, `Swatches`.
- Produces: the optional prop `onManageDesignSystems?: () => void` of `DeckWorkflow`.
- Produces: `manageDesignSystems: 'Manage design systems'` in the deck workflow block of `text.ts`, the block that has `matches`.

**STOP when:** Task protocol only.

**Forbidden:** Do not change the accessible name of a choice. The sample and the swatches have `aria-hidden`. Do not change `hasAnswers` or `hasChosenAnswers`.

- [x] **Step 1: Write the failing test**

In `deck-screens.test.tsx`:
- Add the optional props `designSystems?: readonly DesignSystemView[]` and `onManageDesignSystems?: () => void` to `mountWorkflow`. Put the element of `Harness` inside `<DesignSystemsContext value={props.designSystems}>`. Give `onManageDesignSystems` to `DeckWorkflow` only when the prop has a value.
- Add `docs/UCs/deck.md (FR-021.l)` and `docs/UCs/design-systems.md (FR-144.b)` to the expected values in the comment at the top of the file.
- Add the constants `theme` and `garden` of `apps/web/tests/design-systems.test.tsx`, with `name: 'Acme Brand'` in `garden`. Add `twin`: the same as `garden` with `id: 'custom-twin'` and `name: 'Twin'`.

Add this test to the end of the file:

```tsx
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
```

When the file has no `act` import, add it from `@testing-library/react`.

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 test:web`
Expected: FAIL. The choice `Acme Brand` has no element `[data-part="design-sample"]`.

- [x] **Step 3: Implement the sample on each choice**

- `Choice`: add `readonly sample?: ThemeValues`, with the comment `/** The theme of the design system of this choice, for its sample slide and swatches. */`.
- `choicesOf`: add the parameter `designSystems: readonly DesignSystemView[] | undefined`. For the topic `design-system`, find the items of `designSystems` whose `name` equals the suggestion. When there is exactly one item, set `sample` to its `theme`. `answerOf` gives the same list to `choicesOf`.
- `DeckWorkflow`: read the list with `useDesignSystemList()`, and give it to `choicesOf`.
- In the radio button, before `{choice.label}`, render `{choice.sample && <DesignSample theme={choice.sample} size="row" />}`. After the `match` span, render `{choice.sample && <span className={cn('shrink-0', !choice.match && 'ml-auto')}><Swatches theme={choice.sample} /></span>}`.
- After the choices of the question with the topic `design-system`, when `props.onManageDesignSystems` has a value, render a `button` with `type="button"`, the classes `self-start px-2.5 text-xs/6 text-(--accent-text) underline-offset-2 hover:underline`, the text `text.manageDesignSystems`, and `onClick={props.onManageDesignSystems}`.
- `chat-screen.tsx`: give `onManageDesignSystems` to `DeckWorkflow`. It calls the same `navigate` as the sidebar button of Task 20.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web`
Expected: PASS. Exit code 0.

Run: `corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
