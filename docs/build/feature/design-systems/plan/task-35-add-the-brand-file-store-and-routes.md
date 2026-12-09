# Task 35: Add the brand file store and routes

Read this file to add the store of brand files and the four Host routes of the files of a setup (Task 35).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `apps/host/src/http/multipart.ts` (the function `receiveAttachment` and the interface `AttachmentUploadTarget`)
- `apps/host/src/modules/design-systems/design-systems.routes.ts`
- `apps/host/src/modules/design-systems/design-systems.errors.ts`
- `apps/host/src/modules/design-systems/index.ts`
- `apps/host/src/tools/sources/attachment.types.ts` (the types `AttachmentParseInput`, `ParsedAttachment`, `AttachmentLocation`)
- `apps/host/src/server.ts` (the call `createDesignSystemRoutes` and the list of shutdown functions that has `() => runtime?.inputs.close()`)
- `e2e/design-system-reading.test.mjs` (the function `setup`)

**Files:**
- Create: `apps/host/src/modules/design-systems/brand-files.store.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.errors.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.routes.ts`
- Change: `apps/host/src/modules/design-systems/index.ts`
- Change: `apps/host/src/server.ts`
- Change: `package.json` (the script `test:design-systems`: add the two test files below at the end of the list)
- Test: `apps/host/tests/design-system-files.test.mjs`
- Test: `e2e/design-system-files.test.mjs`

**Interfaces:**
- Uses: `AttachmentParseInput`, `ParsedAttachment` (`apps/host/src/tools/sources/attachment.types.ts`), `BrandFileView`, `BrandFileList` (`@deckagent/host-contracts`, Task 33).
- Produces in `brand-files.store.ts`:

```ts
export interface BrandFileParser {
  parse(input: AttachmentParseInput): Promise<ParsedAttachment>
}
export interface BrandTextFile {
  readonly name: string
  readonly parts: readonly { readonly label: string; readonly text: string }[]
}
export class BrandFileStore {
  readonly maxBytes: number
  constructor(parser: BrandFileParser)
  upload(input: {
    readonly sessionId: string
    readonly name: string
    readonly expectedRevision: number
    readonly bytes: AsyncIterable<Uint8Array>
    readonly signal: AbortSignal
    readonly complete?: Promise<void>
  }): Promise<BrandFileView>
  list(setupId: string): BrandFileList
  remove(setupId: string, fileId: string): BrandFileList
  clear(setupId: string): BrandFileList
  readFiles(setupId: string): readonly BrandTextFile[]
}
```

- `sessionId` of `upload` is the setup ID. `expectedRevision` has no use.
- Produces in `design-systems.errors.ts`: the codes `BRAND_FILE_COUNT_EXCEEDED` (409), `BRAND_FILE_NOT_FOUND` (404) and `DESIGN_RULES_EMPTY` (400).
- Produces in `index.ts`: the export `BrandFileStore` and the types `BrandFileParser`, `BrandTextFile`.
- Produces the routes: `POST /api/design-systems/setups/:setupId/files`, `GET /api/design-systems/setups/:setupId/files`, `DELETE /api/design-systems/setups/:setupId/files/:fileId` and `DELETE /api/design-systems/setups/:setupId`. The signature becomes `createDesignSystemRoutes(designSystems: DesignSystemService, proposals: DesignSystemProposals, files: BrandFileStore): Router`.

Rules of `BrandFileStore`:

| Case | Result |
| --- | --- |
| `maxBytes` | `20 * 1024 * 1024` |
| The setup has 10 files (a rejected file counts) when `upload` starts, or when it stores | Throw `DesignSystemError('BRAND_FILE_COUNT_EXCEEDED')`. No record |
| The extension (the text after the last `.`, in lower case) is `txt`, `md`, `pdf`, `docx`, `pptx` or `zip` | Collect the bytes, call `parser.parse({ name, bytes, signal })`. At least 1 part of `type: 'text'`: `state: 'ready'`, `read: true`, `rejectionCode: null`. No text part, or the parser throws an error that is not an abort: `state: 'rejected'`, `read: false`, `rejectionCode: 'ATTACHMENT_UNREADABLE'`. The parser throws `SourceError` with code `PARSING_LIMIT_EXCEEDED`: that code is the `rejectionCode`. The signal aborts: rethrow the error |
| The extension is `png`, `jpg`, `jpeg`, `svg`, `ttf`, `otf` or `woff2` | Read and drop the bytes. `state: 'ready'`, `read: false`, `rejectionCode: null` |
| Another extension, or no extension | Read and drop the bytes. `state: 'rejected'`, `read: false`, `rejectionCode: 'ATTACHMENT_TYPE_UNSUPPORTED'` |
| `await input.complete` fails, or the signal aborts before the store | Throw the error. No record |
| `name` of the record | Each control character (U+0000 to U+001F, and U+007F) of the file name becomes `_`. Trim the name and cut it to 255 characters. An empty name becomes `file` |
| `fileId` | `bf-` followed by `crypto.randomUUID()` |
| `remove` with a `fileId` that the setup does not have | Throw `DesignSystemError('BRAND_FILE_NOT_FOUND')` |
| `list` of a setup that the store does not have | `{ setupId, files: [] }`. It does not create the setup |
| The store has 8 setups and `upload` stores a file of a ninth setup | Delete the setup with the oldest change first |
| Label of a part of `readFiles` | Location `page`: `p. N`. Location `slide`: `slide N`. Location `lines`: `lines A-B` (`A` is `start ?? 1`, `B` is `end ?? A`). When the location has `entry`, add ` (ENTRY)` |

**STOP when:** Task protocol, and also: `corepack pnpm@11.28.5 build` gives an exit code that is not 0.

**Forbidden:** Do not change `apps/web/`, `packages/` or `apps/host/src/http/`. Do not store the bytes of a file.

- [x] **Step 1: Write the failing tests**

In `apps/host/tests/design-system-files.test.mjs`, start with the comment block of the other test files of `apps/host/tests/` (the checked behavior, the environment `the built lib and a fake parser`, the command `corepack pnpm@11.28.5 build && node --test apps/host/tests/design-system-files.test.mjs`, the source `docs/UCs/design-systems.md (BR-017.V3, BR-017.V4, BR-017.V5, FR-099.e)`). Import `BrandFileStore` from `../lib/types/modules/design-systems/index.js`. Use the fake parser `{ parse: async ({ name }) => parsers[name]() }` and write these tests with the names:

- `A setup keeps at most 10 files, refuses a type and shows a rejected file`: upload `a\nb.md` (a text part), `b.png`, `c.exe`. Check that the name of the first view is `a_b.md`. Check the three views (`ready/read true`, `ready/read false`, `rejected/ATTACHMENT_TYPE_UNSUPPORTED`). Upload 7 more files, then check that the 11th upload throws an error with `code` `BRAND_FILE_COUNT_EXCEEDED` and that `list` still has 10 files.
- `A readable file with no text and a file that the parser cannot read are rejected`: the fake parser gives only an image part for `scan.pdf`, throws `Error` for `broken.docx` and throws `SourceError`-like `{ code: 'PARSING_LIMIT_EXCEEDED' }` for `huge.zip`. Expected codes: `ATTACHMENT_UNREADABLE`, `ATTACHMENT_UNREADABLE`, `PARSING_LIMIT_EXCEEDED`.
- `A remove deletes one file, a clear deletes the setup and the ninth setup replaces the oldest`.
- `The text of a read file has a label for each part`: parts with a page 3, a slide 2, lines 4 to 6 and lines 1 to 2 with the entry `notes.md`. Expected labels: `p. 3`, `slide 2`, `lines 4-6`, `lines 1-2 (notes.md)`.

In `e2e/design-system-files.test.mjs`, use `startApp` and `setup` as `e2e/design-system-reading.test.mjs` does. Upload with `fetch(`${f.app.origin}/api/design-systems/setups/setup-1/files`, { method: 'POST', headers: { authorization: `Bearer ${f.app.token}` }, body })`. `body` is a `FormData` with `expectedRevision` `'0'` first and then `file`. Write the test `The files routes upload, list and remove files, refuse the 11th file and a file over 20 MiB`:

- Upload `brand.md` (text `Accent is #F26B1D.`): status 201 and `state: 'ready'`, `read: true`.
- Upload `logo.svg`: 201, `read: false`. Upload `run.exe`: 201, `state: 'rejected'`.
- `GET` the list: 3 files in the upload order. `DELETE` the `fileId` of `logo.svg`: 200 and 2 files. `DELETE` an unknown `fileId`: 404 with `error.code` `BRAND_FILE_NOT_FOUND`.
- Upload 8 more `.md` files (10 files). The next upload: 409 with `BRAND_FILE_COUNT_EXCEEDED`.
- `DELETE /api/design-systems/setups/setup-1`: 200 and `files: []`.
- Upload `big.txt` with `new Uint8Array(20 * 1024 * 1024 + 1)`: 413 with `ATTACHMENT_TOO_LARGE`.

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/design-system-files.test.mjs e2e/design-system-files.test.mjs`
Expected: FAIL. The output contains `BrandFileStore`.

- [x] **Step 3: Implement the store, the errors and the routes**

Write `BrandFileStore` by the rules above. Add the three codes to `DesignSystemErrorCode` and to `designSystemStatus`. In `design-systems.routes.ts`, `POST` uses `receiveAttachment(req, param(req, 'setupId'), files)` and `json(res, 201, view)`. The routes use `params({ setupId: WORD_ID })` and `params({ setupId: WORD_ID, fileId: WORD_ID })`. A route file must not import a store file, so `design-systems.routes.ts` declares the interface `BrandFileOperations` (it extends `AttachmentUploadTarget` and has `upload`, `list`, `remove`, `clear`) for its third argument. The store file name ends with `.store.ts`, because the class name ends with `Store`. In `server.ts`, add the fields `brandParser: AttachmentParser` and `brandFiles: BrandFileStore` to `RuntimeLayer`, create them in `createRuntimeLayer`, pass `runtime.brandFiles` as the third argument of `createDesignSystemRoutes`, and add `() => runtime?.brandParser.close()` to the shutdown functions.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/design-system-files.test.mjs e2e/design-system-files.test.mjs`
Expected: PASS. The output contains `ℹ fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. In the report, write the sentence `the e2e tests of the readings fail until Task 36` under `What the commands do not prove`.
