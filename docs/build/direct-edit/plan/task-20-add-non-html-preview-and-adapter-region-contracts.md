# Task 20: Add non-HTML preview and adapter region contracts

Read this file to learn the steps of Task 20, which extends `FormatAdapter`, `FormatContext`, and `BuiltArtifact` for non-HTML preview payloads and adapter regions.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/document/src/contracts.ts` (`FormatContext`, `BuiltArtifact`, `FormatAdapter`)
- `packages/presentation/document/src/index.ts` (the functions `decodeEditableRegions` and `decodeLayoutWarnings`)
- `packages/presentation/document/tests/slide-edit.test.mjs`
- `.agents/skills/tdd/SKILL.md`
- `.agents/skills/codebase-design/SKILL.md`

**Files:**
- Change: `packages/presentation/document/src/contracts.ts` (`FormatContext`, `BuiltArtifact`, `FormatReadPreviewInput`, `FormatAdapter`)
- Change: `packages/presentation/document/src/index.ts` (`decodeSlidePreviewPayload`, type export `FormatReadPreviewInput`)
- Test: `packages/presentation/document/tests/slide-edit.test.mjs`

**Interfaces:**
- Produces in `@deckagent/presentation-document`:
  - `FormatContext.editMode?: 'strict' | 'user-edit'`
  - `BuiltArtifact.previewPayload?: SlidePreviewPayload`
  - `BuiltArtifact.regions?: readonly EditableRegion[]`
  - `BuiltArtifact.layoutWarnings?: readonly LayoutWarning[]`
  - `export interface FormatReadPreviewInput { readonly bytes: Uint8Array; readonly assets: readonly FormatAsset[]; readonly design: DesignSnapshot; readonly document?: SlideDocument }`
  - `FormatAdapter.readPreview?(input: FormatReadPreviewInput): SlidePreviewPayload`
  - `export function decodeSlidePreviewPayload(value: unknown): SlidePreviewPayload`

**STOP when:** Task protocol only.

**Forbidden:**
- Do not change `BuiltArtifact.preview?: string` or `FormatAdapter.read`. Existing HTML callers depend on those signatures.

- [ ] **Step 1: Add failing tests for `decodeSlidePreviewPayload`**

Append this test to `packages/presentation/document/tests/slide-edit.test.mjs` and import `decodeSlidePreviewPayload` from `../lib/index.js`:

```js
test('decodes valid html and image SlidePreviewPayload values and rejects unsafe data URLs', () => {
  const htmlPayload = decodeSlidePreviewPayload({ kind: 'html', html: '<h1>Slide</h1>' })
  assert.deepEqual(htmlPayload, { kind: 'html', html: '<h1>Slide</h1>' })

  const svgDataUrl = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')}`
  const svgPayload = decodeSlidePreviewPayload({
    kind: 'image',
    mediaType: 'image/svg+xml',
    dataUrl: svgDataUrl,
  })
  assert.deepEqual(svgPayload, {
    kind: 'image',
    mediaType: 'image/svg+xml',
    dataUrl: svgDataUrl,
  })

  const pngPayload = decodeSlidePreviewPayload({
    kind: 'image',
    mediaType: 'image/png',
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  })
  assert.equal(pngPayload.kind, 'image')

  assert.throws(
    () =>
      decodeSlidePreviewPayload({
        kind: 'image',
        mediaType: 'image/svg+xml',
        dataUrl: 'https://example.com/slide.svg',
      }),
    error => error?.code === 'ARTIFACT_PREVIEW_INVALID',
  )
  assert.throws(
    () =>
      decodeSlidePreviewPayload({
        kind: 'image',
        mediaType: 'image/svg+xml',
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      }),
    error => error?.code === 'ARTIFACT_PREVIEW_INVALID',
  )
  assert.throws(
    () => decodeSlidePreviewPayload({ kind: 'html', html: '<p>ok</p>', extra: true }),
    error => error?.code === 'ARTIFACT_PREVIEW_INVALID',
  )
})
```

- [ ] **Step 2: Run the test and check that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/document/tests/slide-edit.test.mjs`
Expected: FAIL. The import or assertion fails because `decodeSlidePreviewPayload` does not exist yet.

- [ ] **Step 3: Implement the non-HTML contract extensions and decoder**

1. In `packages/presentation/document/src/contracts.ts`, add `readonly editMode?: 'strict' | 'user-edit'` to `FormatContext`.
2. In `packages/presentation/document/src/contracts.ts`, add optional `readonly previewPayload?: SlidePreviewPayload`, `readonly regions?: readonly EditableRegion[]`, and `readonly layoutWarnings?: readonly LayoutWarning[]` to `BuiltArtifact`.
3. In `packages/presentation/document/src/contracts.ts`, add `export interface FormatReadPreviewInput` with `bytes: Uint8Array`, `assets: readonly FormatAsset[]`, `design: DesignSnapshot`, and optional `document?: SlideDocument`. Add `readPreview?(input: FormatReadPreviewInput): SlidePreviewPayload` to `FormatAdapter`.
4. In `packages/presentation/document/src/index.ts`, export `type FormatReadPreviewInput` and implement `export function decodeSlidePreviewPayload(value: unknown): SlidePreviewPayload`:
   - Reject non-object inputs and unknown keys with `new FormatError('ARTIFACT_PREVIEW_INVALID')`.
   - For `kind === 'html'`, allow only keys `['kind', 'html']` where `html` is a string with `html.length <= 4 * 1024 * 1024`.
   - For `kind === 'image'`, allow only keys `['kind', 'mediaType', 'dataUrl']` where `mediaType` is `'image/svg+xml'` or `'image/png'`, and `dataUrl` is a string starting with `` `data:${mediaType};base64,` `` with `dataUrl.length <= 4 * 1024 * 1024` and non-empty base64 payload.

- [ ] **Step 4: Run build, tests, and checks**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/document/tests/slide-edit.test.mjs`
Expected: PASS. The output contains `# fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: PASS. Exit code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
