# Task 71 Report: Show and remove the frame in the review

Read this file to learn the result of Task 71, which shows the slide frame in the review and lets the user remove it.

## Files changed

- `apps/web/src/components/design-sample.tsx`: `SampleFrame` and the prop `frame` of `DesignSample`. The frame is the first child of the sample.
- `apps/web/src/pages/design-systems/design-system-setup.tsx`: `ProposalBody` gives the frame to the sample, shows the section `Slide frame` and takes `onRemoveFrame`. The review uses `useRemoveProposalFrame` and shows its error like the error of an asset removal.
- `apps/web/src/api/design-systems.ts`: `removeProposalFrame`.
- `apps/web/src/hooks/use-design-systems.ts`: `useRemoveProposalFrame`.
- `apps/web/src/text.ts`: `frameTitle`, `frameFromFile`, `frameKept`, `removeFrame`.
- `apps/web/tests/design-system-review.test.tsx`, `design-system-setup.test.tsx`, `design-system-deck-start.test.tsx`, `deck-starts.test.tsx`: the fixtures get the new keys. The review test file gets the new test.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| Step 2: `test:web design-system-review` | 1 | `1 failed | 6 passed`, the failed test is the new test (as expected) |
| `corepack pnpm@11.28.5 build` | 0 | |
| `corepack pnpm@11.28.5 test:web design-system` | 0 | `24 passed (24)` |
| `corepack pnpm@11.28.5 test:web`, 4 runs | 1 each | 2, 2, 6 and 1 failed of 168. Each failure is `TestTimeoutError: Test timed out in 5000ms`, and the failed tests change from run to run |
| `test:web app-shell-routes design-system-review design-system-deck-start design-system-setup` | 0 | `22 passed (22)`: the files of each failed test, alone |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `168 passed (168)` |
| `corepack pnpm@11.28.5 check:ui-style` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 test:ui-visual` | 0 | `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format`, then `format:check` | 0 | `No fixes applied` |

## STOP and retries

- `test:web` with the default settings did not get a run without failures. With 2 workers and a 15 s timeout it passed 168 of 168. The report of Task 63 records the same timeouts under load: 27 failures on the first run and a pass on the fifth run. Each failure here is a timeout, and the files of the failed tests pass alone. The last failure is in `app-shell-routes.test.tsx`, which this task does not change.
- In `design-system-deck-start.test.tsx`, the proposal of the test `shows the place of the logo that the reading found` overrides `logoPlacementFile`. The fixtures rule added the frame keys there too. They were taken away again, because the base proposal of the file has them.

## What the commands do not prove

- The review was not opened in a browser with a real Host. The jsdom test checks the SVG attributes, the section and the removal.
