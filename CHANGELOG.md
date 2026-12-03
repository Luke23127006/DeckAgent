# Changelog

Notable changes to this repository. The newest changes are at the top.

## [Unreleased]

### Added
- **Composer and deck interview:** the composer has a Chat or Deck mode chip and one + menu for files, public sources and the deck options. The deck interview asks one question at a time above the composer, with the choices as radio rows, the answered questions as pills, a Skip link and the next topics beside Next, and sends the chosen answers as structured `answers` (FR-021.d, FR-021.e), and the Tavily key is set in Model settings like a provider key.
- **Workspace tree and page:** the sidebar lists each workspace with its chats under a thin line, and a press on a workspace name makes it the workspace in use and opens its page: the name, the folder, a composer for a new chat and the chats with their dates. The sidebar width can be dragged (200 to 480 pixels, double press resets). A removed workspace moves its chats to the default workspace, and opening a chat of another workspace makes that workspace the one in use. Every row has a menu that acts on its own workspace, a folder that cannot be read shows a mark and "Check folder" in the row and a note on the page, the rail keeps the icon of each workspace, and a long name ends in an ellipsis. FR-071.e changes and FR-071.g is new.
- **Direct Editing:** integrate HTML slide editing into UI V2. Add manual save, slide reordering, marked regions, and local formatting controls.
- **Animated backgrounds:** the Settings menu of the Browser offers a background behind the glass window: Default (the static gradient), Koi pond, Night rain, Firefly forest, Starry sky and Cherry blossom. Each one has a light and a dark design, pauses when the tab is hidden, draws one still frame for reduced motion and runs at about 30 frames a second. The Host keeps the choice: `GET` and `PUT /api/preferences` carry `background` next to `theme`, a write may send one or both, and `/theme.js` sets `data-background` before the first paint. The drawing code comes from the `feat/b-01/ui` branch.
- **Code layout:** add `scripts/format-layout.mjs` with `isLayoutTarget`, `formatLayout` and `listDenseBodies`, plus the command modes `--check`, `--write` and `--dense` that add the missing blank lines between imports, top-level declarations and class members and list the dense function bodies.
- **Browser in React:** add the seven-phase plan in `docs/build/refactor/web-react/`, pin the React, Vite, TanStack Query, Tailwind CSS, shadcn/ui, Vitest and MSW toolchain, and add the typed API client, the change feed hooks and the React shell with declarative routes.
- Split `packages/session/persistence/` into `apps/host/src/db/` (schema v9 `(owner_kind, owner_id)` and `SqliteRunStore`) and the chats and attachments module stores, and remove `@deckagent/session-persistence`.
- Route Host requests through RunController and OpenCodeAgentRuntime. Remove legacy request and deck workflow wrappers.
- Publish committed Brief, Outline and deck versions through session change notices. Suppress replay notices and isolate observer failures.
- Add schema 3 preferences versioning, change notices and strict write validation, reject stale writes with `PREFERENCES_STALE`, and move research into a Host module whose controls follow preferences notices.
- **Host modules and change notices:** move `workspaces`, `chats` and `providers` into `apps/host/src/modules/`, publish `ChangeNotice` values (`workspaces`, `chats`, `providers`) through `GET /api/changes`, refuse stale writes with `409 WORKSPACES_STALE` and `409 PROVIDERS_STALE`, and refresh Browser lists from those notices.
- **Host package and HTTP edge:** add `@deckagent/host` (`apps/host/`), serve every route through Express 5.2.1, and record 15 shared HTTP behaviors in `e2e/http-edge.test.mjs` before the move.
- **Boundaries and tooling:** add `@deckagent/host-contracts`, `check:boundaries` (with `module-private-import` and `module-cycle` rules and negative fixtures), `scan:module-design`, `check:docs` and `test:local-foundation`; enable the TypeScript safety and import-restriction rules in `.oxlintrc.json`.
- **Use cases and architecture:** add the use case index, the six area files with an independent baseline, the gap analysis against OWASP ASVS 5.0.0 and the OWASP Top 10 for LLM Applications 2025, `docs/UCs/quality-attributes.md`, and the agent core contracts with ADR-001 to ADR-004 (Accepted).
- **Skills:** add `review-change`, `correct`, `commit`, `commit-push`, one `test-design` skill with a reference file for each test technique and activity, and skills for UI design review and use case and architecture writing; `write-implementation-plan` limits each plan README and task file to 15,000 bytes and keeps task reports to summary and failure lines.
- **Deck generation:** add HTML Basic version 3 with seven controlled layouts, image search through Commons and Pexels with licence evidence, credits and per-image attempt history, resumable image progress, continuation of a confirmed Deck, and presenter notes with a Host closing report. Image generation stays deferred in [issue 106](https://github.com/Luke23127006/DeckAgent/issues/106).
- **Attachments, sources and approvals:** add Tavily research, bounded attachment preparation, revisioned streaming uploads, saved approvals, and the request-scoped loopback MCP bridge that keeps native OpenCode tools denied.

### Changed
- **Model settings dialog:** `/settings` opens as a dialog over the chat, which stays mounted behind it. A list of saved providers, providers to add and Tavily with key marks and labels sits beside the form; model IDs are chips, the connection fields are in a Connection disclosure, a key error shows under the key field, and with no saved provider the dialog lists the providers to add. The theme switch is only in the Settings menu.
- **English source:** write all Browser text, Host and deck messages and source comments in English (ASD-STE100), and block Vietnamese text in `apps/*/src` and `packages/**/src` with `check-source-language` in `pnpm lint` and the post-edit hook.
- **Code layout:** format every source file with Biome, so `format:check` accepts all 312 files.
- Rename the workspace store to `SqliteWorkspaceStore`, convert `WorkspaceService` to a class wired into the workspace routes, and enable `role-file-symbol` for `workspaces`.
- Render every Browser screen with React (Settings, workspaces and the chat list, the conversation and requests, the deck screens) and decode each response through the contracts package. Remove the legacy Browser folder `apps/web/src/browser/` and its second TypeScript project, so `apps/web/` depends only on the contracts package and `check:boundaries` applies `browser-node-import` to all of `apps/web/src/`. The legacy transport clients are now the HTTP test driver in `e2e/fixtures/browser-driver/`.
- Reduce the Host `server.ts` to startup, shutdown, configuration and wiring. Move run failure statuses to `http/error-handler.ts`, the admission allowlist to `RunController`, settings to `modules/settings/`, the storage layout and credentials to `storage/`, and rename the chat database to `ChatDatabase` and `DatabaseError` so `db/` maps no HTTP status. Narrow each Host barrel to the exports that other folders use.
- Refactor the Host deck module into capability folders behind `DeckService`, `DeckWorkflowError`, `DeckChats` and `DeckAttachments`, move deck run planning out of `server.ts`, remove the `chatSessions` adapter by splitting `ToolSessionStore`, and enable `role-file-symbol` for `deck`.
- Refactor attachment storage and errors behind `AttachmentService`. Preserve HTTP responses and separate chat access from attachment metadata.
- Serve the Vite output in `apps/web/dist` from the Host with an SPA fallback and a dynamic `/theme.js`, and remove `loadWebAssets`, `apps/web/src/index.ts` and the Host dependency on `@deckagent/local-web`.
- Replace the chat operation functions with `ChatService` and `ChatRequestService`, move the chat error class, the error map and the conversation contribution into their own files, and narrow `modules/chats/index.ts` to the symbols that other modules use.
- Add Zod chat and approval body decoders in `@deckagent/host-contracts`, and split `apps/host/src/modules/chats/message.ts` into `message-validation.ts` and `chat-text.ts`.
- Move deck routes, deck workflows and image and rendering adapters into the Host deck module, and session activity and request reads into chats. Keep the deck package boundary and remove the old management contracts.

### Fixed
- **Editor recovery:** keep drafts when slides change. Apply save responses to their original slide. Retry failed saves with the same batch and edit ID.
- **Browser checks:** scope Settings assertions to the open dialog. Pin visual test rendering while keeping approved screenshots unchanged.
- **Theme reveal:** a theme choice in the Settings menu shows at once and opens as a circle from the pressed point, as before the move to React. The saved theme shows again when the Host refuses the write.
- Share one strict Brief schema between Host validation, Browser decoding and model tools; validate layout capacities before image search; report exact field errors and derived layout blockers.
- Reuse request-scoped web images on layout retries, register concurrent identical image calls once, and explain that web images are already attached.
- Write MCP responses with native Node HTTP framing so the pinned OpenCode client can read tool replies.
- Keep Chat and Create deck guidance, research permissions and Outline revision targets aligned, with the interface layout and theme unchanged.

### Removed
- Remove the New chat button, the Recents list and the chat search from the sidebar, because every chat belongs to a workspace.
- Remove `apps/web/src/ui-assets.ts`, the Node dependencies of `@deckagent/local-web`, `@deckagent/workspace-registry`, `@deckagent/browser-runtime`, the legacy Agent Loop and the Cordis runtime.
