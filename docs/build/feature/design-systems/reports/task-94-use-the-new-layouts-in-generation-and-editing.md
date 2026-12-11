# Task 94 Report: Use the new layouts in generation and editing

Read this file to learn the result of Task 94, which makes v4 the default template and uses the new layouts in generation and editing.

## Files changed

- `packages/presentation/design/src/index.ts`: `selectedTemplate(undefined)` gives v4. `listTemplates('html')` gives v4, v3, v2, v1.
- `apps/host/src/modules/deck/brief/brief-prompts.ts`: the sentence about the layouts of v4.
- `packages/presentation/deck/src/deck-editing.ts`: The module exports `starterNodesForLayout`, with a starter for each new layout.
- `apps/web/src/text.ts`: the editor names `Agenda`, `Cards`, `Big Number`, `Timeline`, `Quote`, `Table`, `Closing`.
- Test `apps/host/tests/template-v4-default.test.mjs`, in `test:layouts`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `format-layout: 0 finding(s)` |
| `corepack pnpm@11.28.5 test:layouts` | 0 | `tests 42`, `fail 0` |
| `corepack pnpm@11.28.5 test:direct-edit` | 0 | `tests 31`, `fail 0` |
| `corepack pnpm@11.28.5 test:generation-publication` | 0 | `tests 72`, `fail 0` |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  181 passed (181)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## Changed tests

| Test | Change |
| --- | --- |
| `packages/presentation/design/tests/template-v4.test.mjs`, `v4 keeps the layouts of v3 first, and v4 is the default` | Without a version, the plan of 2 bullets fits `title-body` and `agenda` |

## STOP and retries

- The steps ran as one batch with Tasks 86 to 102. The code came before the new test, so the run that fails before the code (Step 2) did not occur. The commands of the table ran on the code of all the tasks of the batch.

## What the commands do not prove

- No model run shows that the model selects the new layouts.
