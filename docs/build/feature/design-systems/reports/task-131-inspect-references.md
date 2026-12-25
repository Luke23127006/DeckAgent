# Task 131 Report · Read visual references

Read this file to check the results of [Task 131](../plan/task-131-inspect-references.md).

## Result

The image tool requires consent. The default path uses text and local extraction. A selected reference stays separate from logo and font assets. The Host checks file and location pairs against the text parts or images that it supplied. It records the source in the report.

A PPTX diagram uses shape geometry, text positions and colors. It omits the words and embedded pictures. The existing text extraction path still supplies file text to the selected model. An uploaded reference image can contain readable text.

## Files

- In `apps/host/src/modules/design-systems/` change `brand-files.store.ts`, `design-references.ts`, `design-profile.ts`, `design-systems.proposals.ts` and `design-systems.prompts.ts`.
- In `apps/web/src/` change `text.ts`, `pages/design-systems/brand-files.tsx` and `pages/design-systems/design-system-setup.tsx`.
- In `packages/contracts/src/` change `design-system-validation.ts`, `design-systems.ts` and `index.ts`.
- Update `apps/host/tests/design-system-creation.test.mjs`, the task, this report and the two indexes.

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
| `check:docs` | -1 | `spawnSync git EPERM` |
| `git ls-files` with `checkMarkdown` and `findUnlisted` | 0 | No findings |

## Stops and retries

Step 1 returned 1 with `BRAND_FILE_USE_INVALID`. After Step 2, an image citation still failed with `true !== false`. The Host now accepts checked image locations. A separate empty reading for an image returned `false !== true`. It now requires confirmation. The test passed with a PNG, a separate PPTX fixture and a disabled tool check.

Steps 3 and 4 could not start Git from Node. The shell supplied the file list to the exported checks. The browser retry failed before a visual test ran.

## Limits

Browser verification remains open. The fixtures check image preparation and the tool response. They cannot establish how a live model interprets the image. A diagram can omit details of the actual slide.
