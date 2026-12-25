# Task 143: Show the current file uses

Read this file to show the available image roles and keep the file list current.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (file limits and user selection, BR-017.V15 and FR-170)
- `apps/web/src/pages/design-systems/brand-files.tsx` (`UseSelect` and `BrandFilesArea`)
- `apps/web/src/hooks/use-design-systems.ts` (`BrandFileRow` and `useBrandFiles`)
- `apps/web/src/api/design-systems.ts` (`setupPath` and `setBrandFileUse`)
- `apps/web/src/text.ts` (`designSystemSetupText`)
- `apps/web/tests/design-system-setup.test.tsx` (`fileView`, `mount` and the tooltip test)
- `docs/conventions/code.md` (Browser and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (DeckAgent compatibility and Principles)
- `.agents/skills/asd-ste100/SKILL.md` (Core Rewrite Rules)
- `docs/design/README.md` (Browser), `apps/web/DESIGN.md` (Design system review), `apps/web/PRODUCT.md` (Product Principles)

**Files:**
- Change: `apps/web/src/api/design-systems.ts` (read the file list)
- Change: `apps/web/src/hooks/use-design-systems.ts` (`BrandFileRow` and `useBrandFiles`)
- Change: `apps/web/src/pages/design-systems/brand-files.tsx` (`UseSelect` and `BrandFilesArea`)
- Change: `apps/web/src/text.ts` (`designSystemSetupText`)
- Change: `apps/web/DESIGN.md` (Design system review)
- Test: `apps/web/tests/design-system-setup.test.tsx` (image roles, source and tooltip)

**Interfaces:**
- Uses: `decodeBrandFileList(value: unknown): BrandFileList` from `@deckagent/host-contracts`.
- Uses: `BrandFileView.useSource?: 'words' | 'file' | null`. Copy this field to `BrandFileRow`.
- Produces: `export function readBrandFiles(setupId: string): Promise<BrandFileList>` in the API file.
- Keeps: `useBrandFiles(setupId: string): BrandFiles` and `setUse(key: string, use: BrandFileUse | null): void`.

**STOP when:** Task protocol only.

**Forbidden:** Change the consent default, upload order, reference bytes or visual baselines. This task enables no `todo` tests.

- [x] **Step 1: Write the failing test**

In `apps/web/tests/design-system-setup.test.tsx`, add the two requirements to the header. In `explains optional reference files in a tooltip` set `note` to this literal.

```ts
const note = 'Add up to 10 files. Each file can be up to 20 MiB, including reference images. Logos can be up to 256 KiB. Fonts can be up to 2 MiB.'
```

Append this test to the same file.

```tsx
it('updates automatic roles and offers a large image as a reference only', async () => {
  const user = userEvent.setup()
  const a = fileView('logo.svg', 'bf-one', { read: false, kind: 'image', use: 'logo', useSource: 'file' })
  const b = fileView('other-logo.svg', 'bf-two', { read: false, kind: 'image', useSource: null })
  const c = fileView('screen.png', 'bf-three', { read: false, kind: 'image', byteSize: 262145 })
  const replies = [a, b, c]
  server.use(
    http.post(origin + '/api/design-systems/setups/:setupId/files', () =>
      HttpResponse.json(replies.shift(), { status: 201 })),
    http.get(origin + '/api/design-systems/setups/:setupId/files', ({ params }) =>
      HttpResponse.json({ setupId: params.setupId, files: [{ ...a, use: null, useSource: null }, b, c] })),
  )
  mount({ from: neutral, change: false, chooseStart: false })
  const input = screen.getByLabelText('Choose logos, images or fonts')
  await user.upload(input, new File(['<svg/>'], 'logo.svg'))
  const logo = await screen.findByRole('combobox', { name: 'Use of logo.svg' })
  expect(logo).toHaveDisplayValue('Logo')
  expect(screen.getByText('Automatic')).toBeVisible()
  await user.upload(input, new File(['<svg/>'], 'other-logo.svg'))
  await waitFor(() => expect(logo).toHaveDisplayValue('Not used'))
  await user.upload(input, new File([new Uint8Array(262145)], 'screen.png'))
  const image = await screen.findByRole('combobox', { name: 'Use of screen.png' })
  expect(Array.from(image.querySelectorAll('option'), o => o.textContent)).toEqual(['Style reference', 'Not used'])
  expect(Array.from(logo.querySelectorAll('option'), o => o.textContent)).toContain('Style reference')
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web --pool=threads --maxWorkers=2 design-system-setup.test.tsx -t 'updates automatic roles|explains optional reference files'`

Expected: FAIL. Exit code 1. Both named tests fail on the old list.

- [x] **Step 3: Synchronize file roles after each change**

Use `apiJson` with `GET` at `setupPath(setupId) + '/files'` and `decodeBrandFileList`.
Use the current queue for uploads, selections and removal. Count pending jobs in `uploading` until each response takes effect.
Keep the file key, order and local failures. Apply each returned list by `fileId` to existing ready rows only.
Refresh `use` and `useSource` together. Never create a row from the list.

| Signal | Action |
| --- | --- |
| A ready upload has another ready file of the same image or font kind | Read the current list after the upload. |
| Another upload completes | Apply only its returned view. |
| A deletion succeeds | Remove that key. Apply the returned list. |
| A selection succeeds | Apply the returned list. |
| A refresh, selection or deletion fails | Keep the last values. Show `errorText[designSystemsError(error)]` on that row. |
| No row matches | Keep the current file list. |

Use `readonly actionError?: ClientErrorCode | null` on `BrandFileRow`. Clear it after a successful list update.
Block submission through `uploading` while a refresh runs. Keep removal available after an error.

- [x] **Step 4: Show the available roles**

Use `row.byteSize`. Show Logo only through 262144 bytes. Show Style reference for every ready image, including SVG.
Keep Not used last and keep both font choices. Add `automaticUse: 'Automatic'` to `designSystemSetupText`.
Show that label beside a non-null use with `useSource === 'file'`. Use `text-xs text-muted-foreground`.
Use the exact tooltip literal from Step 1 for `brandFilesNote`.
Append this sentence to Design system review in `apps/web/DESIGN.md`.

`Label automatic file uses and keep the role selector available for each ready image or font.`

- [x] **Step 5: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web --pool=threads --maxWorkers=2 design-system-setup.test.tsx`

Expected: PASS. Exit code 0.

Run: `corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 build && export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 test:ui-visual`

Expected: exit code 0.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`

Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
