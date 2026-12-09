# Task 37: Add the brand file data to the Browser

Read this file to add the API calls, the error codes and the hook `useBrandFiles` for the brand files of a setup (Task 37).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `docs/build/refactor/web-react/web-rules.md`
- `apps/web/src/api/design-systems.ts`
- `apps/web/src/api/drafts.ts` (the function `uploadAttachment`)
- `apps/web/src/api/client.ts` (the constant `CLIENT_ERROR_CODES`)
- `apps/web/src/hooks/use-design-systems.ts`
- `apps/web/src/text.ts` (the constant `errorText`)
- `apps/web/tests/design-system-setup.test.tsx` (the helpers at the top of the file)

**Files:**
- Change: `apps/web/src/api/client.ts`
- Change: `apps/web/src/api/design-systems.ts`
- Change: `apps/web/src/hooks/use-design-systems.ts`
- Change: `apps/web/src/text.ts` (the constant `errorText`)
- Test: `apps/web/tests/brand-files.test.tsx` (create)
- Test: each file of `apps/web/tests/` that has a design system proposal (find them in Step 1)

**Interfaces:**
- Uses: `BrandFileView`, `BrandFileList`, `decodeBrandFileView`, `decodeBrandFileList` of `@deckagent/host-contracts` (Task 33), the Host routes of Task 35.
- Produces in `api/design-systems.ts`:

```ts
export function uploadBrandFile(setupId: string, file: File): Promise<BrandFileView>
export function removeBrandFile(setupId: string, fileId: string): Promise<BrandFileList>
export function clearBrandFiles(setupId: string): Promise<BrandFileList>
```

`uploadBrandFile` posts a `FormData` with `expectedRevision` `'0'` first and then `file`. The three functions use the paths `/api/design-systems/setups/<setupId>/files`, `.../files/<fileId>` (`DELETE`) and `/api/design-systems/setups/<setupId>` (`DELETE`), each segment with `encodeURIComponent`.

- Produces in `hooks/use-design-systems.ts`:

```ts
export interface BrandFileRow {
  readonly key: string
  readonly name: string
  readonly byteSize: number
  readonly state: 'uploading' | 'ready' | 'rejected' | 'failed'
  readonly code: string | null
  readonly fileId: string | null
  readonly read: boolean
}
export interface BrandFiles {
  readonly rows: readonly BrandFileRow[]
  readonly uploading: boolean
  readonly readable: boolean
  add(files: readonly File[]): void
  remove(key: string): void
  discard(): void
}
export function useBrandFiles(setupId: string): BrandFiles
```

- Adds the codes `BRAND_FILE_COUNT_EXCEEDED`, `BRAND_FILE_NOT_FOUND` and `DESIGN_RULES_EMPTY` to `CLIENT_ERROR_CODES`, and these texts to `errorText`. `BRAND_FILE_COUNT_EXCEEDED` has `A setup takes up to 10 files. Remove a file first.` `BRAND_FILE_NOT_FOUND` has `The file is no longer there.` `DESIGN_RULES_EMPTY` has `Write brand rules or add a file that DeckAgent can read.`

Rules of `useBrandFiles`:

| Case | Result |
| --- | --- |
| `add` with files | One new row for each file, in the order of the files. The uploads of one call run one after the other |
| A new file, and 10 rows have the state `uploading`, `ready` or `rejected` | The row is `failed` with the code `BRAND_FILE_COUNT_EXCEEDED`. No request |
| A file with `size` over `20 * 1024 * 1024` | The row is `failed` with the code `ATTACHMENT_TOO_LARGE`. No request |
| Other file | The row is `uploading`. On success the row takes `state`, `fileId`, `read` and `code: rejectionCode` of the view. On an error the row is `failed` with `designSystemsError(error)` |
| `uploading` | `true` while a row has the state `uploading` |
| `readable` | `true` when a row has the state `ready` and `read: true` |
| `remove(key)` of a row with a `fileId` | Send the delete. On success drop the row. On an error keep the row |
| `remove(key)` of a row with no `fileId` and the state `failed` | Drop the row. No request |
| `remove(key)` of a row that is `uploading` | No change |
| `discard()` | When one upload succeeded in this hook, send `clearBrandFiles(setupId)` and ignore its result. Else no request. It changes no row |

**STOP when:** Task protocol, and also: `corepack pnpm@11.28.5 test:web` gives an exit code that is not 0 in Step 4.

**Forbidden:** Do not change `apps/web/src/pages/` or `apps/web/src/components/`. Do not add a library.

- [x] **Step 1: Update the fixtures and write the failing tests**

Run: `git grep -n -E "notUsed|sources:" -- apps/web/tests`

In each design system proposal of the results: add `fileSources: {}`, add `ruleSources` with one `null` for each item of `rules`, and add `from: null` to each `notUsed` item of kind `other`.

Create `apps/web/tests/brand-files.test.tsx` with the comment block of the other test files (the behavior, `Vitest and jsdom, MSW replaces the Host HTTP boundary`, the command `corepack pnpm@11.28.5 test:web`, the source `docs/UCs/design-systems.md (BR-017.V3, BR-017.V4, BR-017.V5)`). Use `renderHook` of `@testing-library/react` and the MSW server setup of `design-system-setup.test.tsx`. Write these tests:

- `adds files one after the other and shows the state of each file`: upload `a.md` (answer `ready`, `read: true`) and `b.png` (answer `ready`, `read: false`) and `c.exe` (answer `rejected`, `ATTACHMENT_TYPE_UNSUPPORTED`). Expected rows, in order: `ready/read true`, `ready/read false`, `rejected/ATTACHMENT_TYPE_UNSUPPORTED`. `readable` is `true`. `uploading` is `false` at the end.
- `fails a file over 20 MiB and an 11th file in the Browser without a request`: a `File` with `size` set by `Object.defineProperty` to `20 * 1024 * 1024 + 1`: the row is `failed/ATTACHMENT_TOO_LARGE`. Add 10 small files that MSW accepts, then an 11th: `failed/BRAND_FILE_COUNT_EXCEEDED`, and MSW saw 10 requests.
- `keeps a row when the Host refuses an upload`: MSW answers 409 `BRAND_FILE_COUNT_EXCEEDED`: the row is `failed` with that code.
- `removes a file and keeps the row when the delete fails`: success drops the row. A 500 answer keeps the row.
- `sends the delete of the setup only after an upload that succeeded`: `discard()` with no upload sends no request. After one upload, `discard()` sends one `DELETE /api/design-systems/setups/setup-1`.

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/brand-files.test.tsx`
Expected: FAIL. The output contains `useBrandFiles`.

- [x] **Step 3: Implement the API calls, the codes and the hook**

Write the three functions with `apiJson` and the decoders. Keep each state of the hook in React state and each running upload in a `useRef`. Do not use a query for the rows.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web`
Expected: PASS. Exit code 0. The test `AppRoutes renders shell routes and shows missing chat notice` is flaky. If only this test fails and it passes alone, write it in the report and run the full command one more time.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
