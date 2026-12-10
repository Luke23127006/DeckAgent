# Task 64 Report: Add the frame to the design package

Read this file to learn the result of Task 64, which adds the slide frame to the design system, the catalog, the snapshot and the contracts.

## Files changed

- `packages/presentation/design/src/contracts.ts`: `FrameShape`, `PptxShape`, `PptxShapeFile`. `DesignSystem.frame?` and `DesignSnapshot.frame?`.
- `packages/presentation/design/src/index.ts`: `validFrame` and the guard `isFrameKind`. The catalog allows and checks `frame`. `resolveDesign` copies the frame before `viewport`. `decodeDesignSnapshot` allows and checks `frame` in the same key order. The type exports.
- `packages/contracts/src/design-systems.ts`: `DesignSystemFrameShape`.
- `packages/contracts/src/design-system-validation.ts`: `frameSchema`, which allows 1 to 12 shapes.
- `packages/contracts/src/brief.ts` and `packages/contracts/src/brief-validation.ts`: the optional `frame` of the design snapshot and of `designSnapshotSchema` (`exactOptional`).
- `packages/contracts/src/index.ts`: the export of `DesignSystemFrameShape`. This file is not in the `Files` block, but the type must be exported for Tasks 68 and 71.
- `packages/presentation/design/tests/slide-frame-data.test.mjs`: new, the code of Step 1 without change.
- `package.json`: the test added to `test:design-systems`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| Step 2: `build && node --test packages/presentation/design/tests/slide-frame-data.test.mjs` | 1 | `ℹ pass 1`, `ℹ fail 2` (as expected) |
| `corepack pnpm@11.28.5 build` | 0 | |
| `node --test packages/presentation/design/tests/slide-frame-data.test.mjs` | 0 | `ℹ fail 0` |
| `node --test "packages/presentation/design/tests/*.test.mjs" "packages/contracts/tests/*.test.mjs"` | 0 | `ℹ fail 0` (the baseline is 0) |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format`, then `format:check` | 0 | `No fixes applied` |

## STOP and retries

None. The first version of `validFrame` used a type assertion. It was replaced with the type guard `isFrameKind` before the checks ran.

## What the commands do not prove

- No deck uses a frame yet. Task 69 checks that a deck with a frame keeps it through the Host and the browser contracts.
- The renderers ignore `frame` until Tasks 69 and 70.
