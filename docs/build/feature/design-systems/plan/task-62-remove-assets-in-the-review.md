# Task 62: Remove assets in the review

Read this file to learn how Task 62 adds the remove buttons to the review and runs the Revision 8 checks (FR-096.f).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/web/src/api/design-systems.ts` (the functions `stopDesignSystemProposal` and `designSystemKeys`)
- `apps/web/src/hooks/use-design-systems.ts` (the hooks `useDesignSystemProposal` and `useStopDesignSystemProposal`)
- `apps/web/src/pages/design-systems/design-system-setup.tsx` (the components `ProposalBody` and `ReviewStep`)
- `apps/web/src/components/ui/button.tsx`
- `apps/web/tests/design-system-review.test.tsx` (the functions `review`, `proposal`, `view`, and the test `lists the logo and the fonts of the proposal`)
- `apps/web/DESIGN.md`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/web/src/api/design-systems.ts` (new function `removeProposalAsset`)
- Change: `apps/web/src/hooks/use-design-systems.ts` (new hook `useRemoveProposalAsset`)
- Change: `apps/web/src/pages/design-systems/design-system-setup.tsx` (the components `ProposalBody` and `ReviewStep`)
- Change: `apps/web/src/text.ts` (the object `designSystemSetupText`)
- Change: `apps/web/tests/design-system-review.test.tsx` (a new test at the end)

**Interfaces:**
- Uses: `DELETE /api/design-systems/proposals/:requestId/assets/:assetId`. It gives `200` and a `DesignSystemProposalView`, or the error `BRAND_ASSET_NOT_FOUND` or `DESIGN_PROPOSAL_NOT_FOUND` (404).
- Produces: `removeProposalAsset(requestId: string, assetId: string): Promise<DesignSystemProposalView>` and `useRemoveProposalAsset(requestId: string)`. On success the hook puts the view into the cache key `designSystemKeys.proposal(requestId)`. It does not refetch.

**STOP when:** Task protocol only

**Forbidden:** Show a remove button in the save step.

- [x] **Step 1: Write the failing test**

At the end of `apps/web/tests/design-system-review.test.tsx`, add:

```tsx
it('takes away a font of the proposal and shows the proposal that the Host gives back', async () => {
  const logo = {
    id: `ba-${'f'.repeat(64)}`,
    kind: 'logo',
    name: 'logo.png',
    mediaType: 'image/png',
    role: null,
    placement: { corner: 'top-right', size: 'medium' },
  }
  const font = { id: `ba-${'a'.repeat(64)}`, kind: 'font', name: 'Head.ttf', mediaType: 'font/ttf', role: 'font.heading' }
  const removed: string[] = []
  server.use(
    http.get(
      `${origin}/api/design-systems/assets/:assetId`,
      () => new HttpResponse(new Uint8Array([1]), { headers: { 'content-type': 'font/ttf' } }),
    ),
    http.delete(`${origin}/api/design-systems/proposals/req-1/assets/:assetId`, ({ params }) => {
      removed.push(String(params.assetId))
      return HttpResponse.json(view('proposed', { proposal: proposal({ brandAssets: [logo] }) }))
    }),
  )
  vi.stubGlobal('FontFace', function FontFace() {})
  Object.defineProperty(document, 'fonts', { configurable: true, value: { add: vi.fn() } })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:logo', revokeObjectURL: vi.fn() }))
  const { user } = await review(proposal({ brandAssets: [logo, font] }), {
    from: neutral,
    change: false,
    chooseStart: false,
  })
  expect(screen.getByRole('button', { name: 'Remove logo.png' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Remove Head.ttf' }))
  await waitFor(() => expect(screen.queryByText('Heading font · Head.ttf')).toBeNull())
  expect(removed).toEqual([`ba-${'a'.repeat(64)}`])
  expect(screen.getByText('Logo · logo.png')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Continue to save' }))
  expect(screen.queryByRole('button', { name: 'Remove logo.png' })).toBeNull()
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `cd apps/web && corepack pnpm@11.28.5 exec vitest run --configLoader native tests/design-system-review.test.tsx`
Expected: FAIL. The output contains `Remove logo.png`.

- [x] **Step 3: Implement the removal**

- `apps/web/src/text.ts`: add `removeAsset: (name: string) => 'Remove ' + name` to `designSystemSetupText`.
- `removeProposalAsset`: `apiJson` with `method: 'DELETE'` on `/api/design-systems/proposals/<requestId>/assets/<assetId>`, each part with `encodeURIComponent`, and `decodeDesignSystemProposalView`.
- `ProposalBody` gets the optional props `onRemove?: (assetId: string) => void` and `removing?: boolean`. When `onRemove` is set, each item of the list `Logo and fonts` ends with a `Button` with `variant="ghost"`, `size="compact"`, `aria-label={text.removeAsset(asset.name)}`, `disabled={removing}`, and the icon `X` of `lucide-react` (`size={14}`, `strokeWidth={1.75}`, `aria-hidden`).
- `ReviewStep` gets the prop `requestId`, calls `useRemoveProposalAsset(requestId)`, and gives `onRemove` and `removing` to `ProposalBody`. When the mutation fails, show `errorText[designSystemsError(error)]` in a `p` with `role="alert"` above `ProposalBody`. The setup gives `requestId` to `ReviewStep`.

- [x] **Step 4: Run the checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web`
Expected: exit code 0. The `Tests` line has no failed test.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 check:docs`
Expected: exit code 0.

Run each command of the table of the report of Task 56, with `TEMP` and `TMP` set to `C:\Users\THIEN DUC\AppData\Local\Temp`.
Expected: each fail count is the count of that table. `test:design-systems` has more passed tests than in that table and `ℹ fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. Add the table `Revision 8 checks` with the columns `Command | Fail count before | Fail count after`.
