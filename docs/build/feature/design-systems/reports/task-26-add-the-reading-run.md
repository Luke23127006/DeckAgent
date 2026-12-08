# Task 26 Report: Add the reading run

Read this file to learn the result of Task 26, which added the run owner `design-system`, the reading run and its routes.

## Files changed

- `apps/host/src/runs/ports.ts`: `RunOwnerKind` is `'chat' | 'design-system'`.
- `apps/host/src/db/request-queries.ts`: `readOwner` accepts the two kinds and returns the stored kind.
- `apps/host/src/server.ts`:
  - In `openChatStorage`, `beforeAdmit`, `afterAdmit` and `onSettle` act only for a `chat` owner.
  - The option `admit` of `RunController` calls `persist(input)` for another owner.
  - One `DesignSystemProposals` gets the `RunController`, `runtime.providers.selectable` and `runtime.designSystems.catalog()`, and goes to `createDesignSystemRoutes`.
- `apps/host/src/modules/chats/chat-requests.service.ts`: the private method `chatRun` gives `RunFailure('REQUEST_NOT_FOUND')` for a run of another owner. `get`, `events` and `stop` call it first.
- `apps/host/src/modules/design-systems/design-systems.prompts.ts` (new): `designSystemReadingInstructions` with the exact lines of the task, and `proposeDesignSystemSchema`.
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (new): `DesignSystemProposals` with `start`, `view` and `stop`. The tool executor uses its own `{ json }` decoder with the 128 KiB limit, because `decodeDeckToolArgs` throws a deck error.
- `apps/host/src/modules/design-systems/design-systems.errors.ts`: `MODEL_NOT_SELECTABLE` (409) and `DESIGN_PROPOSAL_NOT_FOUND` (404).
- `apps/host/src/modules/design-systems/design-systems.routes.ts`: the three proposal routes. The private function `readBody` decodes a body and gives 400 with the decoder code. The route `DELETE` uses it too, with the same behavior.
- `apps/host/src/modules/design-systems/index.ts`: exports `DesignSystemProposals`.
- `apps/host/tests/fixtures/fake-opencode.mjs`: `requiredPromptText`, `designSystemReadings`, and a change of the last line (see STOP and retries).
- `e2e/design-system-reading.test.mjs` (new): the 3 tests of the task file, with no change.
- `package.json`: the script `test:design-systems` ends with `e2e/design-system-reading.test.mjs`.

## Decisions that the task did not contain

1. **The words go to the model as a conversation resource.** The OpenCode runtime sends the user message from the resource `conversation`. A chat run gets this resource from the contribution `conversation`, which gives nothing for another owner. Without it the model received no words. The contribution `design-system-reading` now also gives `resources: [{ kind: 'conversation', messages: [{ role: 'user', content: body.words }] }]`.
2. **The fake OpenCode ends with `process.exitCode = 0`, not `process.exit(0)`.** On this machine (Node v24.10.0, Windows) the fake crashed at exit with the code `3221226505` (`0xC0000409`) after two or more tool calls. The Host then saved `RUNTIME_FAILED`. The agent read the exit code from a temporary log line in the built bundle, then built again without it. A wait of 50 ms, the header `connection: close`, a close of the HTTP dispatcher and a flush of stdout did not stop the crash. A normal exit stopped it in 3 of 3 runs. The same crash caused the fail counts before Revision 4 (see the table below).

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build && node --test e2e/design-system-reading.test.mjs` (Step 3) | 1 | `ℹ fail 3` |
| `corepack pnpm@11.28.5 build && node --test e2e/design-system-reading.test.mjs` | 0 | `ℹ pass 3`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | — |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `0 violation(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | — |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | `ℹ fail 1`: `A generated deck changes to a custom design system over HTTP` failed with `EPERM` on the removal of its temporary folder |
| `node --test e2e/deck-design-change.test.mjs` (alone) | 0 | `ℹ pass 1` |

## Fail counts after Task 26

The agent also ran `test:deck-review` and `test:layouts`, because the change of the fake OpenCode touches them.

| Command | Fail count | Count before Revision 4 |
| --- | --- | --- |
| `test:design-systems` | 1 (`EPERM` at clean-up, passed alone) | 0 |
| `test:local-foundation` | 0 | 0 |
| `test:generation-publication` | 1 | 7 |
| `test:deck-review` | 0 | 8 |
| `test:layouts` | 0 | 2 |

The fail of `test:generation-publication` is `web-image generation saves attribution and separate presenter notes, then reopens offline without replay`, with `EBUSY` on a file of the renderer at clean-up.

## STOP and retries

- Step 6: test 1 failed with `DESIGN_PROPOSAL_MISSING`. Cause: decision 1. Fixed.
- Step 6: test 2 failed with `RUNTIME_FAILED`. Cause: the crash of decision 2. The agent tried 5 changes of the fake. The fifth fixed it.
- No STOP condition of the task applied: each cause was in a file of the `Files` block, and no test changed.

## What the commands do not prove

- The crash cause is not proved. The data agrees with a Node bug on Windows at `process.exit` after an HTTP call.
- The `EPERM` and `EBUSY` fails at clean-up depend on the load of the machine. They can occur again.
