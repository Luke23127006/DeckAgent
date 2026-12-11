# Task 82: Show and remove the slide layout in the review

Read this file to learn the steps of Task 82, which shows the slide layout in the review and lets the user remove it.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/web/src/pages/design-systems/design-system-setup.tsx` (the function `ProposalBody`, the section `Slide frame`, the use of `useRemoveProposalFrame`)
- `apps/web/src/api/design-systems.ts` (the function `removeProposalFrame`) and `apps/web/src/hooks/use-design-systems.ts` (the function `useRemoveProposalFrame`)
- `apps/web/src/text.ts` (the keys `frameTitle`, `frameFromFile`, `frameKept`, `removeFrame`)
- `apps/web/tests/design-system-review.test.tsx` (the helpers `proposal`, `view`, `review`, and the test `shows the slide frame on the sample and removes it`)
- `apps/web/DESIGN.md`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/web/src/pages/design-systems/design-system-setup.tsx`, `apps/web/src/api/design-systems.ts`, `apps/web/src/hooks/use-design-systems.ts`, `apps/web/src/text.ts`
- Test: `apps/web/tests/design-system-review.test.tsx`

**Interfaces:**
- Uses: `DesignSystemProposal.slideLayout`, `slideLayoutFrom`, `slideLayoutFile` of `@deckagent/host-contracts`. Route `DELETE /api/design-systems/proposals/:requestId/slide-layout`, which gives the `DesignSystemProposalView`.
- Produces: `removeProposalSlideLayout(requestId: string)`, `useRemoveProposalSlideLayout(requestId: string)`, the prop `onRemoveSlideLayout?: () => void` of `ProposalBody`.

**STOP when:** Task protocol only

**Forbidden:** Add CSS to `apps/web/src/styles/`.

## Rules

| Item | Rule |
| --- | --- |
| Section | When `proposal.slideLayout` is not `null`, after the section `Slide frame`: a section with the heading `text.slideLayoutTitle`. The first line is `text.slideLayoutFromFile(file, location)` for `slideLayoutFrom: 'file'`, else `text.slideLayoutKept(proposal.from.name)`, with a ghost button with the `X` icon and the label `text.removeSlideLayout` when `ProposalBody` gets `onRemoveSlideLayout`, like the frame line. Then one list item for each part that the slide layout has, in this order |
| Parts | `margin`: `text.marginLine(margin)`. `titleAlign`: `text.titleAlignLine(titleAlign)`. `cover`: `text.coverLine` with two swatches (`size-3 rounded-full border border-(--line)`, background then text colour). `section`: `text.sectionLine` with the same swatches. Each chrome item: `text.chromeLine(role, corner)` |
| Texts | The keys in the table `Texts`, in `apps/web/src/text.ts` |
| Error | The review shows the error of the removal like the error of the frame removal |

### Texts

| Key | Value |
| --- | --- |
| `slideLayoutTitle` | `'Slide layout'` |
| `slideLayoutFromFile` | `(file: string, location: string) => \`From ${file} (${location})\`` |
| `slideLayoutKept` | `(name: string) => \`Kept from ${name}\`` |
| `marginLine` | `(px: number) => \`Margin ${px} px\`` |
| `titleAlignLine` | `'Titles in the centre'` for `center`, `'Titles on the left'` for `left` |
| `coverLine` | `'Cover slide'` |
| `sectionLine` | `'Section slide'` |
| `chromeLine` | The role name, then ` in the `, then the corner with a space in place of `-`, then ` corner`. The role names are `Page number`, `Deck title` and `Section title` |
| `removeSlideLayout` | `'Remove the slide layout'` |

- [x] **Step 1: Write the failing test**

Add this test to the end of `apps/web/tests/design-system-review.test.tsx`:

```tsx
it('shows the slide layout and removes it', async () => {
  const slideLayout = {
    margin: 58,
    titleAlign: 'left',
    section: { background: '#1D262B', text: '#FFFFFF', align: 'center', frame: false },
    chrome: [{ role: 'page-number', corner: 'bottom-right' }],
  } as const
  let removed = 0
  server.use(
    http.delete(`${origin}/api/design-systems/proposals/req-1/slide-layout`, () => {
      removed += 1
      return HttpResponse.json(view('proposed', { proposal: proposal() }))
    }),
  )
  const laid = proposal({ slideLayout, slideLayoutFrom: 'file', slideLayoutFile: { file: 'brand.pptx', location: 'slides' } })
  const { user } = await review(laid, { from: neutral, change: false, chooseStart: false })
  expect(screen.getByRole('heading', { name: 'Slide layout' })).toBeVisible()
  expect(screen.getByText('From brand.pptx (slides)')).toBeVisible()
  expect(screen.getByText('Margin 58 px')).toBeVisible()
  expect(screen.getByText('Titles on the left')).toBeVisible()
  expect(screen.getByText('Section slide')).toBeVisible()
  expect(screen.getByText('Page number in the bottom right corner')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Remove the slide layout' }))
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Slide layout' })).toBeNull())
  expect(removed).toBe(1)
})
```

Add `FR-096.h` to the Expected values source line of the top comment.

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 test:web design-system-review`
Expected: FAIL. The output contains `shows the slide layout and removes it`.

- [x] **Step 3: Implement the rules table of this task**

- [x] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000 && corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 test:ui-visual && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 72. Each other command exits with code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
