# Task 46: Add the asset data to the Browser

Read this file to add the uses and the assets to the data of the Browser (Task 46).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `apps/web/src/api/client.ts` (the constant `CLIENT_ERROR_CODES` and the function `apiFetch`)
- `apps/web/src/api/design-systems.ts` (the functions `uploadBrandFile` and `removeBrandFile`)
- `apps/web/src/hooks/use-design-systems.ts` (the interfaces `BrandFileRow`, `BrandFiles` and the function `useBrandFiles`)
- `apps/web/src/components/design-sample.tsx`
- `apps/web/src/components/slide-frame.tsx`
- `apps/web/src/components/published-deck.tsx` (each `<SlideFrame` and the deck view that has `design`)
- `apps/web/src/text.ts` (the constant `errorText`)
- `apps/web/tests/brand-files.test.tsx`

**Files:**
- Change: `apps/web/src/api/client.ts`
- Change: `apps/web/src/api/design-systems.ts`
- Change: `apps/web/src/hooks/use-design-systems.ts`
- Create: `apps/web/src/hooks/use-brand-assets.ts`
- Change: `apps/web/src/components/design-sample.tsx`
- Change: `apps/web/src/components/slide-frame.tsx`
- Change: `apps/web/src/components/published-deck.tsx`
- Change: `apps/web/src/text.ts`
- Test: `apps/web/tests/brand-files.test.tsx`
- Create: `apps/web/tests/brand-assets.test.tsx`
- Change: each test file of `apps/web/tests/` with a fixture `BrandFileView` or `DesignSystemProposal`, only to add the new fields

**Interfaces:**
- Uses from `@deckagent/host-contracts` (Task 41): `BrandFileUse`, `BrandFileKind`, `BrandAssetView`, `decodeBrandFileList`.
- Produces in `api/design-systems.ts`:
  - `setBrandFileUse(setupId: string, fileId: string, use: BrandFileUse | null): Promise<BrandFileList>`. It sends `PUT /api/design-systems/setups/:setupId/files/:fileId/use` with the JSON body `{ use }`.
  - `readBrandAsset(assetId: string): Promise<ArrayBuffer>`. It sends `GET /api/design-systems/assets/:assetId` with `apiFetch`. A reply that is not OK throws the error of `readApiError`.
- `BrandFileRow` adds `readonly kind: BrandFileKind | null` and `readonly use: BrandFileUse | null`. `BrandFiles` adds `setUse(key: string, use: BrandFileUse | null): void`. After the reply, each row with a `fileId` takes the `use` of the same file in the list. A failed `setUse` does not change a row.
- Produces in `hooks/use-brand-assets.ts`:
  - `brandFontFamily(asset: BrandAssetView): string`. It gives `da-` and `asset.id.slice(3, 19)`.
  - `useBrandFontCss(assets: readonly BrandAssetView[]): string`. It gives one rule `@font-face{font-family:"<family>";src:url(data:<media type>;base64,<base64 of the bytes>);font-display:block}` for each font asset after the query reads its bytes, in the list order, with no separator. It uses the same query keys as `useBrandAssets`.
  - `useBrandAssets(assets: readonly BrandAssetView[]): { readonly logoUrl: string | null }`. For each font asset, it reads the bytes one time for each asset ID in the page, and adds `new FontFace(brandFontFamily(asset), bytes)` to `document.fonts`. For the logo, it reads the bytes, makes a `Blob` with the media type of the asset, and gives `URL.createObjectURL(blob)`. It revokes the URL when the logo changes or the component unmounts. It uses TanStack Query with the key `['brand-asset', id]` and `staleTime: Infinity`.
- `DesignSample` adds the prop `readonly assets?: readonly BrandAssetView[]`. It calls `useBrandAssets` only in a child component that it renders when `assets` is not empty, so a sample with no assets needs no `QueryClientProvider`. With a logo URL, it shows `<img data-part="sample-logo" alt="" src={logoUrl} className="absolute top-[8%] right-[6%] h-[14%] w-auto object-contain" />`.
- `SlideFrame` adds the prop `readonly fontCss?: string`. A `srcDoc` is `slideCsp`, then `<style>` with `fontCss` when it is not empty, then the slide HTML. `slideCsp` adds `font-src data:` after `img-src data:;`. Each `SlideFrame` of `published-deck.tsx` gets `fontCss={useBrandFontCss(<design>?.brandAssets ?? [])}`, with one call of the hook for each component.
- `CLIENT_ERROR_CODES` and `errorText` add `BRAND_FILE_USE_INVALID: 'This file cannot have this use.'`, `BRAND_ASSET_NOT_FOUND: 'A file of this design system is missing.'` and `BRAND_ASSET_TOO_LARGE: 'A logo or font file can be up to 2 MiB.'`.

**STOP when:** Task protocol only.

**Forbidden:** Do not change `apps/web/src/pages/`.

- [x] **Step 1: Write the failing tests**

In `apps/web/tests/brand-files.test.tsx`, add `kind: 'text', use: null` to the helper `view`. Add this test:

```tsx
it('sets the use of a file and keeps the uses of the Host list', async () => {
  answerUploads([view('a.ttf', { kind: 'font', use: 'font.heading' }), view('b.ttf', { kind: 'font', use: 'font.body' })])
  let refuse = false
  server.use(
    http.put(`${files}/bf-b/use`, () =>
      refuse
        ? HttpResponse.json({ error: { code: 'BRAND_FILE_USE_INVALID', message: 'no' } }, { status: 400 })
        : HttpResponse.json({
            setupId: 'setup-1',
            files: [
              view('a.ttf', { kind: 'font', use: null }),
              view('b.ttf', { kind: 'font', use: 'font.heading' }),
            ],
          }),
    ),
  )
  const { result } = renderHook(() => useBrandFiles('setup-1'))
  act(() => result.current.add([file('a.ttf'), file('b.ttf')]))
  await waitFor(() => expect(result.current.uploading).toBe(false))
  const key = result.current.rows[1]?.key ?? ''
  act(() => result.current.setUse(key, 'font.heading'))
  await waitFor(() => expect(result.current.rows.map(row => row.use)).toEqual([null, 'font.heading']))
  refuse = true
  act(() => result.current.setUse(key, 'font.body'))
  await new Promise(resolve => setTimeout(resolve, 50))
  expect(result.current.rows.map(row => row.use)).toEqual([null, 'font.heading'])
})
```

Create `apps/web/tests/brand-assets.test.tsx`:

```tsx
// Checks that the sample slide loads the fonts of a design system and shows its logo.
// Runs in Vitest and jsdom. MSW replaces the Host HTTP boundary. Stubs replace FontFace, document.fonts and the blob
// URL functions, which jsdom does not have.
// Run: corepack pnpm@11.28.5 test:web
// Expected values source: docs/UCs/design-systems.md (FR-099.f) and the Decisions of
// docs/build/feature/design-systems/plan/README.md (Font value, Browser fonts).
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { configureApiClient } from '../src/api/client.ts'
import { DesignSample } from '../src/components/design-sample.tsx'

const origin = 'http://localhost:4321'
const server = setupServer()
const faces: string[] = []

beforeAll(() => {
  configureApiClient({ origin, token: 'test-token' })
  server.listen({ onUnhandledRequest: 'error' })
  vi.stubGlobal(
    'FontFace',
    class {
      constructor(family: string) {
        faces.push(family)
      }
    },
  )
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
  'color.accent': '#2563EB',
  'color.onAccent': '#FFFFFF',
  'color.border': '#CBD5E1',
  'font.heading': '"da-0123456789abcdef", system-ui, sans-serif',
  'font.body': 'system-ui, sans-serif',
  'type.display': 48,
  'type.heading': 36,
  'type.body': 24,
  'type.caption': 16,
  'space.unit': 8,
  'type.lineHeight': 1.35,
}

it('loads each font of the design system one time and shows the logo', async () => {
  const fontId = `ba-0123456789abcdef${'0'.repeat(48)}`
  const logoId = `ba-${'f'.repeat(64)}`
  const reads: string[] = []
  server.use(
    http.get(`${origin}/api/design-systems/assets/:assetId`, ({ params }) => {
      reads.push(String(params.assetId))
      return new HttpResponse(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'font/ttf' } })
    }),
  )
  const assets = [
    { id: logoId, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null },
    { id: fontId, kind: 'font', name: 'Head.ttf', mediaType: 'font/ttf', role: 'font.heading' },
  ] as const
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { container } = render(
    <QueryClientProvider client={client}>
      <DesignSample theme={theme} size="card" assets={assets} />
      <DesignSample theme={theme} size="row" assets={assets} />
    </QueryClientProvider>,
  )
  await waitFor(() => expect(faces).toEqual(['da-0123456789abcdef']))
  await waitFor(() => expect(container.querySelectorAll('[data-part="sample-logo"]')).toHaveLength(2))
  expect(container.querySelector('[data-part="sample-logo"]')).toHaveAttribute('src', 'blob:logo')
  expect(reads.sort()).toEqual([fontId, logoId].sort())
})

it('puts the font rules of a deck into the srcdoc of a slide frame, and the slide CSP allows data fonts', () => {
  const rule = '@font-face{font-family:"da-0123456789abcdef";src:url(data:font/ttf;base64,AQID);font-display:block}'
  const { container } = render(<SlideFrame title="Slide" html="<h1>Title</h1>" fontCss={rule} />)
  const srcdoc = container.querySelector('iframe')?.getAttribute('srcdoc') ?? ''
  expect(srcdoc).toContain(`<style>${rule}</style><h1>Title</h1>`)
  expect(slideCsp).toContain("img-src data:; font-src data:;")
})
```

Add `import { SlideFrame, slideCsp } from '../src/components/slide-frame.tsx'` to the imports of this file.

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/brand-files.test.tsx tests/brand-assets.test.tsx`
Expected: FAIL. The output contains `setUse` or `sample-logo`.

- [x] **Step 3: Implement the changes**

Change the files by the Interfaces above. Add the new fields to the fixtures of the other test files of `apps/web/tests/`: `kind` and `use` to a `BrandFileView`, and `brandAssets: []` to a `DesignSystemProposal`.

- [x] **Step 4: Run the checks**

Run: `corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web`
Expected: exit code 0. When only tests with `Test timed out in 5000ms` fail, run `test:web` one more time and write both results in the report.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
