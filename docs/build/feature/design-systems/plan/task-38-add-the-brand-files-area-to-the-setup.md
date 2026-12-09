# Task 38: Add the brand files area to the setup

Read this file to add the area Brand files to the step Brand rules and to read brand rules with files only (Task 38).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `apps/web/DESIGN.md`
- `docs/build/refactor/web-react/web-rules.md`
- `apps/web/src/pages/design-systems/design-system-setup.tsx` (the function `DesignSystemSetup`)
- `apps/web/src/pages/design-systems/info-tip.tsx`
- `apps/web/src/components/attachment-draft.tsx` (the rows of the files)
- `apps/web/src/text.ts` (the constants `designSystemSetupText` and `attachmentText`)
- `apps/web/src/hooks/use-design-systems.ts` (the hook `useBrandFiles`)
- `apps/web/tests/design-system-setup.test.tsx`
- Prototype image `docs/design/prototypes/design-systems/png/D-brand-rules.png`

**Files:**
- Create: `apps/web/src/pages/design-systems/brand-files.tsx`
- Change: `apps/web/src/pages/design-systems/design-system-setup.tsx`
- Change: `apps/web/src/text.ts` (the constant `designSystemSetupText`)
- Test: `apps/web/tests/design-system-setup.test.tsx`

**Interfaces:**
- Uses: `useBrandFiles(setupId): BrandFiles`, `BrandFileRow` (`hooks/use-design-systems.ts`, Task 37), `attachmentText.size(bytes)`, `errorText`, `proposalError(code)`, `InfoTip`, `Button`.
- Produces in `brand-files.tsx`: `export function BrandFilesArea(props: { readonly files: BrandFiles }): JSX.Element`.
- Adds to `designSystemSetupText`: `brandFiles: 'Brand files'`, `brandFilesNote: 'Optional. DeckAgent reads the text of TXT, MD, PDF, DOCX, PPTX and ZIP files. It accepts PNG, JPG, SVG, TTF, OTF and WOFF2 files, but it does not read or save them in this version. A setup takes up to 10 files of up to 20 MiB each.'`, `dropFiles: 'Drop files here'`, `browse: 'Browse files'`, `chooseFiles: 'Choose brand files'`, `filesLabel: 'Brand files that you added'`, `fileAdding: 'Adding'`, `fileReady: 'Ready'`, `fileNotRead: 'Ready. DeckAgent does not read this type in this version.'`, `removeFile: (name: string) => 'Remove ' + name`. The array `readsItems` gets a third item `'Text of brand files: TXT, MD, PDF, DOCX, PPTX, ZIP'`.

Rules of the area:

| Part | Behavior |
| --- | --- |
| Title | `h3` with `text.brandFiles` and `<InfoTip text={text.brandFilesNote} />` beside it. The area shows no other helper text |
| Drop zone | A `div` with the class of the panel of the page, the text `text.dropFiles` and a `Button` `text.browse`. `onDragOver` calls `preventDefault`. `onDrop` calls `preventDefault` and `files.add(Array.from(event.dataTransfer.files))`. The `Button` calls `click()` on a hidden `input type="file"` with `multiple`, `className="sr-only"`, `aria-label={text.chooseFiles}`, `tabIndex={-1}` and `accept=".txt,.md,.pdf,.docx,.pptx,.zip,.png,.jpg,.jpeg,.svg,.ttf,.otf,.woff2"`. `onChange` calls `files.add(Array.from(input.files ?? []))` and sets `input.value` to `''` |
| List | A `ul` with `aria-label={text.filesLabel}` and `aria-live="polite"`. It shows no `ul` when `rows` is empty. One `li` for each row |
| Row | Five parts. The icon: `FileText` for a ready file with `read: true`, `Image` for a ready file with `read: false`, `LoaderCircle` for `uploading`, `TriangleAlert` for `rejected` and `failed`. The name with the class `wrap-anywhere`. The size `attachmentText.size(byteSize)`. The state text. The remove `Button` with the icon `X`, `variant="ghost"` and `aria-label={text.removeFile(name)}`. Its attribute `disabled` is on while the row is `uploading` |
| State text | `uploading`: `text.fileAdding`. `ready` with `read: true`: `text.fileReady`. `ready` with `read: false`: `text.fileNotRead`. `rejected` and `failed`: `errorText[proposalError(code)]` |

Changes in `DesignSystemSetup`:

| Part | Change |
| --- | --- |
| State | `const files = useBrandFiles(setupId)` |
| Area | `<BrandFilesArea files={files} />` under the textarea, in the same column |
| Button `Read brand rules` | `disabled` when `(!words.trim() && !files.readable) \|\| files.uploading \|\| !selection \|\| options.length === 0 \|\| reading.isPending` |
| Leave | `const done = () => { files.discard(); props.onDone() }`. `cancel` uses `done` in place of `props.onDone` in both branches (`onSettled: done` and the direct call). `SaveStep` gets `onDone={done}` |

**STOP when:** Task protocol, and also: `check:ui-style` in Step 4 fails because of a color literal, a backdrop filter or a new CSS file.

**Forbidden:** Do not change `apps/web/src/hooks/`, `apps/web/src/api/` or `apps/web/src/styles/`. Do not use a raw `<button>`.

- [x] **Step 1: Write the failing tests**

In `design-system-setup.test.tsx`, add the handlers `http.post(`${origin}/api/design-systems/setups/:setupId/files`, ...)` that answer 201 with a `BrandFileView` from the name of the uploaded file: `brand.md` is `ready` and `read: true`, `logo.svg` is `ready` and `read: false`, `run.exe` is `rejected` with `ATTACHMENT_TYPE_UNSUPPORTED`. Use `userEvent.setup({ applyAccept: false })` in these tests, because `run.exe` is not in `accept`. Add these tests:

- `adds a brand file and reads with the file and no words`: the button `Read brand rules` is off. Upload `brand.md` through the field `Choose brand files`. Expected: a row with `brand.md` and `Ready` shows. The button is on. A click sends a POST to `/api/design-systems/proposals`. Its body has `words: ''` and the `setupId` of the upload.
- `shows a file that DeckAgent does not read and a rejected file, and removes a file`: upload `logo.svg` and `run.exe`. Expected: the row of `logo.svg` has the text `Ready. DeckAgent does not read this type in this version.` The row of `run.exe` has `This file format is not supported`. The button `Read brand rules` stays off with no words. A click on `Remove run.exe` sends `DELETE .../files/<fileId>` and the row goes.
- `sends the delete of the setup when the user cancels after an upload`: upload `brand.md`, click `Cancel`. Expected: one `DELETE /api/design-systems/setups/<setupId>` and one call of `onDone`.
- `shows the title Brand files with a tooltip and no helper paragraph`: `screen.getByRole('img', { name: <the text brandFilesNote> })` exists.

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/design-system-setup.test.tsx`
Expected: FAIL. The output contains `Choose brand files`.

- [x] **Step 3: Implement the area and the changes**

Write `BrandFilesArea` and the changes by the tables above.

- [x] **Step 4: Run the checks**

Run: `corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web && corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check`
Expected: exit code 0. The test `AppRoutes renders shell routes and shows missing chat notice` is flaky. If only this test fails and it passes alone, write it in the report and run `test:web` one more time.

Run: `corepack pnpm@11.28.5 test:ui-visual`
Expected: exit code 0. If the command cannot start the browser, write the output in the report and do not mark the step as passed.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
