# Task 132 Report · Review the proposed design

Read this file to check the results of [Task 132](../plan/task-132-review-design.md).

## Result

The user can enter purpose, audience and style, then answer questions on the draft. Review supports direct edits and model revisions. The Host restores the last draft after a failed revision. A save requires resolved conflicts and a legible text color. An empty model result needs confirmation or an edit.

The preview uses sample content. The three optional presets change spacing, corner radius and border. They use the spacing unit to preserve the scale of the starting design. The user can edit these values before applying them.

| Proposed preset | Gap in units | Radius in units | Border in pixels |
| --- | --- | --- | --- |
| Minimal | 2 | 0 | 0 |
| Editorial | 3 | 0 | 1 |
| Modular | 1 | 2 | 1 |

## Files

- In `apps/web/src/` change `api/design-systems.ts`, `hooks/use-design-systems.ts`, `text.ts` and `pages/design-systems/design-system-setup.tsx`.
- In `apps/web/src/pages/design-systems/components/` change `design-review.tsx`, `design-preview.tsx`, `proposal-body.tsx` and `review-step.tsx`.
- In `apps/host/src/modules/design-systems/` change `design-systems.proposals.ts`, `design-systems.routes.ts`, `design-systems.service.ts` and `design-review.ts`.
- In `packages/contracts/src/` change `design-system-validation.ts`, `design-systems.ts` and `index.ts`.
- Update `apps/web/DESIGN.md`, `apps/host/tests/design-system-creation.test.mjs`, `apps/web/tests/design-system-review.test.tsx`, the task, this report and the two indexes.

## Checks

Use `corepack pnpm@11.28.5` for the package scripts. The Node tests use Node.js 22.19.0 with process isolation off. The fixtures use disposable databases.

| Command | Exit | Result |
| --- | --- | --- |
| `build` | 0 | TypeScript and workspace build passed |
| `node --experimental-test-isolation=none --test apps/host/tests/design-system-creation.test.mjs` | 0 | 14 passed |
| `exec oxlint` on the changed source files and tests | 0 | No findings |
| `test:web --pool=threads --maxWorkers=2 design-system` | 0 | 33 passed in five files |
| `check:ui-style` | -1 | `spawnSync git EPERM` |
| `git ls-files` with the exported UI and source checks | 0 | 56 UI components, no findings |
| `test:ui-visual` after the build | 1 | `Chrome exited: 4294930433` |
| `node --experimental-test-isolation=none --test --test-name-pattern="Agent styles survive" e2e/design-system-save.test.mjs` | 1 | `RUNTIME_VERSION_UNSUPPORTED` for the fake CLI, HTTP 503 |
| `check:docs` | -1 | `spawnSync git EPERM` |
| `git ls-files` with `checkMarkdown` and `findUnlisted` | 0 | No findings |

## Stops and retries

Step 1 returned 1 for the missing edit button and `proposals.review is not a function`. Step 2 first lost a card radius on a gap change. A failed revision returned `DESIGN_PROPOSAL_NOT_FOUND`. The tests passed after property updates and draft recovery. A build returned 2 with `TS2339` for the recovery message. The message moved to the setup text. The build and web tests then passed.

Steps 3 and 4 used the exported checks after Node failed to start Git. A second browser run failed at startup. The simulated CLI test remains blocked.

## Limits

The UI tests use jsdom and MSW. The Host tests exercise HTTP and SQLite separately. Browser appearance, a complete runtime session and live model output remain unverified. Drafts stay in Host memory until save.
