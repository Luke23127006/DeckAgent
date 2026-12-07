# Task 19 Report: Add the design system data to the Browser

Read this file to learn the result of Task 19, which added the design system data, the names and the sample slide to the Browser.

## Files changed

- `apps/web/src/api/design-systems.ts` (new): `designSystemKeys`, `readDesignSystems`, `deleteDesignSystem`.
- `apps/web/src/hooks/use-design-systems.ts` (new): `DesignSystemsContext`, `useDesignSystems`, `useDesignSystemList`, `useDeleteDesignSystem`, `designSystemName`.
- `apps/web/src/components/design-sample.tsx` (new): `DesignSample` and `Swatches`. The type of `theme` is `DesignSystemView['theme']`, because `@deckagent/host-contracts` does not export `ThemeValues`. The colors come only from `theme`.
- `apps/web/src/api/client.ts`: six new codes in `CLIENT_ERROR_CODES`.
- `apps/web/src/text.ts`: the six texts in `errorText` and the block `designSystemsText`.
- `apps/web/src/components/brief-details.tsx`: `BriefRows` names the design system with `designSystemName`.
- `apps/web/src/components/chat-screen.tsx`: `ChatScreen` calls `useDesignSystems` and puts its element in `DesignSystemsContext`.
- `apps/web/tests/design-systems.test.tsx` (new): the 2 tests of Step 1.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 test:web` (Step 2) | 1 | `Failed to resolve import "../src/components/design-sample.tsx"`. Also `app-shell-routes.test.tsx` failed one time. The agent ran this file alone: `Tests 2 passed (2)` |
| `corepack pnpm@11.28.5 build` | 0 | no error |
| `corepack pnpm@11.28.5 test:web` (Step 4) | 0 | `Test Files 22 passed (22)`, `Tests 132 passed (132)` |
| `check:ui-style` | 0 | `37 component(s) checked, 0 finding(s)` |
| `lint`, `check:boundaries`, `format:check` | 0 | no finding |

## STOP and retry

- Step 2: `app-shell-routes.test.tsx` failed one time while 11 other suites ran at the same time in the background. The file passed when it ran alone, and the full `test:web` of Step 4 passed. The agent did not change this test.
- The post-edit hook of the design plugin reported `Georgia` in the test file as a font outside `apps/web/DESIGN.md`. The value is a theme value of the plan fixture, not a font of the interface. The agent did not change it, and it did not add an ignore rule.

## What the commands do not prove

- jsdom does not draw the layout. The tests do not prove that the sample slide has the correct size or that its text fits.
- No test opens a chat and checks that the Brief details show the name after the list loads from the Host.
