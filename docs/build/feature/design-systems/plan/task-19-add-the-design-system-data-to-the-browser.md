# Task 19: Add the design system data to the Browser

Read this file to learn the steps of Task 19, which adds the design system data and the sample slide to the Browser.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `docs/build/refactor/web-react/web-rules.md` and `apps/web/DESIGN.md`
- `apps/web/src/api/client.ts` (`CLIENT_ERROR_CODES`, `apiJson`) and `apps/web/src/api/deck.ts` (the style of an API function)
- `apps/web/src/hooks/use-preferences.ts` (the style of a query hook and a mutation hook)
- `apps/web/src/components/brief-details.tsx` (`BriefRows`)
- `apps/web/src/text.ts` (`errorText`, and the block that has `designSystemNames`)
- `apps/web/tests/settings-page.test.tsx` (MSW, `QueryClientProvider`, `configureApiClient`)
- `apps/web/tests/deck-screens.test.tsx` (the function `briefRecord`)
- `packages/contracts/src/design-systems.ts` (`DesignSystemView`, `DesignSystemList`)

**Files:**
- Create: `apps/web/src/api/design-systems.ts`
- Create: `apps/web/src/hooks/use-design-systems.ts`
- Create: `apps/web/src/components/design-sample.tsx`
- Change: `apps/web/src/api/client.ts` (`CLIENT_ERROR_CODES` only)
- Change: `apps/web/src/components/brief-details.tsx` (`BriefRows` only)
- Change: `apps/web/src/components/chat-screen.tsx` (`ChatScreen` only)
- Change: `apps/web/src/text.ts`
- Test: `apps/web/tests/design-systems.test.tsx`

**Interfaces:**
- Produces, in `api/design-systems.ts`: `designSystemKeys = { list: ['design-systems'] as const }`, `readDesignSystems(signal?: AbortSignal): Promise<DesignSystemList>` (`GET /api/design-systems`) and `deleteDesignSystem(id: string, expectedVersion: number): Promise<DesignSystemList>` (`DELETE /api/design-systems/:id` with the JSON body `{ expectedVersion }`). Both decode with `decodeDesignSystemList`.
- Produces, in `hooks/use-design-systems.ts`:
  - `useDesignSystems()`: a `useQuery` with `designSystemKeys.list`.
  - `DesignSystemsContext = createContext<readonly DesignSystemView[] | undefined>(undefined)`, with the comment `/** The design systems that ChatScreen loaded. A part of the chat reads them without a query, so its tests need no QueryClient. */`
  - `useDesignSystemList(): readonly DesignSystemView[] | undefined`, which reads `DesignSystemsContext`.
  - `useDeleteDesignSystem()`: a `useMutation` that calls `deleteDesignSystem` with `{ id, expectedVersion }` and puts the returned list into the cache with `setQueryData`.
  - `designSystemName(id: string, list: readonly DesignSystemView[] | undefined): string`: the name of the item of `list` with this `id`, else `deckText.brief.designSystemNames[id]` (use the block that holds `designSystemNames` now), else `id`.
- Produces, in `components/design-sample.tsx`: `DesignSample(props: { theme: ThemeValues; size: 'card' | 'row' })` and `Swatches(props: { theme: ThemeValues })`.
- Produces, in `text.ts`: the block `designSystemsText` with `sampleTitle: 'Quarterly review'` and `sampleBody: 'Results and next steps'`.

**STOP when:** Task protocol only.

**Forbidden:** Do not add a color literal to a component. The colors of a sample come only from `theme`.

- [ ] **Step 1: Write the failing tests**

Create `apps/web/tests/design-systems.test.tsx`. Start it with a comment in the style of `settings-page.test.tsx`. The comment tells the checked behavior: the list read, the names in the Brief details and the sample colors. It tells the environment: Vitest and jsdom with MSW. It also tells the command `corepack pnpm@11.28.5 test:web` and the source `docs/UCs/design-systems.md (FR-144)` and `docs/UCs/deck.md (FR-021.l)`.

Set up MSW with `onUnhandledRequest: 'error'` and the handler `GET ${origin}/api/design-systems` that returns `list`. Copy `briefRecord` of `deck-screens.test.tsx`, with the `chatId` `'chat-1'`. Add the constants:

```tsx
const theme = {
  'color.background': '#FBFAF5',
  'color.surface': '#F1F5F9',
  'color.text': '#1E1B18',
  'color.muted': '#6B625A',
  'color.accent': '#2F6F4F',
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
  name: 'Garden Editorial',
  origin: 'custom',
  theme,
  rules: ['Use generous white space.'],
  brandAssets: [],
  savedAt: '2026-11-12T09:00:00.000Z',
} as const
const list = { version: 3, designSystems: [garden] }
```

Add the tests:

```tsx
it('reads the design systems and names a custom design system in the Brief details', async () => {
  configureApiClient({ origin, token: 'test-token' })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const loaded = await client.fetchQuery({ queryKey: designSystemKeys.list, queryFn: ({ signal }) => readDesignSystems(signal) })
  expect(loaded).toEqual(list)
  const record = {
    ...briefRecord(),
    design: {
      format: 'html',
      designSystem: { id: 'custom-garden', version: 2 },
      template: { id: 'html-basic', version: 3 },
      theme,
      rules: ['Use generous white space.'],
      brandAssets: [],
      viewport: { width: 1280, height: 720 },
      fingerprint: 'a'.repeat(64),
    },
  } as const
  render(
    <DesignSystemsContext value={loaded.designSystems}>
      <BriefRows brief={record} />
    </DesignSystemsContext>,
  )
  expect(screen.getByText(/Design System: Garden Editorial/)).toBeVisible()
  expect(designSystemName('custom-gone', list.designSystems)).toBe('custom-gone')
  expect(designSystemName('deckagent-neutral', undefined)).toBe('DeckAgent Neutral')
})

it('draws the sample slide and the swatches from the theme values', () => {
  const { container } = render(
    <>
      <DesignSample theme={theme} size="card" />
      <Swatches theme={theme} />
    </>,
  )
  expect(container.querySelector('[data-part="design-sample"]')).toHaveStyle({ backgroundColor: '#FBFAF5' })
  expect(container.querySelector('[data-part="sample-accent"]')).toHaveStyle({ backgroundColor: '#2F6F4F' })
  expect(container.querySelector('[data-part="sample-title"]')).toHaveStyle({ color: '#1E1B18', fontFamily: 'Georgia, serif' })
  expect(screen.getByText('Quarterly review')).toBeInTheDocument()
  expect(container.querySelectorAll('[data-part="swatch"]')).toHaveLength(5)
})
```

When TypeScript refuses the literal `record` for `BriefRows`, give the constant the type `BriefRecord` of `@deckagent/host-contracts`. Do not use a type assertion.

- [ ] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 test:web`
Expected: FAIL. The new file cannot import `../src/api/design-systems.ts`.

- [ ] **Step 3: Implement the data and the sample**

- `client.ts`: add to `CLIENT_ERROR_CODES` the codes `DESIGN_SYSTEM_NOT_FOUND`, `DESIGN_SYSTEM_BUILT_IN`, `DESIGN_SYSTEMS_STALE`, `DESIGN_SYSTEMS_UNREADABLE`, `DESIGN_CHANGE_UNAVAILABLE` and `DESIGN_SYSTEM_UNCHANGED`. Add one text for each code to `errorText`:
  - `DESIGN_SYSTEM_NOT_FOUND`: `'This design system is not in the list any more. The list is up to date again.'`
  - `DESIGN_SYSTEM_BUILT_IN`: `'A built-in design system never changes and is never deleted.'`
  - `DESIGN_SYSTEMS_STALE`: `'The design systems changed. The list is up to date again. Try again.'`
  - `DESIGN_SYSTEMS_UNREADABLE`: `'A saved design system cannot be read.'`
  - `DESIGN_CHANGE_UNAVAILABLE`: `'You can change the design system when all slides are generated.'`
  - `DESIGN_SYSTEM_UNCHANGED`: `'The deck already uses this version of the design system.'`
- `api/design-systems.ts` and `hooks/use-design-systems.ts`: as in the Interfaces block, in the style of `api/deck.ts` and `use-preferences.ts`. Each function has a one-line comment that tells what it does.
- `design-sample.tsx`:
  - `DesignSample` is a `div` with `data-part="design-sample"`, `aria-hidden`, the classes `@container relative aspect-video shrink-0 overflow-hidden rounded-md border border-(--line)` and `w-16` for `row` or `w-full` for `card`, and `style={{ backgroundColor: theme['color.background'] }}`.
  - In it: a `span` with `data-part="sample-accent"`, the classes `absolute top-0 left-[7.5%] h-[42%] w-[1%]` and the background `color.accent`. A `p` with `data-part="sample-title"`, the classes `absolute top-[46%] right-[9%] left-[7.5%] m-0 truncate text-[9cqw]/[1.1] font-semibold`, the color `color.text`, the font `font.heading` and the text `designSystemsText.sampleTitle`. A `p` with the classes `absolute top-[64%] right-[9%] left-[7.5%] m-0 truncate text-[4.5cqw]`, the color `color.muted`, the font `font.body` and the text `designSystemsText.sampleBody`.
  - `Swatches` is a `span` with `aria-hidden` and the classes `flex items-center gap-1`. It holds one `span` with `data-part="swatch"` and the classes `size-3 rounded-full border border-(--line)` for each of `color.accent`, `color.text`, `color.muted`, `color.surface` and `color.border`, in this order.
- `BriefRows`: get the list with `useDesignSystemList()`. Name the design system with `designSystemName(design.designSystem.id, list)`.
- `ChatScreen`: call `useDesignSystems()`. Put the element that `ChatScreen` returns inside `<DesignSystemsContext value={designSystems.data?.designSystems}>`.

- [ ] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web`
Expected: PASS. Exit code 0.

Run: `corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
