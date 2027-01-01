# Agent core

Đọc file này để biết lõi agent của DeckAgent gồm những contract nào, các thành phần phối hợp ra sao trong một run, và vị trí cài đặt của từng thành phần trong code.

Các contract trong file này có trạng thái `Accepted` và đã được cài đặt. Quyết định kiến trúc được tóm tắt ở cuối file; chi tiết Direct Editing nằm trong [Direct Editing](direct-edit.md).

## Thành phần và ranh giới

```mermaid
flowchart LR
  MOD["Service của module khởi chạy"] --> LIFE["Vòng đời run (runs/lifecycle/)"]
  LIFE --> PREP["Chuẩn bị run (runs/preparation/)"]
  PREP -. "gọi" .-> CONTRIB["Contribution của module"]
  LIFE --> BUDGET["Ngân sách (runs/budget/)"]
  LIFE --> RTPORT["Port AgentRuntime"]
  RTPORT --> OPENCODE["OpenCode (runtimes/opencode/)"]
  RTPORT --> CLAUDE["Claude Code (runtimes/claude-code/)"]
  RTPORT --> CODEX["Codex CLI (runtimes/codex/)"]
  CLAUDE --> BRIDGE["Tool bridge (runtimes/tool-bridge.ts)"]
  CODEX --> BRIDGE
  OPENCODE --> BRIDGE
  MCP["External MCP (modules/mcp/)"] -- "Host-proxied stdio/http/sse" --> BRIDGE
  STORE["Store của module"] -- "notice thay đổi" --> FEED["ChangeFeed (http/)"]
  FEED -- "SSE" --> WEB["Browser"]
```

| Phần | Trách nhiệm | Code hiện tại |
| --- | --- | --- |
| `runs/lifecycle/` | Admit run, rule mỗi owner một run đang chạy, giới hạn số owner đang chạy, event log, approval nhiều scope, stop, pass tiếp theo, retry an toàn, `ToolLoopGuard`, pause/continue, terminal status | `apps/host/src/runs/lifecycle/run-controller.ts`, `apps/host/src/db/run-store.ts` |
| `runs/preparation/` | Gọi contribution, gộp instruction, tool set và resource thành `RunInput` | `apps/host/src/runs/preparation/index.ts` |
| `runs/budget/` | Đọc usage và dừng run khi vượt giới hạn | `apps/host/src/runs/budget/index.ts` |
| `runs/ports.ts` | Các type trong [Contract](#contract), gồm `RuntimeRegistry`, `createRuntimeRegistry`, `RunGrantHooks` và `RuntimeAuthProbe` | `apps/host/src/runs/ports.ts` |
| `runtimes/opencode/` | Implement `AgentRuntime` cho OpenCode; kiểm tra semver `>=1.19.0 <2.0.0`, cấu hình cô lập và `small_model` | `apps/host/src/runtimes/opencode/` |
| `runtimes/claude-code/` | Implement `AgentRuntime` cho Claude Code CLI subscription | `apps/host/src/runtimes/claude-code/` |
| `runtimes/codex/` | Implement `AgentRuntime` cho Codex CLI subscription | `apps/host/src/runtimes/codex/` |
| `runtimes/tool-bridge.ts` | Loopback MCP server dùng chung cho mọi runtime: bearer riêng cho từng request, giới hạn body 4 MiB, timeout 30 giây, JSON Schema đầy đủ và `AbortSignal` cho từng lời gọi tool | `apps/host/src/runtimes/tool-bridge.ts` |
| `modules/mcp/` | Cấu hình external MCP server (stdio/http/sse), secret trong `CredentialStore`, OAuth 2.1 và contribution `mcp__<server>__<tool>` | `apps/host/src/modules/mcp/` |
| `tools/policy/url-policy.ts` | `fetch_url` an toàn SSRF: chỉ HTTPS, DNS trả về địa chỉ công cộng, chặn private/link-local và redirect ra ngoài | `apps/host/src/tools/policy/url-policy.ts` |
| `ChangeFeed` trong `http/` | Chuyển change notice từ store tới Browser | `apps/host/src/http/change-feed.ts` |

`runs/` không import module, Express, SQL driver hay adapter trong `runtimes/`. Module dùng type trong `runs/ports.ts` và public operation của `runs/`. Composition root `server.ts` tạo adapter, store và contribution, rồi truyền chúng vào `runs/`. Xem thêm [Project Structure](../conventions/project-structure.md).

## Lưu trữ và các module phối hợp

| Database | Schema | Nội dung |
| --- | --- | --- |
| `sessions.sqlite` | v12 | `sessions` thêm `permission_mode` (`ask`/`auto-read`) bên cạnh `title`, `title_source`, `pinned_at`, `archived_at`; `drafts` thêm `mode` (`chat`/`deck`/`plan`/`research`) và `mcp_server_ids`; `request_approvals` tái tạo với operation `read-file`/`mcp-tool-call`/`web-fetch`, `metadata`, `decision_scope`, `guidance`; bảng `session_grants`; FTS5 `sessions_fts`/`messages_fts`; `requests` có status `'queued'`, `queue_order`, `queued_payload`. |
| `workspaces.sqlite` | v4 | Bảng `workspace_linked_folders` (tối đa 10 thư mục liên kết mỗi workspace) và `workspace_grants` (`read-file`/`mcp-tool-call`/`web-fetch`, scope duy nhất) bên cạnh `workspaces`, `recent_folders` (tối đa 8 thư mục gần nhất), `registry_state` và `change_versions`. |
| `web.sqlite` | v4 | Providers, research, preferences (`sendKey`, `notifications`, `defaultModel`, `utilityModel`, `allowedLocalHosts`, `favoriteModels`, `onboardingDismissed`), `mcp_servers`, `mcp_oauth_clients` và `change_versions` (gồm topic `mcp`). |
| `decks.sqlite` | v10 | Brief, outline, deck, publication, generation và prepared image của module deck. |

**Xoá chat nhiều store và nhiều runtime.** `ChatService.delete(sessionId)` không import store hay runtime của module khác. Nó dừng run đang chạy và chờ owner rảnh qua `ChatRuns.stopAndWaitIdle(owner)`, xoá draft, attachment và file qua `ChatAttachmentCleanup.deleteChat(sessionId)`, xoá các dòng của `sessions.sqlite` theo thứ tự khoá ngoại từ dưới lên trong một transaction (`drafts` → `sources` → `attachments` → `research_sources` → `request_research` → `source_reads` → `request_approvals` → `request_events` → `requests` → `runtime_bindings` → `session_grants` → `messages` → `sessions`, cùng `sessions_fts`/`messages_fts`), xoá dòng và file của deck qua `ChatDeckCleanup.deleteChat(sessionId)`, rồi gọi `deleteOwnerData('chat:<sessionId>')` trên mọi runtime trong `RuntimeRegistry`. Một runtime lỗi không chặn việc xoá các runtime còn lại hay kết quả xoá chat; `server.ts` ghi lỗi đó vào diagnostics qua `reportFailure`. `deleteOwnerData` không bao giờ xoá `<runtimeRoot>/shared/`; lúc khởi động, `sweepOrphanOwnerDirs` của từng adapter xoá các thư mục chat mồ côi.

**Runtime subscription và tool bridge.** `RuntimeRegistry` mặc định là `opencode` và đăng ký thêm `claude-code` và `codex`. Mỗi `RuntimeStatusView` có `id`, `label`, `kind` (`byok` hoặc `cli-subscription`), `available`, `authStatus` (`ok`/`missing`/`unknown`/`not-applicable`), `authHint`, `reason`, `detail` và `models`; `GET /api/settings` trả cả `runtime` mặc định lẫn `runtimes`, còn `POST /api/settings/runtime/check` rescan một runtime theo `runtimeId` hoặc toàn bộ và trả `{ runtime, runtimes }`. Model của `claude-code`/`codex` được chọn không cần provider BYOK; `ProviderResolver` trả `auth: { kind: 'cli-native' }`. Khi chọn run, `RunController` lấy runtime theo `selection.runtimeId` và trả `RUNTIME_UNAVAILABLE` nếu không có. Cả ba adapter dùng chung `runtimes/tool-bridge.ts`: một loopback HTTP server tại `127.0.0.1`, bearer token ngẫu nhiên mới cho mỗi run, kiểm tra `Host`, từ chối `Origin`, body JSON tối đa 4 MiB, `requestTimeout`/`headersTimeout` 30 giây, truyền nguyên JSON Schema lồng nhau (kể cả `properties`, `required`, `additionalProperties`, `enum`, `minimum`/`maximum`), và chuyển `AbortSignal` của run hoặc của từng lời gọi vào executor. Bridge bị thu hồi ngay khi attempt kết thúc hoặc run bị abort; process con không nhận quyền gọi tool ngoài bridge này.

**OpenCode, semver và utility model.** Adapter OpenCode chỉ chấp nhận version thỏa `>=1.19.0 <2.0.0` (bỏ qua hậu tố prerelease/build), version pin là `1.19.5`; executable lỗi hoặc version ngoài khoảng trả `RUNTIME_VERSION_UNSUPPORTED` kèm `detail.version`. `WebPreferences.utilityModel` (cùng `runtimeId`, `provider`, `model`, `reasoningEffort` tuỳ chọn) được lưu trong `web.sqlite`; khi model đó selectable trên OpenCode, `ProviderService.runSettings` gắn `utilityProvider` một lần (không đệ quy). `runtimeConfiguration` đặt `small_model` thành `deckagent/small` khi utility model cùng route với model chính, hoặc provider `deckagent_small/small` với key riêng trong `DECKAGENT_SMALL_PROVIDER_KEY` khi khác route; key chính vẫn chỉ xuất hiện qua `{env:DECKAGENT_PROVIDER_KEY}`. Windows `.cmd`/`.bat` shim của CLI được chạy qua `cmd.exe` với tham số escape đầy đủ, không dùng shell cho file thực thi trực tiếp.

**Credential store và Windows DPAPI batch.** Mọi key, token MCP và OAuth 2.1 chỉ được lưu qua `CredentialStore` dưới dạng reference `cred-...`; SQLite chỉ giữ reference. Trên Windows, `ProtectedFileCredentialStore` mã hoá bằng CurrentUser DPAPI: secret đi qua stdin của PowerShell, không nằm trong command line, và mỗi file `.key` chỉ chứa byte đã bảo vệ. `readMany(references)` đọc nhiều reference trong một tiến trình PowerShell (mỗi entry có kết quả riêng nên một mục hỏng không làm mất các mục đọc được) và giữ cache secret trong bộ nhớ; diagnostics export đăng ký secret sống theo một batch `readMany` thay vì đọc từng key. Nơi không có protected store thì `persistent = false` và việc lưu secret bị từ chối, không bao giờ ghi plaintext.

**External MCP, OAuth 2.1 và callback công khai.** `modules/mcp/` quản lý tối đa 20 MCP server trong `web.sqlite`; secret env/header nằm trong `CredentialStore`, view chỉ trả tên key (`envKeys`, `secretEnvKeys`, `headerKeys`, `secretHeaderKeys`). Host kết nối server qua `stdio`, Streamable `http` hoặc `sse`; `createMcpContribution` chỉ đưa các server đã bật và được chọn vào run, expose tool theo namespace `mcp__<server>__<tool>` (tối đa 100 tool mỗi server và 200 tool mỗi run), giữ JSON Schema đầy đủ, giới hạn text 64 KiB, redact secret, thêm câu cảnh báo untrusted data và bọc mọi lời gọi trong approval `mcp-tool-call`. OAuth 2.1 gồm discovery protected-resource (RFC 9728) và authorization server (RFC 8414/OIDC), dynamic client registration (RFC 7591) được cache trong `mcp_oauth_clients` (client secret trong `CredentialStore`), PKCE S256, resource indicator (RFC 8707), state một lần dùng TTL 10 phút, chỉ HTTPS cho endpoint từ xa (HTTP loopback chỉ cho MCP loopback), refresh token single-flight 60 giây trước hạn và lưu token bundle trong `CredentialStore` (không bao giờ trong SQLite). `http/app.ts` chỉ mở ngoại lệ Bearer cho đúng tập `publicCallbackPaths` của Host, hiện chỉ `/api/mcp/oauth/callback` và chỉ với `GET`: vẫn kiểm tra `Host`, từ chối `%` trong path, giữ security headers và trả HTML tĩnh không có script. Mọi route khác vẫn cần Bearer token và không nhận query string.

**Approval nhiều scope, permission mode và composer mode.** Operation của approval là `read-file`, `mcp-tool-call` hoặc `web-fetch`; quyết định là `allow-once`, `allow-chat`, `allow-workspace`, `link-folder` hoặc `refuse` kèm `guidance` tuỳ chọn (tối đa 500 ký tự, trả lại model dưới dạng `STEP_REFUSED: <guidance>`). `scopeKey` của `read-file` là `read-file:<folder>`, của `mcp-tool-call` là `mcp:<server>:<tool>`, của `web-fetch` là `web-fetch:<host>`. `allow-chat` ghi vào `session_grants`, `allow-workspace` ghi vào `workspace_grants`, `link-folder` thêm thư mục vào `workspace_linked_folders` (tối đa 10, qua `FolderPolicy` như workspace folder) rồi cho phép bước đọc. `RunController` kiểm tra grant trước khi tạo approval và `RunGrantHooks` nối các store này ở composition root. `permissionMode` của chat (`ask` hoặc `auto-read`) được lưu trên `sessions.permission_mode`; ở `auto-read`, bước `read-file`, `web-fetch` và `mcp-tool-call` có `readOnlyHint: true` tự chạy, còn tool có thể sửa dữ liệu vẫn hỏi. Composer `mode` (`chat`/`deck`/`plan`/`research`) được lưu trong draft, request và payload hàng đợi. `plan` thêm instruction chỉ đọc, chặn ngay tool có `readOnlyHint !== true` (trừ `read-file`/`web-fetch`) và từ chối request có `deck`/`continueDeck` bằng HTTP 403 `PLAN_MODE_READ_ONLY`; `research` bật preflight public research và `webFetch = true`. `read_external` và các bước ngoài workspace gửi metadata `folderPath` để UI có thể đề nghị `link-folder`; multi-root `SourceAccess` đọc được file trong workspace folder và các thư mục liên kết (`@linked/<name|id>/...`), vẫn chặn D4 (`.env*`, `*.pem`, `*.key`, `~/.ssh`, ...) trước khi hỏi approval.

**Đa search provider, `fetch_url` và URL context.** `ResearchSettings.provider` thuộc `tavily`/`brave`/`exa`/`searxng`; cấu hình lưu trong preferences `research` (provider, `freeOnly`, `baseUrl` cho SearXNG, reference key trong `CredentialStore`). Tavily có cờ `freeOnly` (mặc định mới là `false`, payload cũ không có cờ giữ `true`); Brave/Exa dùng endpoint cố định, không redirect; SearXNG chỉ nhận HTTPS hoặc HTTP loopback/`allowedLocalHosts`. Mỗi lần `research_public` ghi `ResearchSource` với đúng `provider` vào `research_sources`. `fetch_url` chỉ có khi grant research và `webFetch` (hoặc research đã cấu hình), cần approval `web-fetch`, tối đa 5 URL khác nhau mỗi lượt, phân trang bằng `nextCursor` mà không gọi lại mạng; Host chỉ cho HTTPS không credentials/port, phân giải DNS và từ chối mọi địa chỉ không công cộng (kể cả `127.0.0.0/8`, `169.254.0.0/16`, `10/8`, `172.16/12`, `192.168/16`, IPv6 private/link-local), kiểm tra lại từng redirect (tối đa 3), giới hạn 2 MiB text/5 MiB PDF và cắt 64 KiB. `ContextRef { kind: 'url' }` dùng cùng `WebFetcher` khi chuẩn bị run, chèn tối đa 5 trang vào `<attached-web-page url="..." title="...">` (tối đa 24 KiB mỗi trang) với câu nhắc coi là dữ liệu untrusted; URL lỗi hoặc bị chặn thành `unavailable="true"` và không làm failed run.

**File workspace chỉ đọc và chính sách D4.** Ba route `POST /api/workspaces/:workspaceId/files/{list,search,preview}` gọi `WorkspaceFileService`; service dùng port `WorkspaceFileAccess` do `apps/host/src/tools/sources/workspace-files.ts` hiện thực và được `server.ts` tiêm vào để giữ ranh giới `modules/ -> tools/`. Port dựa trên `source-access.ts` và `AttachmentParser`. Cả Browser lẫn Agent tool chặn `.env`, `.env.*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `.git/config`, `id_rsa`, `id_ed25519`; bỏ kiểm tra `stat.nlink !== 1n` cho thao tác đọc để hardlink của pnpm/OneDrive/Dropbox đọc được; cho phép symlink nội bộ khi `realpath` vẫn nằm trong thư mục workspace và từ chối symlink trỏ ra ngoài (`SOURCE_OUTSIDE_WORKSPACE`, HTTP map thành `403 WORKSPACE_FILE_FORBIDDEN`). Giới hạn: `list` 500 mục mỗi thư mục và ẩn thư mục bị ignore/`.gitignore`; `search`/`find_sources` 200 kết quả với độ sâu 12 và tối đa 10.000 mục; `search_sources` 100 kết quả, bỏ file nhị phân và file lớn hơn 512 KiB; `preview` tối đa 64 KiB văn bản.

**Draft SQLite và upload đồng thời.** `SqliteDraftStore` lưu draft trong bảng `drafts` của `sessions.sqlite` (gồm `text`, `attachment_ids`, `marked_regions`, `context_refs`, `public_research`, `revision`, `updated_at`) nên draft còn sau khi khởi động lại Host. `revision` chỉ tăng khi người dùng sửa draft (`save`, `appendAttachment`, `removeAttachment`, `clear`); bộ đếm notice trong bộ nhớ tăng cả khi attachment chuẩn bị xong qua `touch()`, nên tiến trình nền không gây `DRAFT_CONFLICT`. `AttachmentService.upload` khoá ngắn theo từng chat cho bước đăng ký DB/draft rồi nhả khoá khi stream byte và parse; nhiều upload song song vì vậy không đụng `revision` của nhau. Lúc khởi động, `AttachmentFileStore.open` chạy `recover()` với TTL 7 ngày (`7 * 86_400_000 ms`): giữ draft/attachment chưa gửi còn trong hạn, xoá draft/attachment chưa gửi quá hạn cùng file `.bin`/`.parsed`, luôn dọn file tạm `.part`/`.parsed-part` mồ côi và đánh dấu attachment `preparing` bị gián đoạn thành `rejected` với `HOST_RESTARTED`.

**Providers, preferences, system info và diagnostics export.** Provider có 12 preset dựng sẵn (`openai`, `anthropic`, `google`, `deepseek`, `openrouter`, `azure`, `ollama`, `lmstudio`, `vllm`, `xai`, `mistral`, `groq`), gồm Azure (`protocol: 'azure'`, `apiVersion` mặc định `2024-10-21`, header `api-key` và query `api-version`) và ba preset local không cần key; custom provider được đổi protocol nhưng vẫn cần key khi rời `chat-completions`, còn built-in có thể đổi `baseUrl` và reset về `defaultBaseUrl`. `allowedLocalHosts` cho phép URL `http:` tới đúng host/IP LAN khai báo, không nhận wildcard. `PUT /api/preferences` nhận `theme`, `background`, `sendKey`, `notifications`, `defaultModel`, `utilityModel`, `allowedLocalHosts`, `favoriteModels`, `onboardingDismissed`; model đầu tiên được thêm tự đặt `defaultModel` nếu chưa có, và `POST /api/sessions` dùng `defaultModel` selectable trước `lastSelection`. `GET /api/settings` trả `preferencesVersion`, `providersVersion`, `allowedLocalHosts`, `mcpSummary`, `builtIns` và các field mặc định đã chuẩn hoá. `DiagnosticsLogBuffer` giữ tối đa 1.000 entry log đã che secret trong bộ nhớ. `GET /api/system/info` chỉ đọc kích thước `db/`, `files/attachments`, `files/decks`, `files/runtime` và trạng thái runtime. `GET /api/diagnostics/export` tạo file `.zip` tối đa 2 MiB gồm đúng bốn entry `system-info.json`, `settings-summary.json`, `workspaces-summary.json`, `logs.jsonl`; trước khi ghi, service đăng ký lại các secret đang sống theo batch (provider key, Tavily/search/MCP secret và OAuth access/refresh token) và che mọi provider key, search key, MCP secret, OAuth token, bearer token, API key và secret dạng chuỗi; nếu bundle vượt giới hạn, các log cũ nhất bị bỏ trước.

## Contract

### Owner và kế hoạch run

```ts
// apps/host/src/runs/ports.ts
export type RunOwnerKind = 'chat'

export interface RunOwner {
  readonly kind: RunOwnerKind
  readonly id: string
}

export type SourceKind = 'workspace-files' | 'attachments' | 'research'

export interface RunGrants {
  readonly publicResearch: boolean
  readonly sourceKinds: readonly SourceKind[]
  readonly mode?: 'chat' | 'deck' | 'plan' | 'research'
  readonly permissionMode?: 'ask' | 'auto-read'
  readonly mcpServerIds?: readonly string[]
  readonly webFetch?: boolean
}

export interface RunPlan {
  readonly owner: RunOwner
  /** ID đã cấp trước, ví dụ khi xác nhận deck. Khi không có, runs/ tạo ID. */
  readonly requestId?: string
  readonly input: string
  readonly selection: ModelSelection
  readonly grants: RunGrants
  readonly stepLimit: number | 'none'
  readonly contributions: readonly RunContribution[]
  next?(result: RunResult): Promise<RunPlan | undefined>
  closingText?(status: TerminalStatus): string | undefined
}
```

`ModelSelection` và `TerminalStatus` nằm trong `packages/contracts/src/requests.ts`. `ModelSelection` mang thêm `runtimeId?` và `reasoningEffort?`; `TerminalStatus` gồm `'paused' | 'completed' | 'failed' | 'stopped' | 'interrupted'`, và `RunStopReason` là `'step-limit' | 'budget-exceeded'`. Module chats tạo `RunPlan` với `owner = { kind: 'chat', id: sessionId }`. Module deck tạo `RunPlan` cho lệnh deck và cho generation, với `sourceKinds` lấy từ nguồn của Brief.

```ts
// packages/contracts/src/requests.ts
export interface ModelSelection {
  readonly runtimeId?: string
  readonly provider: string
  readonly model: string
  readonly reasoningEffort?: ReasoningEffort
}
```

### Contribution

```ts
export interface PreparationContext {
  readonly owner: RunOwner
  readonly requestId: string
  readonly grants: RunGrants
  readonly signal: AbortSignal
}

export interface RunContribution {
  readonly name: string
  contribute(context: PreparationContext): Promise<RunParts>
}

export interface RunParts {
  readonly instructions?: readonly string[]
  readonly tools?: ToolSet
  readonly resources?: readonly RunResource[]
}

export interface ConversationMessage {
  readonly role: 'user' | 'assistant'
  readonly content: string
  readonly unfinished?: true
  readonly attachments?: readonly { readonly attachmentId: string; readonly name: string }[]
}

export type RunResource = { readonly kind: 'conversation'; readonly messages: readonly ConversationMessage[] }
```

`ConversationMessage` có các trường mà `seedPrompt` đọc trong `apps/host/src/runtimes/opencode/history.ts`. `runs/preparation/` gọi contribution đăng ký tại `server.ts` theo thứ tự đăng ký, rồi contribution của `RunPlan` theo thứ tự trong plan. Nó nối instruction theo thứ tự đó, gộp các tool set, và từ chối khi hai tool set có cùng tên tool.

| Contribution | Module | Phần góp | Code hiện tại |
| --- | --- | --- | --- |
| Source tool | `tools/executors/` | Tool set của các nguồn trong `sourceKinds`, kèm `read_external`, `read_research`, `research_public` và `fetch_url` theo grant; multi-root cho thư mục liên kết | `apps/host/src/tools/executors/source-tools.ts` (đăng ký tại `apps/host/src/server.ts`) |
| External MCP | `modules/mcp/` | Đưa tool của MCP server đã bật/chọn vào run dưới dạng `mcp__<server>__<tool>`, mọi lời gọi đều hỏi approval `mcp-tool-call` | `apps/host/src/modules/mcp/mcp.run-contribution.ts` (đăng ký tại `apps/host/src/server.ts`) |
| Lịch sử hội thoại | `modules/chats/` | Resource `conversation` | `apps/host/src/modules/chats/` (đăng ký tại `apps/host/src/server.ts`) |
| Ngữ cảnh hỗn hợp | `modules/chats/` | Chèn inline attachment/file/folder/slide/URL nhỏ và tạo pull pointer cho phần lớn, kèm `contextRefs` | `apps/host/src/modules/chats/context-injection.run-contribution.ts` |
| Lệnh deck | `modules/deck/`, riêng cho run | Instruction deck, staging tool, image tool | `apps/host/src/modules/deck/deck-run-plan.ts`, `apps/host/src/modules/deck/deck-tool-session.ts` |
| Generation | `modules/deck/`, riêng cho run | Instruction generation, generation tool, `GenerationGrant`, `GenerationCapability` | `apps/host/src/modules/deck/generation-run-plan.ts`, `apps/host/src/modules/deck/generation-tools.ts` |

### Tool

```ts
export interface ToolContext {
  readonly owner: RunOwner
  readonly requestId: string
  readonly signal: AbortSignal
  approve(step: ApprovalStep): Promise<boolean>
}

export interface ToolExecutor {
  execute(name: string, args: unknown, context: ToolContext): Promise<ToolResult>
}

export interface ToolSet {
  readonly context: string
  readonly manifest: string
  readonly schemas: readonly ToolSchema[]
  readonly executor: ToolExecutor
}

export interface RunTools {
  readonly context: string
  readonly manifest: string
  readonly schemas: readonly ToolSchema[]
  call(name: string, args: unknown): Promise<ToolResult>
}
```

`ToolSchema`, `ToolResult` và `ApprovalStep` nằm trong `apps/host/src/runs/ports.ts`. `runs/lifecycle/` gắn `ToolContext` vào lời gọi, nên runtime chỉ nhận capability đã gắn.

### Port AgentRuntime

```ts
export interface RunInput {
  readonly owner: RunOwner
  readonly requestId: string
  readonly provider: ProviderRunSettings
  readonly instructions: readonly string[]
  readonly tools?: RunTools
  readonly resources: readonly RunResource[]
  readonly stepLimit: number | 'none'
  readonly signal: AbortSignal
  onApprovalWait(listener: (waiting: boolean) => void): () => void
}

/** Cách một run xác thực với provider: key của Host hoặc phiên CLI subscription. */
export type ProviderAuth = { readonly kind: 'api-key'; readonly key?: string } | { readonly kind: 'cli-native' }

/** Cấu hình provider đã chốt tại admission (FR-042). Host-only: có thể chứa key. */
export interface ProviderRunSettings {
  readonly provider: string
  readonly protocol: ProviderProtocol
  readonly baseUrl: string
  readonly model: string
  readonly key?: string
  readonly auth?: ProviderAuth
  readonly apiVersion?: string
  readonly utilityProvider?: ProviderRunSettings
  readonly reasoningEffort?: ReasoningEffort
  readonly capabilities?: {
    readonly contextWindow: number
    readonly maxOutputTokens: number
    readonly supportsVision: boolean
    readonly supportsReasoning: boolean
  }
}

export type RunEvent = Exclude<RequestEventBody, { readonly kind: 'status' | 'approval' }>

export interface RunUsage {
  readonly modelCalls: number
  readonly inputTokens?: number
  readonly outputTokens?: number
}

export interface RunSink {
  emit(event: RunEvent): Promise<void>
  usage(total: RunUsage): void
}

export type RunErrorCategory =
  | 'provider-auth'
  | 'provider-rate-limit'
  | 'provider-quota'
  | 'provider-network'
  | 'provider-model'
  | 'provider-other'
  | 'context-limit'
  | 'input-unsupported'
  | 'content-blocked'
  | 'timeout'
  | 'stopped'
  | 'runtime-unavailable'
  | 'runtime-config'
  | 'runtime-protocol'
  | 'runtime-incomplete'
  | 'runtime-failed'

export interface RunError {
  readonly category: RunErrorCategory
  readonly code: string
  readonly retryable?: boolean
  readonly detail?: RunErrorDetail
}

export type RunResult =
  | { readonly status: 'completed'; readonly usage: RunUsage; commit?(): void }
  | { readonly status: 'paused'; readonly reason: RunStopReason; readonly usage: RunUsage; commit?(): void }
  | { readonly status: 'failed'; readonly usage: RunUsage; readonly error: RunError; commit?(): void }

export type RuntimeAvailability =
  | { readonly available: true; readonly detail?: RuntimeDiagnosticDetail }
  | {
      readonly available: false
      readonly code: string
      readonly detail?: RuntimeDiagnosticDetail
    }

export interface RuntimeAuthProbe {
  readonly status: RuntimeAuthStatus
  readonly hint?: string
  readonly executablePath?: string
  readonly version?: string
}

export interface AgentRuntime {
  readonly name: string
  readonly kind?: 'byok' | 'cli-subscription'
  readonly label?: string
  availability(): Promise<RuntimeAvailability>
  run(input: RunInput, sink: RunSink): Promise<RunResult>
  rescan?(): Promise<RuntimeAvailability>
  authProbe?(): Promise<RuntimeAuthProbe>
  listModels?(): Promise<readonly ModelDescriptor[]>
  steer?(requestId: string, text: string): Promise<boolean>
  deleteOwnerData?(ownerKey: string): Promise<void>
  sweepOrphanOwnerDirs?(activeOwnerKeys: Iterable<string>): Promise<number>
}

export interface RuntimeRegistry {
  readonly defaultId: string
  get(runtimeId?: string): AgentRuntime | undefined
  list(): readonly AgentRuntime[]
}

export interface RunGrantHooks {
  isGranted?(owner: RunOwner, step: ApprovalStep): Promise<boolean> | boolean
  recordGrant?(
    owner: RunOwner,
    step: ApprovalStep,
    decision: Exclude<ApprovalDecision, 'allow-once' | 'refuse'>,
  ): Promise<void> | void
}

export interface ProviderResolver {
  resolve(selection: ModelSelection): Promise<ProviderRunSettings>
}
```

`RequestEventBody` nằm trong `packages/contracts/src/requests.ts`. `RunEvent` gồm `activity`, `thinking`, `usage`, `text` và `notice`; `activity` có thể mang `startedAt`, `endedAt`, `summary`, `inputPreview`, `outputPreview` và `errorDetail`, còn `notice` có `detail`. Chỉ Host ghi `status` và `approval`. `ApprovalStep` gồm `key`, `operation`, `target`, `reason`, `metadata?`, `scopeKey?`, `readOnlyHint?`; `ApprovalOutcome` gồm `allowed`, `decision?`, `guidance?`. `ProviderRunSettings` nằm trong `apps/host/src/runs/ports.ts`: `providerConfiguration` trong `apps/host/src/runtimes/opencode/provider.ts` đọc `protocol`, `baseUrl`, `model`, key qua `providerKey` (ưu tiên `auth.kind === 'api-key'`, sau đó `key`), `apiVersion`, `utilityProvider`, `reasoningEffort` và `capabilities`. Module providers implement `ProviderResolver` và ghi cả `auth` lẫn `key` khi resolve; selection của `claude-code`/`codex` trả `auth: { kind: 'cli-native' }`. `RuntimeRegistry` do `createRuntimeRegistry` tạo trong `apps/host/src/runs/ports.ts`; `server.ts` đăng ký `opencode`, `claude-code` và `codex` (mặc định `opencode`) và `RunController` chọn runtime theo `selection.runtimeId`, trả `RUNTIME_UNAVAILABLE` khi không tìm thấy. `rescan`, `authProbe` và `listModels` làm mới và chiếu trạng thái runtime cho `GET /api/settings` và `POST /api/settings/runtime/check`; `steer?()` có trong port cho capability điều khiển run đang chạy. `deleteOwnerData?()` xoá thư mục dữ liệu riêng của owner (`<runtimeRoot>/chats/<sha256(ownerKey).slice(0, 32)>`) ở từng runtime và không đụng `<runtimeRoot>/shared/`, còn `server.ts` gọi `sweepOrphanOwnerDirs` lúc khởi động để xoá thư mục mồ côi. `commit?(): void` có trên cả ba variant `completed`, `paused` và `failed`. `RunController` trong `apps/host/src/runs/lifecycle/run-controller.ts` gọi `commit()` sau khi đã lưu terminal status `completed` hoặc `paused`; với variant `failed` mang `commit()`, nó chỉ gọi khi run bị dừng vì vượt budget và được lưu thành `paused` với `stopReason: 'budget-exceeded'`, không bao giờ gọi khi người dùng Stop hay khi run thất bại thông thường. `RunController.approve` áp dụng `plan` mode chặn tool sửa dữ liệu, `auto-read` tự cho các bước read-only, rồi mới tra grant qua `RunGrantHooks.isGranted`; quyết định nhiều scope ghi grant qua `recordGrant` trước khi commit approval.

Port `RunStore` trong `apps/host/src/runs/ports.ts` do `SqliteRunStore` trong `apps/host/src/db/run-store.ts` hiện thực trên `sessions.sqlite` (schema v12). Store khoá rule mỗi owner một run đang chạy bằng unique index `requests_one_active` trên `(owner_kind, owner_id)` với status `active` và `waiting_approval`, và trả `RUN_OWNER_BUSY` khi vi phạm. Request `queued` nằm ngoài unique index này: chúng có `status = 'queued'`, `queue_order` tăng dần và `queued_payload` (input, attachmentIds, markedRegions, contextRefs, publicResearch, deck...), tối đa 10 item mỗi chat (`QUEUE_FULL`). `claimNextQueued` nhận item thấp nhất trong transaction `BEGIN IMMEDIATE` sau khi kiểm tra owner không có run active. Khi run kết thúc `completed` và Host chưa đóng, `RunController` gọi `onOwnerIdle(owner)` để `ChatRequestService.drainNextQueued` chạy item kế tiếp theo FIFO; status `stopped`, `paused`, `failed` và thao tác Stop thủ công không tự drain. `send-now` đưa một item lên đầu, dừng run đang chạy, chờ owner rảnh rồi chạy item đó ngay. `interruptActive()` lúc khởi động chỉ đổi `active`/`waiting_approval` thành `interrupted`, giữ nguyên các item `queued`. `paused` là terminal status: nó giải phóng `requests_one_active` để request tiếp theo có thể admit (ví dụ `continue`), trong khi native session binding vẫn được giữ. Thao tác admit ghi `requests`, `messages` và `attachments` trong cùng một transaction của `SessionDatabase` qua `RunStoreHooks` nối tại `apps/host/src/server.ts`.

### Change notice

```ts
// packages/contracts
export type ChangeTopic =
  | 'deck'
  | 'brief'
  | 'outline'
  | 'draft'
  | 'chats'
  | 'workspaces'
  | 'providers'
  | 'preferences'
  | 'mcp'

export interface ChangeNotice {
  readonly topic: ChangeTopic
  readonly key: string
  readonly version: number
}

export type PublishChange = (notice: ChangeNotice) => void

// apps/host/src/http/
export interface ChangeFeed {
  readonly publish: PublishChange
  subscribe(topic: ChangeTopic, key: string, listener: (notice: ChangeNotice) => void): () => void
}
```

Topic dùng cho cả Host có khoá `'host'`.

## Luồng của một run

```mermaid
sequenceDiagram
  participant M as Service của module
  participant L as runs/lifecycle
  participant S as RunStore
  participant P as runs/preparation
  participant C as Contribution
  participant R as ProviderResolver
  participant A as AgentRuntime
  participant B as runs/budget
  M->>L: start(plan)
  L->>S: admit(owner, plan)
  alt Owner đã có run đang chạy
    S-->>L: RUN_OWNER_BUSY
    L-->>M: RUN_OWNER_BUSY
  else Owner rảnh
    L->>P: prepare(plan)
    loop Mỗi contribution, theo thứ tự
      P->>C: contribute(context)
      C-->>P: RunParts
    end
    P->>R: resolve(selection)
    P-->>L: RunInput
    L->>A: run(input, sink)
    A-->>L: sink.emit(event), sink.usage(total)
    L->>B: usage(total)
    B-->>L: Abort khi vượt giới hạn
    A-->>L: RunResult
    opt Kết quả completed và plan có next
      L->>M: next(result)
      M-->>L: RunPlan của pass tiếp theo
    end
    L->>S: finish(status)
    L-->>M: Terminal status
  end
```

Chỉ `apps/host/src/runs/lifecycle/run-controller.ts` ghi status. Khi pass tiếp theo có, lifecycle chuẩn bị và chạy pass đó trong cùng request. Khi lưu text kết thúc thất bại, status `completed` thành `failed` với `REQUEST_NOT_SAVED`.

Run lỗi có `retryable: true` được thử lại tối đa 2 lần khi chưa có text/thinking người dùng thấy, chưa gọi Host tool và chưa tạo approval. Mỗi lần chờ phát notice `PROVIDER_RETRYING` với `detail: { attempt, maxRetries, delayMs }`. `ToolLoopGuard` phát `TOOL_LOOP_WARNING` khi lỗi lặp lại 4 lần hoặc liên tiếp 5 lần, rồi kết thúc run `failed` với `TOOL_LOOP_HALTED` khi lặp lại 8 lần hoặc liên tiếp 10 lần. Run đạt `stepLimit` với `finishReason: 'tool-calls'` hoặc vượt budget trở thành terminal status `paused` (`stopReason: 'step-limit'` hoặc `'budget-exceeded'`); `POST /api/requests/:requestId/continue` tạo request mới resume native session đã bind, còn `POST /api/sessions/:sessionId/compact` chạy một request tóm tắt và phát notice `CONVERSATION_SUMMARIZED`.

## Map từ code lỗi sang category

| Code | Điều kiện hiện tại | Category |
| --- | --- | --- |
| `PROVIDER_AUTH` | Event lỗi có status `401` hoặc `403`, hoặc tên `ProviderAuthError` | `provider-auth` |
| `PROVIDER_QUOTA` | Event lỗi có status `402`, hoặc tên/messageHint khớp `quota`, `credit`, `insufficient_quota` hoặc `billing` | `provider-quota` |
| `PROVIDER_RATE_LIMIT` | Event lỗi có status `429` | `provider-rate-limit` |
| `CONTEXT_LIMIT` | Tên lỗi khớp `context` hoặc `overflow` | `context-limit` |
| `IMAGE_INPUT_UNAVAILABLE` | Message của provider cho biết model không nhận ảnh | `input-unsupported` |
| `PROVIDER_MODEL_UNAVAILABLE` | Event lỗi có status `404` | `provider-model` |
| `PROVIDER_BAD_REQUEST` | Event lỗi có status `400` | `provider-other` |
| `PROVIDER_HTTP` | Event lỗi có status `500`, `502`, `503`, `504` hoặc `529` (`retryable`) hay status khác từ 100 đến 599 | `provider-other` |
| `PROVIDER_NETWORK` | Tên lỗi hoặc messageHint khớp `ECONNRESET`, `ETIMEDOUT`, `ENOTFOUND`, `ECONNREFUSED`, `EPIPE`, `fetch failed` hoặc `network` (`retryable`) | `provider-network` |
| `RUNTIME_FAILED` | Event lỗi không có status, không có tên khớp và không có tín hiệu network | `provider-other` |
| `CONTEXT_SUMMARY_FAILED` | Bước tóm tắt kết thúc với lý do `content-filter` | `content-blocked` |
| `CONTEXT_SUMMARY_FAILED` | Bước tóm tắt kết thúc với lý do `error`, tóm tắt còn mở khi kết thúc, hoặc lỗi tràn context trong lúc tóm tắt | `context-limit` |
| `REQUEST_TIMEOUT` | Đồng hồ của attempt hết giờ | `timeout` |
| `STOPPED` | Signal của run bị abort và đồng hồ chưa hết giờ | `stopped` |
| `REQUEST_NOT_SAVED` | Abort controller nội bộ của adapter đã chạy | `stopped` |
| `RUNTIME_UNAVAILABLE` | Không có executable, hoặc process không khởi động | `runtime-unavailable` |
| `RUNTIME_VERSION_UNSUPPORTED` | Version của executable không được hỗ trợ (chỉ trong `availability`) | `runtime-unavailable` |
| `PROVIDER_UNSUPPORTED` | Cấu hình không hỗ trợ provider (`UnsupportedProviderError`) | `runtime-config` |
| `RUNTIME_CONFIG_UNSAFE` | Lệnh `debug config` lỗi, hoặc cấu hình đã resolve khác cấu hình đã dựng | `runtime-config` |
| `RUNTIME_FAILED` | Process kết thúc với exit code khác 0, hoặc lỗi cấu hình khác | `runtime-failed` |
| `RUNTIME_PROTOCOL` | Một dòng output không phải event, session ID native thay đổi, hoặc output hỏng | `runtime-protocol` |
| `RUNTIME_INCOMPLETE` | Không bước nào chạy, không có lý do kết thúc, lý do kết thúc là `tool-calls` (trừ run `paused` do `step-limit`), hoặc không có session ID native | `runtime-incomplete` |
| `TOOL_LOOP_HALTED` | `ToolLoopGuard` dừng run sau lỗi tool lặp lại hoặc liên tiếp (`runs/lifecycle/run-controller.ts`) | không có category (code của `runs/lifecycle/`) |

`NEW_RUNTIME_SESSION`, `CONVERSATION_SUMMARIZED`, `PROVIDER_RETRYING` và `TOOL_LOOP_WARNING` là notice, không phải lỗi. Code của admission, approval, lifecycle và lệnh ghi store (ví dụ `SESSION_BUSY`, `HOST_BUSY`, `APPROVAL_CONFLICT`, `TOOL_LOOP_HALTED`) là code của `runs/lifecycle/`, không có category.

## Aggregate và change notice

| Topic | Khoá | `version` lấy từ | Hiện tại |
| --- | --- | --- | --- |
| `deck` | Chat ID | `decks.version` | Notice `deck` sau commit trên `GET /api/sessions/:sessionId/changes`; giữ `GET /api/sessions/:sessionId/deck/events` và `DECK_CONFLICT` cho revision của slide |
| `brief` | Chat ID | `brief_heads.version` | Notice `brief` trên `GET /api/sessions/:sessionId/changes`; `BRIEF_STALE` |
| `outline` | Chat ID | `outline_heads.version` | Notice `outline` trên `GET /api/sessions/:sessionId/changes`; `OUTLINE_STALE` |
| `draft` | Chat ID | `revision` của draft | Notice `draft` trên `GET /api/sessions/:sessionId/changes`; `DRAFT_CONFLICT` |
| `chats` | `'host'` | `change_versions` trong `sessions.sqlite` | Notice `chats` trên `GET /api/changes`; lệnh ghi chat không gửi `expectedVersion` |
| `workspaces` | `'host'` | `change_versions` | Notice `workspaces` trên `GET /api/changes`; `WORKSPACES_STALE` |
| `providers` | `'host'` | `change_versions` trong `web.sqlite` | Notice `providers` sau commit; `PROVIDERS_STALE` |
| `preferences` | `'host'` | `change_versions` trong `web.sqlite` | Notice `preferences` sau commit cho mọi thay đổi preferences (`theme`, `background`, `sendKey`, `notifications`, `defaultModel`, `utilityModel`, `allowedLocalHosts`, `favoriteModels`, `onboardingDismissed`) và `research`; `PREFERENCES_STALE` |
| `mcp` | `'host'` | `change_versions` trong `web.sqlite` | Notice `mcp` sau PUT/DELETE MCP server và sau thay đổi trạng thái OAuth (`connected`/`expired`/`error`); `MCP_STALE` |

`requests`, `request_events` và `request_approvals` dùng event log với cursor `sequence`; `workspace_grants` và `session_grants` không phát notice riêng mà đổi theo notice `workspaces` hoặc event của request. Browser biết các bảng còn lại đổi qua event của request. Khi kết nối SSE, Host gửi một notice với `version` hiện tại. Browser đọc lại khi `version` của notice lớn hơn `version` đang có.

## Quyết định kiến trúc

### ADR-001: Run thuộc về owner có kiểu và ID, mỗi owner có tối đa một run đang chạy

- **Quyết định:** Contract của run dùng `owner: RunOwner` thay cho `sessionId`. Hiện `RunOwnerKind` chỉ có `'chat'`; owner kind mới thêm một member khi module của nó có code. `runs/` áp rule mỗi owner có tối đa một run ở status `active` hoặc `waiting_approval`; owner khác nhau chạy song song; giới hạn tổng số owner đang chạy giữ `HOST_BUSY`. Owner bận trả `RUN_OWNER_BUSY`; module chats map sang `SESSION_BUSY` ở HTTP wire. `paused` là terminal status nên không giữ slot; request `continue` admit request mới cho cùng owner và resume binding native của request trước. Lượt gửi khi owner đang bận được lưu thành request `status = 'queued'` với `queue_order` tăng dần và `queued_payload` (tối đa 10 item mỗi chat, `QUEUE_FULL`), nằm ngoài unique index `requests_one_active`; khi run active kết thúc `completed`, `RunController` gọi `onOwnerIdle` theo microtask để `drainNextQueued` claim item thấp nhất và chạy tiếp theo FIFO. Stop thủ công, `paused` và `failed` không tự drain; `send-now` dừng run active, đưa item lên đầu rồi chạy ngay; khởi động lại chỉ `interruptActive()` các run `active`/`waiting_approval` và giữ nguyên hàng đợi. Mỗi runtime có thư mục owner riêng theo hash `owner_key`; xoá chat gọi `deleteOwnerData` trên mọi runtime trong registry, nên dữ liệu của chat ở OpenCode, Claude Code và Codex đều được dọn.
- **Lý do:** Rule vẫn atomic nhờ unique index trên `(owner_kind, owner_id)` trong cùng transaction admit. `runs/` không cần biết chat, và owner kind mới không phải thêm rule. Hàng đợi bền trong SQLite sống qua reload trang và restart mà không làm yếu bất biến một run active của owner.
- **Invariant cần giữ:** `runs/` không import module, Express, SQL driver hay adapter. HTTP wire giữ `sessionId`; chuyển đổi giữa `sessionId` và `owner` nằm ở module chats. Thao tác admit ghi `requests`, `messages`, `attachments` trong một transaction qua `RunStoreHooks`, nên `db/` không import `modules/`. Folder của run trong mọi runtime lấy từ hash của `owner`, không phải chat ID. Binding session native của runtime có khoá là `owner_key` (`${owner.kind}:${owner.id}`), kèm `provider`, `model`, `runtime_id`, `reasoning_effort`, `context` và `last_request_id`. `requests_one_active` không bao giờ chứa `'queued'`; hai lần drain đồng thời không thể cùng claim một item; item `queued` chỉ được claim khi owner không có run active. Lỗi dọn dữ liệu của một runtime được báo qua diagnostics nhưng không làm hỏng kết quả xoá chat đã commit.
- **Xét lại khi:** một owner kind cần nhiều run song song cho cùng owner.

### ADR-002: Port AgentRuntime trả event, usage và lỗi có phân loại

- **Quyết định:** `AgentRuntime` gồm `name`, `kind?`, `label?`, `availability()`, `run(input, sink)`, và các method tuỳ chọn `rescan?()`, `authProbe?()`, `listModels?()`, `steer?()`, `deleteOwnerData?(ownerKey)`, `sweepOrphanOwnerDirs?(activeOwnerKeys)`; `RuntimeRegistry` chọn runtime theo `runtimeId` và có một runtime mặc định (`opencode`). Wave 3 đăng ký ba runtime: OpenCode (`byok`), Claude Code và Codex CLI (`cli-subscription`), mỗi runtime có availability, auth status, model catalog và thư mục dữ liệu riêng dưới `files/runtime/<runtime>/`. OpenCode chấp nhận version `>=1.19.0 <2.0.0` (bỏ qua prerelease/build), và nhận utility model qua `small_model`/`deckagent_small`; hai adapter CLI subscription dùng chung `tool-bridge.ts` (loopback, bearer mới cho mỗi run, body tối đa 4 MiB, timeout 30 giây, JSON Schema đầy đủ, `AbortSignal`) và không bao giờ gọi tool host ngoài bridge. MCP HTTP/SSE từ process con dùng chung `modules/mcp/` với OAuth 2.1; secret chỉ nằm trong `CredentialStore` (Windows CurrentUser DPAPI, `readMany` theo batch có cache). Event gồm `activity`, `thinking`, `usage`, `text`, `notice`; chỉ Host ghi `status` và `approval`. `sink.usage(total)` nhận usage cộng dồn; Host ghi event `usage` (kèm `contextWindow` từ capabilities) khi tổng thay đổi, và `RunResult` có usage cuối. `RunResult` có thể `paused` với `RunStopReason = 'step-limit' | 'budget-exceeded'`. Run lỗi trả `RunError = { category, code, retryable?, detail? }`, với `category` thuộc union đóng `RunErrorCategory` và `code` giữ string hiện tại để HTTP wire không đổi. `RunEvent.activity` mang `startedAt`, `endedAt`, `summary`, `inputPreview`, `outputPreview`, `errorDetail`; `RunError.detail` mang `httpStatus`, `errorType`, `stderrTail`, `retryable`. Host biên tập các preview và `stderrTail` bằng cách thay key của provider, token MCP/bridge và các dạng credential bằng `[REDACTED]` rồi cắt theo giới hạn hợp đồng, thay vì bỏ toàn bộ chẩn đoán như V1. `RunController` chỉ tự retry lỗi `retryable` khi chưa có side effect nhìn thấy (text/thinking, Host tool, approval), tối đa 2 lần, phát `PROVIDER_RETRYING`; `ToolLoopGuard` cảnh báo và dừng vòng lặp tool lỗi. Đồng hồ timeout nằm trong adapter. `runs/budget/` dừng run qua abort signal khi vượt giới hạn và kết thúc `paused` với `stopReason: 'budget-exceeded'`.
- **Lý do:** Adapter biết OpenCode/Claude Code/Codex, `runs/` chỉ biết port; usage đi cùng kết quả nên run lỗi vẫn báo mức dùng; chẩn đoán đã redact giúp người dùng xử lý lỗi mà không lộ credential; retry chỉ ở nơi chưa có side effect nên không tạo bản trùng; giữ `code` cho phép đổi port mà không đổi HTTP wire. `deleteOwnerData` tách việc xoá dữ liệu runtime theo owner khỏi `runs/` và giữ `shared/` cho mọi owner.
- **Invariant cần giữ:** Code của lifecycle (admission, ghi store, `TOOL_LOOP_HALTED`) và text của `ToolResult` không phải category của runtime. `provider-quota` và `provider-network` có điều kiện phân loại cụ thể trong bảng trên. `commit` của runtime chỉ chạy sau khi lifecycle lưu terminal status `completed` hoặc `paused`: `paused` gọi `commit()` để giữ native session binding trong khi `requests_one_active` đã được giải phóng. Variant `failed` cũng mang `commit?(): void` cho trường hợp budget abort run; `RunController` chỉ gọi `commit()` đó khi lưu run thành `paused` với `stopReason: 'budget-exceeded'`, không bao giờ gọi khi người dùng Stop hay khi run thất bại thông thường. Preview tool chỉ chứa text đã redact và bị giới hạn kích thước; không lưu raw runtime output hay credential. `deleteOwnerData(ownerKey)` chỉ xoá `<runtimeRoot>/chats/<sha256(ownerKey).slice(0, 32)>`, không bao giờ xoá `<runtimeRoot>/shared/`; `sweepOrphanOwnerDirs` chỉ xoá thư mục hash không còn owner tương ứng trong `sessions.sqlite`. Bridge không dùng chung token giữa các run, từ chối request thiếu/host lệch/origin hoặc quá 4 MiB, và bị revoke khi attempt đóng.
- **Xét lại khi:** sản phẩm quyết một loại lỗi provider không có trong union, hoặc runtime mới không báo được `modelCalls`.

### ADR-003: Module góp phần chuẩn bị run qua contribution

- **Quyết định:** Module khởi chạy gửi `RunPlan` gồm owner, input, model selection, grant, contribution riêng và hook `next`/`closingText`. `RunGrants` có `publicResearch`, `sourceKinds`, và các field Wave 3 tuỳ chọn `mode`, `permissionMode`, `mcpServerIds`, `webFetch`; module khởi chạy quyết grant trước khi chuẩn bị. `RunContribution.contribute` trả `RunParts` gồm instruction, tool set, resource. `runs/preparation/` gọi contribution đăng ký tại `server.ts` trước (source tools, external MCP, conversation), rồi contribution trong plan; instruction nối theo thứ tự; tên tool trùng làm chuẩn bị thất bại. Lịch sử hội thoại là resource `conversation`. Một run có thể có nhiều pass qua `RunPlan.next(result)`. `stepLimit` mặc định 8 bước; generation dùng `'none'`. `ProviderResolver` đổi model selection thành provider settings; key không vào `RunPlan`. Với request chat, `ChatRequestService` thêm contribution `hybrid-context`: attachment và `contextRefs` (`workspace-file`, `workspace-folder`, `attachment`, `slide`, `url`) được giải qua các reader hẹp (`readAttachment`, `previewWorkspaceFile`, `listWorkspaceFolder`, `readSlideSummary`, `fetchWebPage`); nội dung nhỏ được chèn inline trong thẻ `<inlined-attachment>`/`<inlined-image-attachment>`/`<mentioned-workspace-file>`/`<mentioned-workspace-folder>`/`<mentioned-slide>`/`<attached-web-page>`, tối đa 24 KiB mỗi file văn bản hoặc trang URL, 48 KiB tổng văn bản và 3 ảnh mỗi lượt; phần vượt hạn hoặc bị cắt thành pull pointer (`<available-attachment ... hint="Use read_attachment ...">`, `<mentioned-workspace-file ... hint="Use read_source with cursor" />`) để model đọc tiếp bằng tool; file/URL không đọc được (ví dụ `.env` hoặc URL bị chặn SSRF) thành `unavailable="true"` và không làm failed run. Mọi block được bọc bằng câu nhắc coi chúng là dữ liệu tham khảo, không phải instruction hệ thống. Grant `mode: 'plan'` thêm instruction chỉ đọc và chặn tool sửa dữ liệu; `mode: 'research'` thêm instruction research và bật preflight research + `webFetch`; `permissionMode: 'auto-read'` cho phép tự động các bước read-only; `fetch_url` chỉ được expose khi có grant research và `webFetch`/research đã cấu hình, xin approval `web-fetch` và giới hạn 5 URL khác nhau mỗi lượt. Source tools dùng multi-root `SourceAccess` cho workspace folder và các thư mục liên kết, giữ nguyên chặn D4 trước khi hỏi approval `read-file` với metadata `folderPath`.
- **Lý do:** Grant biến việc lọc tool ẩn thành dữ liệu kiểm được; contribution không sửa phần của nhau nên thứ tự chỉ ảnh hưởng instruction; grant riêng của deck nằm trong module deck. Ngữ cảnh inline giảm bước gọi tool cho file nhỏ mà không phá giới hạn context hay pagination của file lớn. URL context và `fetch_url` dùng chung bộ lọc SSRF nên không có đường đọc mạng nội bộ khác nhau giữa hai tính năng.
- **Invariant cần giữ:** `runs/` không đọc `GenerationGrant` hay `GenerationCapability`. Phần thuộc riêng từng runtime (cấu hình, biến môi trường cô lập, bridge, tham số dòng lệnh, tìm executable, hash resume guard, prompt khung) ở lại adapter; cấu hình bật compaction của OpenCode với `compaction: { auto: true, prune: false, tail_turns: 2 }`. Skill chưa có trong `RunParts`. `contextRefs` và ngân sách inline được lưu cùng draft/request để queue drain dùng lại đúng tham chiếu; module chats không đọc file hay runtime khác module, chỉ gọi port đã tiêm. File nhạy cảm theo D4 không bao giờ vào block inline. `fetch_url` chỉ nhận HTTPS không credentials/port, DNS trả về toàn địa chỉ công cộng (chặn `127.0.0.0/8`, `169.254.0.0/16`, private, link-local, metadata cloud), mỗi redirect được kiểm tra lại và tối đa 3 lần; output là text đã cắt và luôn được đánh dấu untrusted.
- **Xét lại khi:** một contribution cần đọc phần của contribution khác, hoặc skill cần một kiểu phần mới.

### ADR-004: Mỗi aggregate người dùng thấy có version và phát change notice sau commit

- **Quyết định:** `ChangeNotice = { topic, key, version }` là tín hiệu đọc lại, không mang state. Aggregate: `deck`, `brief`, `outline`, `draft` theo chat; `chats`, `workspaces`, `providers`, `preferences`, `mcp` cho cả Host. Store tăng `version` trong cùng transaction với lệnh ghi và phát notice sau commit với `version` đã lưu. Lệnh ghi qua HTTP gửi `expectedVersion`; store từ chối khi version đã đổi bằng code hiện có (`BRIEF_STALE`, `OUTLINE_STALE`, `DRAFT_CONFLICT`, `MCP_STALE`) hoặc `<TOPIC>_STALE`. Topic `chats` là ngoại lệ: lệnh ghi chat không gửi `expectedVersion` và không có `CHATS_STALE`. `ChangeFeed` trong `apps/host/src/http/` chuyển notice qua SSE; listener throw bị xoá. Topic phạm vi Host stream trên `GET /api/changes`; topic phạm vi chat stream trên `GET /api/sessions/:sessionId/changes`; route SSE của deck giữ path và event `deck-changed`. Thay đổi linked folders hoặc workspace grants tăng `version` của `workspaces`; thay đổi `utilityModel`, `allowedLocalHosts`, `favoriteModels` hoặc cấu hình research tăng `version` của `preferences`; PUT/DELETE MCP server và thay đổi trạng thái OAuth tăng `version` của `mcp`.
- **Lý do:** Tổng quát hoá pattern đã chạy đúng cho deck và giữ một nguồn dữ liệu: Browser luôn đọc lại state từ route đọc.
- **Invariant cần giữ:** Store phát notice sau commit với `version` đã lưu, không dùng hằng số. Request, event, approval, session_grants và bảng run ghi dùng event log với cursor `sequence`, không dùng change notice; quyết định approval nhiều scope và linked folder không tự phát notice `workspaces` trừ khi ghi thật vào `workspace_linked_folders`/`workspace_grants`. Các field danh sách chat lấy từ store khác không tăng `version` của `chats`.
- **Xét lại khi:** một màn hình cần biết phần nào của aggregate đã đổi, hoặc việc đọc lại cả aggregate quá chậm.
