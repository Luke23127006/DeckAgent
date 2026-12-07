# Task 22: Change the design system from the deck panel

Read this file to learn the steps of Task 22, which adds the design system menu of the deck panel (FR-093.c to FR-093.g).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `docs/build/refactor/web-react/web-rules.md` and `apps/web/DESIGN.md`
- `docs/design/prototypes/design-systems/html/K-next-request.html`
- `apps/web/src/api/deck.ts` (`editDeck`)
- `apps/web/src/components/published-deck.tsx` (`PublishedDeck`: `header`, `deck-actions`, `editMode`, `model.applyCommittedDeck`)
- `apps/web/src/hooks/use-menu.ts`
- `apps/web/tests/design-systems.test.tsx` (MSW setup, `theme`, `garden`)

**Files:**
- Create: `apps/web/src/components/deck-design-picker.tsx`
- Change: `apps/web/src/api/deck.ts`
- Change: `apps/web/src/components/published-deck.tsx` (`PublishedDeck` only)
- Change: `apps/web/src/text.ts`
- Test: `apps/web/tests/deck-design-picker.test.tsx`

**Interfaces:**
- Uses, from Task 18: `DesignChangeRequest`, `DesignChangeResult` and `decodeDesignChangeResult` of `@deckagent/host-contracts`. Uses, from Task 19: `useDesignSystemList`, `designSystemName`, `DesignSample`, `Swatches`.
- Produces, in `api/deck.ts`: `changeDeckDesignSystem(sessionId: string, body: DesignChangeRequest, signal?: AbortSignal): Promise<DesignChangeResult>` with `PUT /api/sessions/:sessionId/deck/design-system`, in the style of `editDeck`.
- Produces, in `deck-design-picker.tsx`:
  - `type DesignOutcome = { kind: 'changed'; name: string; result: DesignChangeResult } | { kind: 'failed'; code: ClientErrorCode }`
  - `DeckDesignPicker(props: { sessionId: string; version: number; design: DesignSnapshot | undefined; ready: boolean; disabled: boolean; onApplied: (deck: DeckSnapshot) => void; onOutcome: (outcome: DesignOutcome) => void })`
  - `DeckDesignNotice(props: { outcome: DesignOutcome; onDismiss: () => void })`
- Produces, in `text.ts`: the block `deckDesignText`.

**STOP when:** Task protocol only.

**Forbidden:** Do not change `useDeckEditor`, the editor commands or the commit queue. Do not add a color literal to a component.

- [x] **Step 1: Write the failing tests**

Create `apps/web/tests/deck-design-picker.test.tsx`. Its comment tells the checked behavior: the menu, the request body, the notice, the newer version and the wait for all slides. It tells the environment: Vitest and jsdom with MSW. It also tells the command `corepack pnpm@11.28.5 test:web` and the source `docs/UCs/deck.md (FR-093.c to FR-093.g)`. Copy the MSW setup and `matchMedia` of `settings-page.test.tsx`, and `theme` and `garden` of `design-systems.test.tsx`. Add `neutral` as in Task 20. Add:

```tsx
const design = (designSystem: { id: string; version: number }) => ({
  format: 'html' as const,
  designSystem,
  template: { id: 'html-basic', version: 3 },
  theme,
  rules: [],
  brandAssets: [],
  viewport: { width: 1280 as const, height: 720 as const },
  fingerprint: 'a'.repeat(64),
})
const result = {
  deck: {
    sessionId: 'chat-1',
    deckId: 'chat-1',
    outlineId: null,
    version: 6,
    slides: [
      { slideId: 's1', title: 'Intro', order: 0, status: 'published', revision: 3 },
      { slideId: 's2', title: 'Next', order: 1, status: 'published', revision: 2 },
    ],
  },
  replaced: [{ role: 'color.accent', from: '#D9480F', to: '#2F6F4F' }],
  checked: { slides: 2, warnings: [{ slideId: 's1', codes: ['ARTIFACT_OVERFLOW'] }] },
}

function Harness(props: { current: { id: string; version: number }; ready: boolean; onApplied: (deck: unknown) => void }) {
  const [outcome, setOutcome] = useState<DesignOutcome | undefined>()
  return (
    <DesignSystemsContext value={[neutral, garden]}>
      <DeckDesignPicker
        sessionId="chat-1"
        version={5}
        design={design(props.current)}
        ready={props.ready}
        disabled={false}
        onApplied={props.onApplied}
        onOutcome={setOutcome}
      />
      {outcome && <DeckDesignNotice outcome={outcome} onDismiss={() => setOutcome(undefined)} />}
    </DesignSystemsContext>
  )
}

it('changes the design system of the deck and names the replaced theme values', async () => {
  configureApiClient({ origin, token: 'test-token' })
  const user = userEvent.setup()
  const bodies: unknown[] = []
  server.use(
    http.put(`${origin}/api/sessions/chat-1/deck/design-system`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(result)
    }),
  )
  const onApplied = vi.fn()
  render(<Harness current={{ id: 'deckagent-neutral', version: 1 }} ready onApplied={onApplied} />)
  await user.click(screen.getByRole('button', { name: 'Design system of the deck: DeckAgent Neutral' }))
  expect(screen.getByRole('menuitemradio', { name: 'DeckAgent Neutral' })).toHaveAttribute('aria-checked', 'true')
  await user.click(screen.getByRole('menuitemradio', { name: 'Garden Editorial' }))
  expect(await screen.findByText('The deck now uses Garden Editorial.')).toBeVisible()
  expect(bodies).toEqual([
    { changeId: expect.any(String), expectedVersion: 5, designSystem: { id: 'custom-garden', version: 2 } },
  ])
  expect(screen.getByText('Content, slide order and the design changes on single slides stay as they were.')).toBeVisible()
  expect(screen.getByText('color.accent')).toBeVisible()
  expect(screen.getByText('#D9480F → #2F6F4F')).toBeVisible()
  expect(screen.getByText('Checked 2 slides again. 1 slide has a layout warning: Intro.')).toBeVisible()
  expect(onApplied).toHaveBeenCalledWith(result.deck)
})

it('offers a newer version of the design system of the deck, and waits for all slides', async () => {
  const user = userEvent.setup()
  const { unmount } = render(<Harness current={{ id: 'custom-garden', version: 1 }} ready onApplied={vi.fn()} />)
  await user.click(screen.getByRole('button', { name: 'Design system of the deck: Garden Editorial' }))
  const newer = screen.getByRole('menuitemradio', { name: /^Garden Editorial/ })
  expect(newer).toHaveAttribute('aria-checked', 'true')
  expect(newer).not.toHaveAttribute('aria-disabled', 'true')
  expect(within(newer).getByText('Version 2 available')).toBeVisible()
  unmount()
  render(<Harness current={{ id: 'deckagent-neutral', version: 1 }} ready={false} onApplied={vi.fn()} />)
  const button = screen.getByRole('button', { name: 'Design system of the deck: DeckAgent Neutral' })
  expect(button).toBeDisabled()
  expect(button).toHaveAttribute('title', 'You can change the design system when all slides are generated.')
})
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 test:web`
Expected: FAIL. The new file cannot import `deck-design-picker.tsx`.

- [x] **Step 3: Add the text**

In `text.ts`, add the block `deckDesignText`:
- `button: (name: string) => 'Design system of the deck: ' + name`
- `newerVersion: (version: number) => 'Version ' + version + ' available'`
- `changed: (name: string) => 'The deck now uses ' + name + '.'`
- `kept: 'Content, slide order and the design changes on single slides stay as they were.'`
- `replaced: 'Replaced in the deck theme:'`
- `values: (from: string, to: string) => from + ' → ' + to`
- `checked: (slides: number, titles: readonly string[])`: `'Checked N slides again: all passed.'` when `titles` is empty. Else `'Checked N slides again. M slide has a layout warning: T.'`, where `T` is the titles joined with `', '`. Use `slide` and `has` when the number is 1, and `slides` and `have` when it is not 1.
- `dismiss: 'Dismiss'`

- [x] **Step 4: Implement the picker and the notice**

`DeckDesignPicker`:
- The list comes from `useDesignSystemList()`. The name of the deck design system comes from `designSystemName(design.designSystem.id, list)`.
- A button with the `Palette` icon, the visible text of the name, and `aria-label={deckDesignText.button(name)}`. It has the attribute `disabled` when `design` has no value, `ready` is false, `disabled` is true, or a change runs. When `ready` is false, its `title` is `errorText.DESIGN_CHANGE_UNAVAILABLE`.
- A menu from `useMenu({ width: 280 })`. Each item of the list is a `button` with `role="menuitemradio"`. It holds `DesignSample` with `size="row"`, the name, and `Swatches`. `aria-checked` is true when its `id` is the `id` of the deck design system. When its `version` is larger than the version of the deck, it also holds a `span` with `newerVersion(version)`. When `id` and `version` are both equal to the deck, it has `aria-disabled="true"` and no action.
- A selection closes the menu and calls `changeDeckDesignSystem` with `changeId: crypto.randomUUID()`, `expectedVersion: version` and the `id` and `version` of the item. A result calls `onApplied(result.deck)` and then `onOutcome({ kind: 'changed', name, result })`. An `ApiClientError` calls `onOutcome({ kind: 'failed', code })`.

`DeckDesignNotice`:
- A `div` with `role="status"` and the classes `mx-3 mb-2 rounded-lg border border-(--line) bg-(--card) px-4 py-3 text-(length:--t-sm)`.
- For `changed`: a `p` with `font-semibold` and `changed(name)`, a `p` with `kept`. When `replaced` is not empty: a `p` with `replaced`, then one row for each value with a `code` that holds the role and a `span` with `values(String(from), String(to))`. Last, a `p` with `checked(result.checked.slides, <the titles of the warned slides from result.deck.slides>)`.
- For `failed`: a `p` with `role="alert"` and `errorText[code]`.
- A ghost button with the text `dismiss` that calls `onDismiss`.

`PublishedDeck`:
- Keep `const [designOutcome, setDesignOutcome] = useState<DesignOutcome | undefined>()`.
- In `deck-actions`, before the edit toggle, render `DeckDesignPicker` with `snapshot.sessionId`, `snapshot.version`, `snapshot.design`, `ready` equal to `generation?.state === 'generated' && slides.every(slide => slide.status === 'published')`, `disabled={editMode}`, `onApplied={deck => model.applyCommittedDeck(deck)}` and `onOutcome={setDesignOutcome}`. Render it only when `snapshot` has a value.
- The `title` of `deck-progress` uses `snapshot.design ?? generation.design`, and names the design system with `designSystemName`. Read the list with `useDesignSystemList()` at the top of `PublishedDeck`, before each condition.
- After `header`, render `{designOutcome && <DeckDesignNotice outcome={designOutcome} onDismiss={() => setDesignOutcome(undefined)} />}`.

- [x] **Step 5: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web`
Expected: PASS. Exit code 0.

Run: `corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 test:design-systems`
Expected: `ℹ fail 0`.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
