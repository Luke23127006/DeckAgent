# Task 77 Report: Draw the slide layout on HTML slides

Read this file to learn the result of Task 77, which draws the slide layout on HTML slides.

## Files changed

- `packages/presentation/html/src/policy.ts`: `compileArtifact(..., layoutId?)`, the look from `designForLayout`, `--slide-margin`, the title rule, `logoRule` with `var(--slide-margin)`.
- `packages/presentation/html/src/index.ts`: the call gives `input.layoutId`.
- `packages/presentation/html/tests/html-logo.test.mjs`: the four expected strings.
- `packages/presentation/html/tests/html-slide-layout.test.mjs` (new), `package.json` (`test:design-systems`).

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test packages/presentation/html/tests/html-slide-layout.test.mjs` (Step 2, the build of Task 72) | 1 | `DesignError: DESIGN_CATALOG_INVALID` |
| `corepack pnpm@11.28.5 build` | 0 | |
| `node --test "packages/presentation/html/tests/*.test.mjs"` | 0 | `tests 21`, `fail 0` |
| `corepack pnpm@11.28.5 test:layouts` | 0 | `tests 10`, `fail 0` |
| `corepack pnpm@11.28.5 test:direct-edit` | 0 | `tests 31`, `fail 0` |
| `corepack pnpm@11.28.5 test:generation-publication` | 0 | `tests 72`, `fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `tests 123`, `fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied.` |

## STOP and retries

- none

## What the commands do not prove

- A slide that the Host built before this task keeps its old CSS (`calc(var(--space-unit)*4)`), until the Host builds it again.

## Fix after the live run

The live run showed the title of a section slide on the left. The rule `h1,.da3-words{text-align:center}` applied, but the template rule `.da3-slide h1{align-self:start}` made the title box as narrow as its text, at the left margin. The rule is now `section.da3-slide h1,section.da3-slide .da3-words{text-align:center;align-self:center}`. On the real section slide, the centre of the title and the centre of the words are both at x 640 of 1280. A slide that was published before this fix keeps its stored HTML.
