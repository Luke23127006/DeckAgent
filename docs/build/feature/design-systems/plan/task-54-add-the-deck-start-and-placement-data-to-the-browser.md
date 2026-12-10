# Task 54: Add the deck start and placement data to the Browser

Read this file to add the deck list, the error codes and the logo placement of the sample slide to the Browser (Task 54).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `docs/build/refactor/web-react/web-rules.md`
- `apps/web/src/api/client.ts` (the list of the client error codes)
- `apps/web/src/text.ts` (the error texts, for example the key `BRAND_ASSET_NOT_FOUND`)
- `apps/web/src/api/design-systems.ts`
- `apps/web/src/hooks/use-design-systems.ts` (the function `useDesignSystems`)
- `apps/web/src/components/design-sample.tsx`
- `apps/web/tests/brand-assets.test.tsx`

**Files:**
- Change: `apps/web/src/api/client.ts`
- Change: `apps/web/src/text.ts`
- Change: `apps/web/src/api/design-systems.ts`
- Change: `apps/web/src/hooks/use-design-systems.ts`
- Change: `apps/web/src/components/design-sample.tsx`
- Change: `apps/web/tests/brand-assets.test.tsx` (the logo of the test `loads each font of the design system one time and shows the logo` only: add `placement: { corner: 'top-right', size: 'medium' }`)
- Create: `apps/web/tests/deck-starts.test.tsx`

**Interfaces:**
- Uses: `DeckStartList`, `DeckStartView`, `LogoPlacement` and `decodeDeckStartList` from `@deckagent/host-contracts`.
- Produces in `api/design-systems.ts`: `designSystemKeys.decks = ['design-systems', 'decks'] as const` and `export function readDeckStarts(signal?: AbortSignal): Promise<DeckStartList>` for `GET /api/design-systems/decks`.
- Produces in `hooks/use-design-systems.ts`: `export function useDeckStarts()`, a query with the key `designSystemKeys.decks`.

Rules:

| Part | Rule |
| --- | --- |
| Error codes | Add `DESIGN_LOGO_PLACEMENT_MISSING` with the text `Choose where the logo goes on the slides.`, and `DESIGN_START_DECK_NOT_FOUND` with the text `This deck is no longer available. Choose another start.` |
| Sample logo | `SampleLogo` still loads the fonts. It shows the `img` only for a logo with `placement` |
| Logo box | `m = theme['space.unit'] * 4`. `H` is 24, 32 or 40. `h = min(H, m - 8)`. The style of the `img`: the vertical side (`top` or `bottom`) is `(m - h) / 2` of 720, the horizontal side (`left` or `right`) is `m` of 1280, `height` is `h` of 720, and `width` is `4 * h` of 1280. Write each value as a percent with at most 3 decimals: `` `${Number(((value / total) * 100).toFixed(3))}%` ``. `objectFit` is `contain`, and `objectPosition` is `<side> center` |

**STOP when:** Task protocol only.

**Forbidden:** Do not change a test of `apps/web/tests/brand-assets.test.tsx` other than the one that the `Files` block names.

- [x] **Step 1: Write the failing test**

Create `apps/web/tests/deck-starts.test.tsx`:

```tsx
// Checks that the Browser reads the deck list for the start of a setup, and that the sample slide shows the logo at
// its placement.
// Runs in Vitest and jsdom. MSW replaces the Host HTTP boundary. Stubs replace FontFace, document.fonts and the blob
// URL functions, which jsdom does not have.
// Run: corepack pnpm@11.28.5 test:web
// Expected values source: docs/UCs/design-systems.md (UC-010.A11, BR-017.V8, FR-097.h) and the Decisions of
// docs/build/feature/design-systems/plan/README.md (Deck list, Logo box).
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { configureApiClient } from '../src/api/client.ts'
import { DesignSample } from '../src/components/design-sample.tsx'
import { useDeckStarts } from '../src/hooks/use-design-systems.ts'

const origin = 'http://localhost:4321'
const server = setupServer()

beforeAll(() => {
  configureApiClient({ origin, token: 'test-token' })
  server.listen({ onUnhandledRequest: 'error' })
  vi.stubGlobal('FontFace', function FontFace() {})
  Object.defineProperty(document, 'fonts', { configurable: true, value: { add: vi.fn() } })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:logo', revokeObjectURL: vi.fn() }))
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
})

afterAll(() => server.close())

const theme = {
  'color.background': '#FFFFFF',
  'color.surface': '#F1F5F9',
  'color.text': '#0F172A',
  'color.muted': '#475569',
  'color.accent': '#123456',
  'color.onAccent': '#FFFFFF',
  'color.border': '#CBD5E1',
  'font.heading': 'system-ui, sans-serif',
  'font.body': 'system-ui, sans-serif',
  'type.display': 48,
  'type.heading': 36,
  'type.body': 24,
  'type.caption': 16,
  'space.unit': 8,
  'type.lineHeight': 1.35,
}
const logo = { id: `ba-${'f'.repeat(64)}`, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null } as const
const wrapper = (client: QueryClient) =>
  function Wrapper(props: { readonly children: ReactNode }) {
    return <QueryClientProvider client={client}>{props.children}</QueryClientProvider>
  }
const fresh = () => new QueryClient({ defaultOptions: { queries: { retry: false } } })

it('reads the decks that the user can start from', async () => {
  const deck = {
    sessionId: 'chat-1',
    title: 'Quarterly review',
    workspaceId: 'ws-1',
    updatedAt: '2026-12-10T08:00:00.000Z',
    designSystem: { id: 'deckagent-neutral', version: 1 },
    theme,
    rules: [],
    brandAssets: [],
  }
  server.use(http.get(`${origin}/api/design-systems/decks`, () => HttpResponse.json({ decks: [deck] })))
  const { result } = renderHook(() => useDeckStarts(), { wrapper: wrapper(fresh()) })
  await waitFor(() => expect(result.current.data?.decks).toEqual([deck]))
})

it('shows the logo of the sample slide at its corner and size, and no logo without a placement', async () => {
  server.use(
    http.get(`${origin}/api/design-systems/assets/:assetId`, () =>
      HttpResponse.arrayBuffer(new Uint8Array([1, 2, 3]).buffer, { headers: { 'content-type': 'image/png' } }),
    ),
  )
  const client = fresh()
  const placed = render(
    <QueryClientProvider client={client}>
      <DesignSample theme={theme} size="card" assets={[{ ...logo, placement: { corner: 'top-right', size: 'medium' } }]} />
    </QueryClientProvider>,
  )
  await waitFor(() => expect(placed.container.querySelector('[data-part="sample-logo"]')).not.toBeNull())
  expect(placed.container.querySelector('[data-part="sample-logo"]')).toHaveStyle({
    top: '0.556%',
    right: '2.5%',
    height: '3.333%',
    width: '7.5%',
  })
  placed.unmount()
  const bottom = render(
    <QueryClientProvider client={client}>
      <DesignSample theme={theme} size="card" assets={[{ ...logo, placement: { corner: 'bottom-left', size: 'small' } }]} />
    </QueryClientProvider>,
  )
  await waitFor(() => expect(bottom.container.querySelector('[data-part="sample-logo"]')).not.toBeNull())
  expect(bottom.container.querySelector('[data-part="sample-logo"]')).toHaveStyle({ bottom: '0.556%', left: '2.5%' })
  bottom.unmount()
  const unplaced = render(
    <QueryClientProvider client={client}>
      <DesignSample theme={theme} size="card" assets={[logo]} />
    </QueryClientProvider>,
  )
  await new Promise(resolve => setTimeout(resolve, 50))
  expect(unplaced.container.querySelector('[data-part="sample-logo"]')).toBeNull()
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `cd apps/web && corepack pnpm@11.28.5 exec vitest run --configLoader native tests/deck-starts.test.tsx`
Expected: FAIL. The output contains `useDeckStarts`.

- [x] **Step 3: Implement the data, the error codes and the logo box**

Use the rules table.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `cd apps/web && corepack pnpm@11.28.5 exec vitest run --configLoader native tests/deck-starts.test.tsx tests/brand-assets.test.tsx`
Expected: PASS. Exit code 0.

Run: `corepack pnpm@11.28.5 test:web`
Expected: the fail count of the table `Fail counts before Revision 7` of the report of Task 48, or less.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
