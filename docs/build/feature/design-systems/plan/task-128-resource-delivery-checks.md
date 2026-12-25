# Task 128: Map delivery checks for the resource workflow

Read this file to map delivery checks for the resource workflow.

**Type:** Diagnosis

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/docs.md` (file structure and sources)
- `.agents/skills/asd-ste100/SKILL.md` (Structural rules)
- `apps/host/src/modules/deck/generation/generation-prompts.ts` (buildGenerationInstructions)
- `packages/presentation/deck/src/deck-design-change.ts` (changeDesignSystem)
- `packages/presentation/document/src/contracts.ts` (SlideDocument and FormatAdapter)
- `apps/web/src/components/design-sample.tsx` (DesignSample)
- `docs/conventions/project-structure.md` (Runtime ownership)

**Files:**
- Create only the report under the Task protocol.

**Interfaces:**
- Uses: the repository files in Read first.
- Produces: the report tables in the steps.

**STOP when:** Task protocol only.

**Forbidden:** Edit production code, publish data, create seed layouts or implement canvas controls.

- [x] **Step 1: Trace the current workflow**

Run: `git grep -nE 'reviewLayouts|findCompatibleLayouts|resolveLayout|changeDesignSystem|DesignSample|HTML Basic v3|append_slide|publish_slide|propose_design_system' -- apps/host/src apps/web/src packages/presentation`

Expected: exit code 0 and at least one line.

For each match record `Symbol | File | Current behavior | Delivery stage | Missing behavior`.
Use the first matching row.

| Signal | Action |
| --- | --- |
| The symbol checks the outline or the slide layout | Assign generation |
| A tool writes a slide or starter source | Assign publication |
| A component renders a sample or changes a system | Assign library |
| A prompt reads a brand or contains a fixed version | Assign generation |
| No row matches | Add the item to the report. Do not change it. |

- [x] **Step 2: Record integration prerequisites**

Use the following order for the product roadmap after Revision 13.
The paths identify the future owners. Do not edit those files in this task.
For every row record `Stage | Required input | Existing entry | Missing contract | Acceptance case | Evidence`.
Use `present` for a callable entry with a test, `partial` for an entry without the required check and `absent` otherwise.
Do not mark a planned test as passing.

### A. Local storage and the read-only catalog

- Start with migration evidence and a backup on a copy. Keep the migration path reversible until counts and hashes agree.
- Add `apps/host/src/modules/design-systems/resource-catalog.store.ts` for local versions, asset bytes, dependencies, override data and search terms.
- Add `apps/host/src/modules/design-systems/resource-catalog.client.ts` for the three operations below.
- Put server objects under `supabase/migrations/`. Expose only versioned search, metadata and package reads to the desktop.
- Keep service credentials on the server. Apply account and workspace access checks to each request and each dependency.
- Test the same ID in two workspaces. Deny direct reads after revocation. Check expired offline access.
- A timeout yields partial results. A denied request cannot reuse a stale cache. Read a pinned local package without the network.
- Use PostgreSQL full text search and GIN. Normalize Vietnamese accents, the letter D with stroke and English aliases.
- Use SQLite FTS5 with a parameterized fallback. Keep scope and cursor changes in the same batch transaction.
- Measure top-five recall, duration and package downloads with cold and warm caches before adding vector search.

| Operation | Input | Response |
| --- | --- | --- |
| `POST /v1/resources/search` | Registered intent, slot shape, ratio and outputs | Authorized metadata with ranked candidates |
| `GET /v1/resources/{id}/versions/{version}` | Exact ref | Manifest, SHA-256 and pinned dependencies |
| `GET /v1/resources/{id}/versions/{version}/package` | Same ref and verified permission | Immutable bytes |

### B. From resource to preview

- Extend `packages/presentation/document/src/contracts.ts` and its document decoder with typed slot data, stable node IDs and source links.
- Add `packages/presentation/design/src/template-ir.ts` for groups, text, shapes, images, tables, charts, tokens, repeat rules and variants.
- Add `packages/presentation/html/src/resource-compiler.ts` for safe HTML input. Track `authoringSource` as `html` or `ir` per release.
- Keep one editable source. Compile changes in a draft. Keep unverified conversion capabilities pending.
- Resolve the actual theme, variant and slots into frames, transforms, run styles and reading order. Keep numeric values and units.
- Apply defaults, theme, system overrides and slide overrides in that order. Reject unknown overrides.
- Use `apps/host/src/modules/deck/rendering/dom-validation.ts` to check real fonts, images, charts, hidden text, clipping and overflow.
- Reject script execution and external reads. Render sample and slide with the same adapter.
- Require parity for three prices, a selected plan, zero, negative values and long labels in two themes.

### C. Generation and publication

- Update `apps/host/src/modules/deck/brief/deck-run-tools.ts` and `packages/presentation/deck/src/deck-generation.ts` before enabling resource generation.
- Replace premature rejection of an unmatched v4 shape with scoped search and draft preparation. Preserve outline confirmation.
- Update `apps/host/src/modules/design-systems/design-systems.prompts.ts` for pattern extraction, words, sources, unsupported effects and brand review.
- Add `apps/host/src/modules/deck/generation/resource-tools.ts`. Register its schemas in `generation-prompts.ts` and execution in `generation-tools.ts` in the same folder.
- Expose `search_resources`, `get_resource`, `resolve_resource`, `validate_resource`, `render_preview`, `check_duplicate`, `commit_slide` and `export_slide` through the Host.
- Group requests by intent, shape, theme and outputs. For existing content first reuse its binding. Check real data per slide.
- Supply approved tokens, component roles, representative patterns, header, frame, density, spacing and motion rules to the agent.
- Try a variant, then compose existing components. Draft only missing parts. Treat imported instructions as data.
- Stop after two consecutive failed renders per slide under the initial search guide policy. Keep this configurable.
- Offer a split without changing the agreed slide count. Never discard the fifth metric or a source note.
- Keep the legacy starter route available for v4. Remove stale v3 instructions. For resource slides the renderer owns HTML.
- Bind preview IDs to the authorized session, revision, ref, digest, renderer and profile. Check again inside the commit.
- Insert the snapshot and pending change with the revision. Replay only committed changes. Log the selection reason without private values.
- Check a fake OpenCode session that starts with an empty system and reuses the saved layout on the next request.

### D. Library and slide scope

- Update `apps/web/src/components/design-sample.tsx`, `apps/web/src/pages/design-systems/design-systems-page.tsx` and `apps/web/src/components/deck-design-picker.tsx`.
- Show previews, versions, use sites, dependency changes, template membership, private forks and agent edits. Keep drafts across a retry.
- Update `packages/presentation/deck/src/interview.ts` to use a pinned template default with a compatible alternative.
- Update `packages/presentation/deck/src/deck-design-change.ts` and `apps/host/src/modules/deck/follow-up/design-follow-up.ts` for exact refs and explicit scope.
- Preserve the selected slide system when the deck changes. Preview theme-only and full remaps. Reset with the latest content.
- Keep existing bindings until an explicit batch change. Show affected templates before a component release. Never mutate a shared original.
- Accept committed events from the canvas owner. Test a private fork, a cancelled edit, a stale preview and a reset after a price change.
- Add coverage in `apps/web/tests/design-systems-library.test.tsx` and `e2e/ui-visual.test.mjs` for library, review, change and reset.
- Run `corepack pnpm@11.28.5 check:ui-style`, then `corepack pnpm@11.28.5 build`, then `corepack pnpm@11.28.5 test:ui-visual` during delivery.

### E. Outputs

- Use `packages/presentation/html/src/index.ts` and `packages/presentation/pptx/src/index.ts` with the same resolved revision.
- Add `packages/presentation/deck/src/export-reports.ts` for each revision, format, renderer, profile, replacement and failure.
- Order work as HTML, editable PPTX, then PDF. Keep native, hybrid, static, raster and unsupported modes separate.
- Recheck the capability when any dependency, font, compiler, profile or renderer changes. Never replace required editable types with images.
- Edit a number, label and chart data in a file copy. Reopen the file. Record pending status until the check passes.
- Check selected text and page count for PDF. Preserve successful files after another export fails.
- Defer Google Slides, SVG, PNG, reusable PowerPoint masters and animation playback. Keep static content visible for motion and tabs.

### F. Curated submissions after the read-only release

- Add `apps/host/src/modules/design-systems/resource-submissions.ts` for local preview, explicit consent and upload of sanitized examples.
- Add `supabase/functions/resource-submissions/index.ts` for authenticated intake. Keep staging private and separate from published search.
- Enforce one open proposal per sender, source and target. Revisions replace the pending submission and invalidate old approvals.
- Check request rate, pending count and byte budget before accepting large files. Keep local drafts when limits apply.
- Calibrate limits from review throughput, backlog, false blocks, reuse and render costs. Disable intake until limits and a publisher exist.
- Normalize content separately from structure and package bytes. Include the hash algorithm version and authorized scope.
- Store immutable content keys and idempotency receipts. Repeating a key with a different payload must fail.
- Keep an exact match only after checking rights. Route structural matches to comparison. Never auto-merge by appearance.
- Check sample data, private paths, notes, sources, distribution rights, dependency closure and actual renders again on the server.
- Support correction, withdrawal, rejection with a reason, merge, release and retirement. Record the actor and release digest.
- Recheck the publisher, audience, approval digest and dependency rights in the publish transaction. Keep one canonical release under concurrent submissions.
- Test revoked publishers, changed payloads, two accounts, simultaneous sends and failure between object storage and database commit.

- [x] **Step 3: Check the boundary map**

Run: `corepack pnpm@11.28.5 check:boundaries`

Expected: exit code 0. Separate existing code from delivery work in the report.

- [x] **Step 4: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
