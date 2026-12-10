# Task 71: Show and remove the frame in the review

Read this file to learn the steps of Task 71, which shows the slide frame in the review and lets the user remove it.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/web/src/components/design-sample.tsx` (the function `DesignSample`)
- `apps/web/src/pages/design-systems/design-system-setup.tsx` (the function `ProposalBody` and the use of `useRemoveProposalAsset`)
- `apps/web/src/api/design-systems.ts` (the function `removeProposalAsset`)
- `apps/web/src/hooks/use-design-systems.ts` (the function `useRemoveProposalAsset`)
- `apps/web/src/text.ts` (the keys `assetsTitle` and `removeAsset`)
- `apps/web/tests/design-system-review.test.tsx` (the helpers `proposal`, `view`, `review`, and the test `takes away a font of the proposal and shows the proposal that the Host gives back`)
- `docs/build/refactor/web-react/web-rules.md`
- `apps/web/DESIGN.md`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/web/src/components/design-sample.tsx`
- Change: `apps/web/src/pages/design-systems/design-system-setup.tsx`
- Change: `apps/web/src/api/design-systems.ts`
- Change: `apps/web/src/hooks/use-design-systems.ts`
- Change: `apps/web/src/text.ts`
- Change: each test file in `apps/web/tests/` that has a proposal object with the key `logoPlacementFrom`, or a deck start object with the key `workspaceId`
- Test: `apps/web/tests/design-system-review.test.tsx`

**Interfaces:**
- Uses: `DesignSystemProposal.frame`, `frameFrom`, `frameFile`, `DeckStartView.frame`, `DesignSystemFrameShape` from `@deckagent/host-contracts`. Route `DELETE /api/design-systems/proposals/:requestId/frame`, which gives the `DesignSystemProposalView`
- Produces: `removeProposalFrame(requestId: string)` in the API module, `useRemoveProposalFrame(requestId: string)` in the hooks module, the prop `frame?: readonly DesignSystemFrameShape[]` of `DesignSample`, the prop `onRemoveFrame?: () => void` of `ProposalBody`

**STOP when:** Task protocol only

**Forbidden:** Add CSS to `apps/web/src/styles/`.

## Rules

| Item | Rule |
| --- | --- |
| Sample | `DesignSample` draws the frame as the first child: `<svg data-part="slide-frame" aria-hidden viewBox="0 0 1280 720" preserveAspectRatio="none">` that fills the sample, behind the other children. The shapes are the elements of this rules table: `rect`, `rect` with `rx`, `ellipse`, in px of the 1280 x 720 slide, with `rx = min(width, height) × 0.16667` for `roundRect`. No frame or an empty frame draws no `svg` |
| Review | `ProposalBody` gives `proposal.frame` to `DesignSample`. When the frame is not empty, after the section of the logo and fonts, a section with the heading `text.frameTitle` and one line: `text.frameFromFile(count, file, location)` for `frameFrom: 'file'`, or `text.frameKept(count, proposal.from.name)` for `frameFrom: 'kept'`. When `ProposalBody` gets `onRemoveFrame`, the line has a ghost button with the `X` icon and the label `text.removeFrame`, like the asset rows |
| Texts | `frameTitle: 'Slide frame'`, `frameFromFile: (count: number, file: string, location: string) => \`${count} ${count === 1 ? 'shape' : 'shapes'} from ${file} (${location})\``, `frameKept: (count: number, name: string) => \`${count} ${count === 1 ? 'shape' : 'shapes'} kept from ${name}\``, `removeFrame: 'Remove the slide frame'` |
| Fixtures | In the files of the `Files` block: add `frame: [], frameFrom: null, frameFile: null` after `logoPlacementFile` of each proposal object, and `frame: []` after `brandAssets` of each deck start object |

- [ ] **Step 1: Update the fixtures and add the failing test**

Update the fixtures by the rules table. Then add this test to the end of `apps/web/tests/design-system-review.test.tsx`:

```tsx
it('shows the slide frame on the sample and removes it', async () => {
  const frame = [{ kind: 'ellipse', x: 0.75, y: -0.25, width: 0.5, height: 0.5, fill: '#E8F6F8' }]
  let removed = 0
  server.use(
    http.delete(`${origin}/api/design-systems/proposals/req-1/frame`, () => {
      removed += 1
      return HttpResponse.json(view('proposed', { proposal: proposal() }))
    }),
  )
  const framed = proposal({ frame, frameFrom: 'file', frameFile: { file: 'brand.pptx', location: 'slides' } })
  const { user } = await review(framed, { from: neutral, change: false, chooseStart: false })
  expect(screen.getByRole('heading', { name: 'Slide frame' })).toBeVisible()
  expect(screen.getByText('1 shape from brand.pptx (slides)')).toBeVisible()
  const ellipse = document.querySelector('[data-part="design-sample"] svg[data-part="slide-frame"] ellipse')
  expect(ellipse).toHaveAttribute('fill', '#E8F6F8')
  expect(ellipse).toHaveAttribute('cx', '1280')
  expect(ellipse).toHaveAttribute('ry', '180')
  await user.click(screen.getByRole('button', { name: 'Remove the slide frame' }))
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Slide frame' })).toBeNull())
  expect(removed).toBe(1)
  expect(document.querySelector('svg[data-part="slide-frame"]')).toBeNull()
})
```

Add `FR-096.g, FR-099.j` to the Expected values source line of the top comment.

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 test:web design-system-review`
Expected: FAIL. The output contains `shows the slide frame on the sample and removes it`.

- [ ] **Step 3: Implement the rules table of this task**

- [ ] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web && corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 test:ui-visual && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. `test:web` and `test:ui-visual` have the fail counts of the report of Task 63. Each other command exits with code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
