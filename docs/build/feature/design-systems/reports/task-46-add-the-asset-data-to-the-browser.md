# Task 46 Report: Add the asset data to the Browser

Read this file to learn the result of Task 46, which adds the uses, the asset bytes, the sample logo and the deck fonts to the Browser.

## Files changed

- `apps/web/src/api/client.ts`, `apps/web/src/text.ts`: the codes `BRAND_FILE_USE_INVALID`, `BRAND_ASSET_NOT_FOUND`, `BRAND_ASSET_TOO_LARGE` and their texts.
- `apps/web/src/api/design-systems.ts`: `setBrandFileUse`, `readBrandAsset`.
- `apps/web/src/hooks/use-design-systems.ts`: `BrandFileRow.kind` and `use`, `BrandFiles.setUse`.
- `apps/web/src/hooks/use-brand-assets.ts`: new, `brandFontFamily`, `useBrandFontCss`, `useBrandAssets`.
- `apps/web/src/components/design-sample.tsx`: the prop `assets` and the child `SampleLogo`.
- `apps/web/src/components/slide-frame.tsx`: `font-src data:` in `slideCsp`, the prop `fontCss`.
- `apps/web/src/components/published-deck.tsx`: one `useBrandFontCss` call for the deck design, given to each `SlideFrame`.
- Tests: `apps/web/tests/brand-assets.test.tsx` (new, 2 tests), `brand-files.test.tsx` (1 new test), the fixtures of `design-system-setup.test.tsx` and `design-system-review.test.tsx`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `vitest run tests/brand-files.test.tsx tests/brand-assets.test.tsx` (before the change) | 1 | 3 failed: `expected [] to deeply equal [ 'da-0123456789abcdef' ]`, the `srcdoc` without `<style>`, `result.current.setUse is not a function` |
| The same (after) | 0 | `Tests  8 passed (8)` |
| `corepack pnpm@11.28.5 test:web` | 0 | `Test Files  28 passed (28)`, `Tests  160 passed (160)` |
| `corepack pnpm@11.28.5 build` | 0 | no `error TS` |
| `corepack pnpm@11.28.5 lint`, `format`, `format:check` | 0 | `0 finding(s)`, `No fixes applied.` |

## STOPs and retries

- `lint` gave 4 findings. Two were in the plan test code: `no-extraneous-class` for the `FontFace` stub (now a constructor function) and `no-array-sort` (now `toSorted`). One was `react(set-state-in-effect)` for the logo URL.
- Change from the plan for the logo URL: the plan said to revoke the URL when the logo changes or the component unmounts. The code keeps one `blob:` URL for each asset ID in a page cache, with no state and no revoke. The bytes of an asset ID never change, so one URL serves each sample of that logo. A revoke in an effect cleanup would break the image under the double effects of `StrictMode`.
- The 3 time outs of the Task 40 table did not occur in this run.

## What the commands do not prove

- jsdom does not render fonts. The tests check the calls to `FontFace` and the `srcdoc` text, not the look.
- Each slide frame decodes the font again from its `srcdoc`. The memory cost of a deck with many slides is not measured.
