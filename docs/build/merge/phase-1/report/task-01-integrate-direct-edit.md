# Task 1 Report: Direct Editing Migration into V2

Read this file to review the Direct Editing migration, the three editor fixes, and the remaining acceptance limits.

## Result and scope

The working tree contains V2 with Direct Editing and fixes for the three diagnosed editor defects.
The later smoke selector and visual environment fixes also pass their checks.
The owner authorized these fixes during migration, before the general defect phase.
V3 implementation did not start.

This report records the Phase 1 migration.
The matching task record is [Task 1](../plan/task-01-integrate-direct-edit.md).

| Input | Revision |
| --- | --- |
| V2 target before migration | `c0c2cd54e5b742742344f8f53fa8098e6d42ad00` |
| Direct Editing source | `944e2ccff0da3a4e0fedb58162bf78f9aa5fb2b6` |
| Common ancestor | `4aeabde658167d9c9a9a09cc997450d487249d86` |

## Changes

- Imported typed slide and deck edits, format capabilities, HTML patching, immutable revisions, renderer metadata, HTTP routes, and source tests.
- Moved contracts to `packages/contracts/` and updated workspace references, build configuration, and boundary checks.
- Combined interview answers from V2 with the editing request contracts.
- Kept V2 navigation, workspace controls, interview behavior, icons, and backgrounds.
- Adapted editor controls to the existing `Button` primitive and application theme variables.
- Added two CSS variables for slide preview fallbacks. Existing application theme values and `legacy.css` did not change.
- Reduced the raw-button baseline from 87 to 80. No style allowance increased.
- Added `test:direct-edit`, editor recovery tests, and a real Browser test with a fresh Host process after saving.
- Imported the source branch's historical Direct Editing documents. Their earlier results do not replace the checks below.

Merge conflicts affected `CHANGELOG.md`, `chat-screen.tsx`, `request-validation.ts`, and `requests.ts`.
The request conflicts occurred after the contracts folder move.
Both contract features remain present. The V2 chat layout remains the integration target.

## Defects and regression evidence

The recovery tests use the real editor hook and MSW at the HTTP boundary.
With the original source hook and commit state, the first four recovery scenarios failed.
The valid response fixture includes the artifact descriptor required by the response decoder.

| Defect | Reproduction and root cause | Change and evidence |
| --- | --- | --- |
| Failed draft disappears after navigation | Save returns `SESSION_BUSY`. Selecting another slide replaces the only editor state. Returning loses the draft. | Keep state by chat and slide identity. The test keeps the text, dirty state, and undo history after navigation. |
| Late save response changes another slide's draft | Save slide A, select B, edit B, then release A's response. The callback previously updated the active state without checking its owner. | Capture the draft entry for each request. The test keeps B's identity and text, then returns to A's saved result. |
| Retry changes the save identity | A network failure returns operations to the queue. A later save previously generated a new `editId` and combined later edits with the failed request. | Keep the original batch and replay the same request body. The test then saves later edits with the new revision. |

Two related checks extend these regressions:

- Two chats with the same slide ID keep separate drafts.
- Saves on different slides of the same deck run in sequence and use the committed deck version.

The mounted deck component owns the editor hook.
Changing Edit or View mode does not remove the draft owner.
Draft retention covers the mounted application session. Unsaved drafts do not have new disk persistence.

## Commands and results

Commands ran from the repository root with Node `22.23.5` and pnpm `11.28.5`.
The final build keeps the existing Vite warnings about `theme.js` and bundle size.

| Command | Exit | Status and evidence |
| --- | --- | --- |
| `corepack pnpm@11.28.5 install --offline --frozen-lockfile --ignore-scripts` | 0 | Passed. Workspace links use the moved contracts package. No package download. |
| `corepack pnpm@11.28.5 build` | 0 | Passed. TypeScript, workspace bundles, and Browser build completed. |
| `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native --pool=threads --maxWorkers=1` | 0 | Passed. 17 files, 116 tests. |
| `corepack pnpm@11.28.5 test:direct-edit` | 0 | Passed. 20 tests, including real Browser editing and fresh-process persistence. |
| `corepack pnpm@11.28.5 test:generation-publication` | 0 | Passed. 72 tests, including generation through the real renderer. |
| `corepack pnpm@11.28.5 test:local-foundation` | 0 | Passed. 64 tests. |
| `corepack pnpm@11.28.5 test:tools-browser` | 0 | Passed. 40 tests, including V2 interview answer contracts. |
| `node --test tests/check-boundaries.test.mjs tests/oxlint-boundaries.test.mjs` | 0 | Passed. 78 boundary tests. |
| `corepack pnpm@11.28.5 lint` | 0 | Passed. Source language and UI style checks report no findings. |
| `corepack pnpm@11.28.5 format:check` | 0 | Passed. Layout and Biome checks report no changes. |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | Passed. No violations. |
| `corepack pnpm@11.28.5 check:docs` | 0 | Passed. No errors. |
| `corepack pnpm@11.28.5 test:browser-smoke` | 0 | Passed after the follow-up below. All 24 tests pass. The initial run had three selector failures. |
| `corepack pnpm@11.28.5 test:ui-visual` | 0 | Passed after the follow-up below. All 10 approved images match, and all 16 tests pass. |
| Live provider suites and all remaining non-live suites | n/a | Not run. This report does not claim a complete repository test run. |

The source regression comparison used this command after replacing only the hook, commit queue, and editor state with their source versions:

```sh
corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native --pool=threads --maxWorkers=1 tests/editor-recovery.test.tsx
```

That comparison exited `1` with four failed tests. The agent restored the fixed files before the final checks.
The fifth recovery test checks save serialization and passed in the final web run.

## Baseline failures and blocked checks

The three provider smoke failures reproduced on both the integrated working tree and a clean checkout of `c0c2cd5`.
The clean checkout used its own dependencies and production build on the same machine.

| Existing smoke scenario | Observed failure |
| --- | --- |
| Save a Custom API model ID | `Model save did not finish` |
| Refuse a silent provider in the composer flow | `A silent provider was not refused` |
| Show a stale provider setting | `Stale notice missing` |

The comparison command was:

```sh
node --test --test-name-pattern='saving a Custom API|interactive composer|A settings save' e2e/browser-smoke.test.mjs
```

Both revisions exited `1` with the same three failures.
The later diagnosis found global selectors that read hidden elements behind the Settings dialog.
The follow-up below fixes these test failures without changing provider behavior.
The comparison establishes that these failures precede this migration.

The initial screenshot comparison stopped before comparing pixels.
The approved environment specifies `Chrome/158.0.8127.37`. The installed browser reports `Chrome/158.0.8127.91`.
Both report `win32 10.0.26300`.
No screenshot baseline or environment record changed.
The follow-up below restores comparison with the unchanged approved images.

## Retries and fixes

| Check | Initial result | Final disposition |
| --- | --- | --- |
| Compile and format during integration | JSX closing tag, import, optional batch type, and declaration spacing errors | Fixed. Final build, lint, and format checks pass. |
| Existing deck component test | Missing `QueryClientProvider` after the editor hook moved to the mounted deck owner | Updated the test environment to include the real provider. Preview assertions remain unchanged. |
| Browser test input driver | A synthetic input and immediate blur did not produce the intended edit | Used Chrome `Input.insertText` and separate blur. The original draft, undo, and navigation assertions pass. |
| Full web run during concurrent checks | One routing test exceeded its existing timeout | The isolated suite passed. The final sequential web run passed all 116 tests without threshold changes. |
| Performance during concurrent checks | Warm CDP p95 was `1026.10 ms`, above `600 ms` | The isolated check and final sequential Direct Editing suite passed without threshold changes. |
| Provider smoke retry | The same three scenarios failed again | Reproduced on the pre-migration V2 baseline. Later diagnosis and selector fixes resolve all three. |
| Screenshot retry | Environment check refused the installed Chrome version | The follow-up pins the browser and render conditions. No replacement baseline. |

The agent removed temporary source substitutions and the V2 comparison checkout.
No debug instrumentation remains.

## Follow-up: smoke and visual test fixes

The owner requested fixes after diagnosis established the causes.
Four smoke assertions now search `.settings-dialog[open]` for status and alert messages.
Their earlier global selectors matched hidden chat elements before the visible Settings messages.
The remaining assertions stay unchanged, including model persistence and the single stale write check.

The visual test now uses a separate cached browser from `scripts/setup-visual-browser.mjs`.
The setup reads the approved version from `environment.json`, downloads that version, and checks the executable's reported version.
The cache is `.local/visual-browser/`, which Git ignores.
The command uses the cache on later runs. The user's installed browser does not change.
An explicit missing browser path fails instead of falling back to the installed browser.

Two additional machine settings affected rendering after the browser version matched:

- Windows reported reduced transparency. The visual test now pins `prefers-reduced-transparency` to `no-preference` for the approved scene.
- An installed `SF Mono` font changed the fallback selected by the application's monospace stack.
  The visual test checks the declared stack before rendering with the baseline's `Cascadia Mono` font.
  The test restores the previous inline font value after each image.

The font-stack assertion keeps application font changes visible to the test.
A temporary probe changed `--mono` to `Arial`. The declared-stack assertion failed before font normalization.
The agent removed the probe after the check.
The application styles, Windows preferences, approved PNGs, environment record, and pixel tolerance remain unchanged.
Every image has zero differing pixels under the existing tolerance.

| Command | Exit | Evidence |
| --- | --- | --- |
| `corepack pnpm@11.28.5 test:browser-smoke` | 0 | 24 tests pass. |
| `corepack pnpm@11.28.5 test:ui-visual` | 0 | 16 tests pass, including all 10 approved screenshots. |
| `node --test tests/browser-session.test.mjs` | 0 | The explicit missing browser test passes. It failed with the original helper. |

## Phase 1 criteria

The criteria below follow the merge workstream [[1]](#ref-1).

| Criterion | Status | Evidence and limit |
| --- | --- | --- |
| Supported edits work in V2 | Passed | Typed edit tests, HTTP tests, formatting tests, and Browser title editing. This is not exhaustive interaction coverage. |
| Saved changes survive reload | Passed | Browser reload keeps edited content and slide order. A fresh Host process reads the same content and order. |
| Failed saves keep drafts | Passed | Busy and network failure tests keep draft state. Selection changes do not discard it. |
| Undo, redo, selection, and reordering | Passed | Recovery tests and the real Browser flow. |
| Active AI run interaction | Passed | Real HTTP tests refuse manual writes with `409 SESSION_BUSY`. |
| Generation and preview remain usable | Passed | Generation suite and all 24 browser smoke tests. |
| V2 visuals remain intact outside editor additions | Passed | All 10 approved home and Settings screenshots match in the pinned environment. Other screens have no screenshot baseline. |
| All relevant checks pass | Passed | Functional integration, smoke, static, and visual checks pass. |

Implementation and the Phase 1 migration checks are complete for this task.
These results do not establish acceptance of the complete product or the future V3 UI.
Freeform geometry, non-HTML editing, V3 UI implementation, and Design System implementation remain outside this task.

## References

1. <a id="ref-1"></a>[Merge Workstream](../../README.md)
