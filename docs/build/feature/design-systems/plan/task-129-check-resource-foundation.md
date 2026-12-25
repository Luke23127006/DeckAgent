# Task 129: Check Revision 13 and measure renderer compatibility

Read this file to check Revision 13 and measure renderer compatibility.

**Type:** Investigation

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/docs.md` (file structure and sources)
- `.agents/skills/asd-ste100/SKILL.md` (Structural rules)
- `package.json` (test scripts)
- `packages/presentation/html/tests/html-template-v4.test.mjs` (context)
- `packages/presentation/pptx/src/index.ts` (PptxFormatAdapter.build and inspectPptx)
- `packages/presentation/design/src/snapshot.ts` (resolveDesign)

**Files:**
- Change: `package.json` (scripts.test:resources).

**Interfaces:**
- Uses: `resolveDesign()`, `new HtmlFormatAdapter()`, `new PptxFormatAdapter(fonts)`, `adapter.context(ctx)`, `adapter.build(source, ctx)` and `inspectPptx(bytes: Uint8Array)`.
- Produces: `test:resources` and the report tables below.

**STOP when:** Task protocol only.

**Forbidden:** Use external files, a real provider or a production database.

- [x] **Step 1: Register the regression suite**

Add the script `test:resources` to the root `package.json`. Use the following exact value.

```text
node --test apps/host/tests/resource-index.test.mjs apps/host/tests/resource-selection.test.mjs apps/host/tests/resource-search.test.mjs apps/host/tests/resource-graph.test.mjs apps/host/tests/resource-members.test.mjs apps/host/tests/resource-apply.test.mjs apps/host/tests/resource-binding.test.mjs apps/host/tests/resource-workflow.test.mjs apps/host/tests/resource-contribution.test.mjs
```

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:resources`

Expected: exit code 0. Each test passes.

- [x] **Step 2: Measure the adapters with the same input**

Run this command from the Host package in a subshell. The probe uses synthetic data.
The three service plans and four independent metrics come from the product examples.

```bash
(
cd apps/host || exit 1
node --input-type=module <<'JS'
import { resolveDesign } from '@deckagent/design'
import { HtmlFormatAdapter } from '@deckagent/html-format'
import { PptxFormatAdapter, inspectPptx } from '@deckagent/pptx-format'
const design = resolveDesign()
const formats = [
  ['html', new HtmlFormatAdapter()],
  ['pptx', new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })],
]
const cases = [
  ['cards', { kind: 'columns', columns: ['Basic', 'Pro', 'Enterprise'].map(x => ({ bullets: [x, 'USD'] })) },
    ['Basic', 'Pro', 'Enterprise']],
  ['key-figures', { kind: 'metrics', items: ['0', '-2', '14', '92'].map((value,i) => ({ value, label: 'KPI'+i })) },
    ['KPI0', 'KPI1', 'KPI2', 'KPI3']],
]
for (const [layoutId, node, labels] of cases) {
  const document = { schemaVersion: 1, slideId: 's', title: 'Report', layoutIntent: layoutId,
    nodes: [{ id: 'n', ...node }], provenance: [] }
  for (const [format, adapter] of formats) {
    const ctx = { design, layoutId, document: structuredClone(document), assets: [] }
    try {
      const { bytes } = await adapter.build(adapter.context(ctx).starter, ctx)
      const body = format === 'html' ? new TextDecoder().decode(bytes) : (await inspectPptx(bytes)).slideXml.join('')
      console.log(JSON.stringify({ format, layoutId, missing: labels.filter(x => !body.includes(x)),
        textObject: format === 'pptx' && body.includes('<a:t>') }))
    } catch (error) {
      console.log(JSON.stringify({ format, layoutId, error: error.code ?? error.name }))
    }
  }
}
JS
)
```

Expected: exit code 0. Each case produces a JSON record for each format.
Record `Input | Format | Missing labels | Text object | Rejection | Required adapter change`.
Do not claim real editability from XML. Keep capability status pending until a target application edit passes.

| Signal | Action |
| --- | --- |
| A format rejects the fixture | Record the exact failure as a compatibility gap |
| A label is missing | Block that mapping until a lossless conversion test passes |
| PPTX has no text object | Block editable text for that variant |
| All labels occur and the format meets its structural test | Record structural support only |
| No row matches | Add the item to the report. Do not change it. |

- [ ] **Step 3: Check regressions**

Run each command separately.

```bash
corepack pnpm@11.28.5 test:layouts
corepack pnpm@11.28.5 test:design-systems
corepack pnpm@11.28.5 test:deck-review
corepack pnpm@11.28.5 test:generation-publication
corepack pnpm@11.28.5 check:boundaries
corepack pnpm@11.28.5 lint
corepack pnpm@11.28.5 format:check
corepack pnpm@11.28.5 check:docs
git diff --check
```

Expected: exit code 0 for each command. List Windows cleanup failures separately from assertion failures.
A separate passing test does not clear a failing suite.

- [x] **Step 4: Record the delivery gate**

Record `Area | Evidence | Passed check | Remaining work` for local lookup, recovery, import, output fidelity and publication.
The foundation requires green regression checks and a result for every probe.
A failed adapter case blocks that mapping in the next revision. It does not authorize a raster fallback.
STOP after the report. Do not enable a production path from a synthetic result.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
