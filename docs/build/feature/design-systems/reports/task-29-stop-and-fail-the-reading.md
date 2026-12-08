# Task 29 Report: Stop and fail the reading

Read this file to learn the result of Task 29, which added the stop, the cancel and the failure of a reading.

## Files changed

- `apps/web/src/api/client.ts`: `DESIGN_PROPOSAL_MISSING` and `DESIGN_PROPOSAL_NOT_FOUND` in `CLIENT_ERROR_CODES`, in alphabetical order.
- `apps/web/src/text.ts`: the two texts of `errorText`, and `stop` and `stopped` in `designSystemSetupText`.
- `apps/web/src/api/design-systems.ts`: `stopDesignSystemProposal`.
- `apps/web/src/hooks/use-design-systems.ts`: `useStopDesignSystemProposal` and `proposalError`.
- `apps/web/src/pages/design-systems/design-system-setup.tsx`: the button Stop, the texts of a stopped and a failed reading, and the stop before a cancel.
- `apps/web/tests/design-system-setup.test.tsx`: the changes of Step 1 and the 3 new tests, with no other change.
- `apps/web/tests/app-shell-routes.test.tsx`: a handler for `GET /api/design-systems` and a handler for `GET /api/sessions/:id/outline`. This file is not in the `Files` block. The user approved the change after the STOP below.

## Decisions that the task did not contain

1. **A stopped or a failed status clears the request ID during the render.** The component sets the request ID to `undefined` and keeps how the reading ended. Then the query stops, and no effect is necessary.
2. **The component keeps the raw error code.** It calls `proposalError` when it shows the text. The lint rule `no-restricted-imports` refuses the import of the type `ClientErrorCode` from `src/api/` in a page.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/design-system-setup.test.tsx` (Step 2) | 1 | `Tests 3 failed \| 2 passed (5)` |
| The same command, after Step 3 | 0 | `Tests 5 passed (5)` |
| `corepack pnpm@11.28.5 build`, `check:ui-style`, `lint`, `check:boundaries`, `format:check` | 0 | `lint` failed one time before decision 2 |
| `corepack pnpm@11.28.5 test:web`, 3 runs before the handlers | 1 | `Tests 1 failed \| 142 passed (143)` each time: `AppRoutes renders shell routes and shows missing chat notice`, 5023 ms to 5216 ms |
| `corepack pnpm@11.28.5 test:web`, 5 runs after the two handlers and the close of the other applications | 0 in 4 runs, 1 in 1 run | `Tests 143 passed (143)` in 4 runs. One run: `Tests 1 failed \| 142 passed (143)`, the same test, 5061 ms. |

## STOP and retries

- Step 4: `lint` failed with `no-restricted-imports`. Cause: decision 2. Fixed.
- **STOP at Step 4.** `test:web` failed 3 times on the test `AppRoutes renders shell routes and shows missing chat notice` of `apps/web/tests/app-shell-routes.test.tsx` (limit 5000 ms). The same test failed at the baseline of Task 23. The file passes alone.
- Runs with 4 workers and with 1 worker also failed, and the run with 1 worker took 728 s. Free RAM was 1.3 GB to 2.6 GB of 16 GB, and a `java` process used more than one CPU core. One run showed `Failed to start forks worker` for 8 test files.
- The user approved a change of `app-shell-routes.test.tsx` and asked the agent to close the other applications. The agent closed Edge and two `java` processes of Spring Boot applications. It did not close VS Code, because the sessions of the agent run in it.
- Cause found: the test sent `GET /api/design-systems` and `GET /api/sessions/chat-1/outline` without a handler. On this computer, a refused connection to `127.0.0.1` takes 2.04 s (three `curl` runs). With the two handlers, the first test takes 0.77 s alone, and 3.4 s before.

## What the commands do not prove

- `test:web` is not stable yet. One of 5 runs failed on the same test at 5061 ms, with no unhandled request in the log. The agent did not raise the limit of 5000 ms, because that changes the check.
- jsdom does not draw the page. The tests do not prove the layout of the button Stop.
