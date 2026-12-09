# Task 47: Show the uses and the assets in the setup

Read this file to show the uses and the assets in the setup and to run the Revision 6 checks (Task 47).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `apps/web/DESIGN.md`
- `apps/web/src/pages/design-systems/brand-files.tsx`
- `apps/web/src/pages/design-systems/design-system-setup.tsx` (the function `ProposalBody` and the `select` of `Read with`)
- `apps/web/src/pages/design-systems/design-systems-page.tsx` (the function `DesignSystemCard`)
- `apps/web/src/components/deck-design-picker.tsx` (the use of `DesignSample`)
- `apps/web/src/text.ts` (the constant `designSystemSetupText`)
- `apps/web/tests/design-system-setup.test.tsx` (the helpers `fileView`, `uploadAnswers`, `answerUploads` and the last four tests)
- `apps/web/tests/design-system-review.test.tsx` (the helpers `review` and `proposal`)

**Files:**
- Change: `apps/web/src/pages/design-systems/brand-files.tsx`
- Change: `apps/web/src/pages/design-systems/design-system-setup.tsx`
- Change: `apps/web/src/pages/design-systems/design-systems-page.tsx`
- Change: `apps/web/src/components/deck-design-picker.tsx`
- Change: `apps/web/src/text.ts`
- Test: `apps/web/tests/design-system-setup.test.tsx`
- Test: `apps/web/tests/design-system-review.test.tsx`

**Interfaces:**
- Uses (Task 46): `BrandFileRow.kind`, `BrandFileRow.use`, `BrandFiles.setUse(key, use)`, the prop `assets` of `DesignSample`.
- Adds to `designSystemSetupText`: `useOf: (name: string) => 'Use of ' + name`, `useNone: 'Not used'`, `useLogo: 'Logo'`, `useHeading: 'Heading font'`, `useBody: 'Body font'`, `assetsTitle: 'Logo and fonts'`, `assetLine: (use: string, name: string) => use + ' · ' + name`.
- Changes `brandFilesNote` to `'Optional. DeckAgent reads the text of TXT, MD, PDF, DOCX, PPTX and ZIP files. Choose a use for each PNG, JPG, SVG, TTF, OTF or WOFF2 file: the logo, the heading font or the body font. A setup takes up to 10 files of up to 20 MiB each. A logo or font file can be up to 2 MiB.'`. Deletes `fileNotRead`.

Rules:

| Part | Behavior |
| --- | --- |
| Row of a `ready` file of kind `image` | The state text `text.fileReady`, then a `select` with the accessible name `text.useOf(name)`, the class of the `select` of `Read with`, and the options `logo` (`text.useLogo`) and the empty value (`text.useNone`) |
| Row of a `ready` file of kind `font` | The same, with the options `font.heading` (`text.useHeading`), `font.body` (`text.useBody`) and the empty value |
| Change of the `select` | `files.setUse(row.key, value === '' ? null : value)` |
| Row of another file | As in Revision 5, with no `select` |
| `ProposalBody` | `DesignSample` gets `assets={proposal.brandAssets}`. When `brandAssets` is not empty, a section under the rules in words has the heading `text.assetsTitle` and one list item for each asset: `text.assetLine(label, asset.name)`. The label is `text.useLogo` for the logo, `text.useHeading` for `font.heading` and `text.useBody` for `font.body` |
| Button `Read brand rules` | It is on when the words are not empty, or a file has `read: true`, or a `ready` file has a use, and no upload runs (FR-099.d) |
| Library card and picker row | `DesignSample` gets `assets={item.brandAssets}` |

**STOP when:** Task protocol, and also: `check:ui-style` fails because of a color literal, a backdrop filter or a new CSS file.

**Forbidden:** Do not change `apps/web/src/hooks/` or `apps/web/src/api/`. Do not add a new component file.

- [x] **Step 1: Write the failing tests**

In `design-system-setup.test.tsx`, add `'Head.ttf': fileView('Head.ttf', 'bf-head', { kind: 'font', use: 'font.heading' })` to `uploadAnswers`. Change the test `shows a file that DeckAgent does not read and a rejected file, and removes a file`: in place of the expectation of the text `Ready. DeckAgent does not read this type in this version.`, expect `screen.getByRole('combobox', { name: 'Use of logo.svg' })` to show the value `Logo`. Change the expected `note` of the test `shows the title Brand files with a tooltip and no helper paragraph` to the new `brandFilesNote`. Add this test:

```tsx
it('sets the use of a font file from its row', async () => {
  const user = userEvent.setup()
  answerUploads(['Head.ttf'])
  const bodies: unknown[] = []
  server.use(
    http.put(`${origin}/api/design-systems/setups/:setupId/files/bf-head/use`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({
        setupId: 'setup-1',
        files: [fileView('Head.ttf', 'bf-head', { kind: 'font', use: 'font.body' })],
      })
    }),
  )
  mount({ from: neutral, change: false, chooseStart: false })
  await user.upload(screen.getByLabelText('Choose brand files'), new File(['abc'], 'Head.ttf'))
  const use = await screen.findByRole('combobox', { name: 'Use of Head.ttf' })
  expect(use).toHaveDisplayValue('Heading font')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Read brand rules' })).toBeEnabled())
  await user.selectOptions(use, 'Body font')
  await waitFor(() => expect(use).toHaveDisplayValue('Body font'))
  expect(bodies).toEqual([{ use: 'font.body' }])
})
```

In `design-system-review.test.tsx`, add this test:

```tsx
it('lists the logo and the fonts of the proposal', async () => {
  server.use(
    http.get(`${origin}/api/design-systems/assets/:assetId`, () =>
      new HttpResponse(new Uint8Array([1]), { headers: { 'content-type': 'font/ttf' } }),
    ),
  )
  vi.stubGlobal('FontFace', class {})
  Object.defineProperty(document, 'fonts', { configurable: true, value: { add: vi.fn() } })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:logo', revokeObjectURL: vi.fn() }))
  const brandAssets = [
    { id: `ba-${'f'.repeat(64)}`, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null },
    { id: `ba-${'a'.repeat(64)}`, kind: 'font', name: 'Head.ttf', mediaType: 'font/ttf', role: 'font.heading' },
  ]
  await review(proposal({ brandAssets }), { from: neutral, change: false, chooseStart: false }, vi.fn())
  expect(screen.getByRole('heading', { name: 'Logo and fonts' })).toBeVisible()
  expect(screen.getByText('Logo · logo.png')).toBeVisible()
  expect(screen.getByText('Heading font · Head.ttf')).toBeVisible()
})
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/design-system-setup.test.tsx tests/design-system-review.test.tsx`
Expected: FAIL. The output contains `Use of` or `Logo and fonts`.

- [x] **Step 3: Implement the changes**

Change the files by the Interfaces and the rules above.

- [x] **Step 4: Run the checks**

Run: `corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 check:docs`
Expected: exit code 0. When only tests with `Test timed out in 5000ms` fail in `test:web`, run it one more time and write both results.

Run: `corepack pnpm@11.28.5 test:ui-visual`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 test:deck-review && corepack pnpm@11.28.5 test:generation-publication && corepack pnpm@11.28.5 test:layouts && corepack pnpm@11.28.5 test:direct-edit`
Expected: the fail counts of the table of the report of Task 40.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. In the report, write the table `Revision 6 checks` with the columns `Check` and `Result`. Use these rows. The setup checks and keeps logo and font files (test of Task 43). A save keeps the assets, and the bytes stay after a delete (test of Task 44). A slide embeds its font, and the renderer measures with it (tests of Task 45). The user chooses a use, and the review lists the assets (tests of this task).
