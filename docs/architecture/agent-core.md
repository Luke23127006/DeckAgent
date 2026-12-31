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
  OPENCODE["Adapter OpenCode (runtimes/opencode/)"] -. "hiện thực" .-> RTPORT
  STORE["Store của module"] -- "notice thay đổi" --> FEED["ChangeFeed (http/)"]
  FEED -- "SSE" --> WEB["Browser"]
```

| Phần | Trách nhiệm | Code hiện tại |
| --- | --- | --- |
| `runs/lifecycle/` | Admit run, rule mỗi owner một run đang chạy, giới hạn số owner đang chạy, event log, approval, stop, pass tiếp theo, retry an toàn, `ToolLoopGuard`, pause/continue, terminal status | `apps/host/src/runs/lifecycle/run-controller.ts`, `apps/host/src/db/run-store.ts` |
| `runs/preparation/` | Gọi contribution, gộp instruction, tool set và resource thành `RunInput` | `apps/host/src/runs/preparation/index.ts` |
| `runs/budget/` | Đọc usage và dừng run khi vượt giới hạn | `apps/host/src/runs/budget/index.ts` |
| `runs/ports.ts` | Các type trong [Contract](#contract), gồm `RuntimeRegistry` và `createRuntimeRegistry` | `apps/host/src/runs/ports.ts` |
| `runtimes/opencode/` | Implement `AgentRuntime` cho OpenCode | `apps/host/src/runtimes/opencode/` |
| `ChangeFeed` trong `http/` | Chuyển change notice từ store tới Browser | `apps/host/src/http/change-feed.ts` |

`runs/` không import module, Express, SQL driver hay adapter trong `runtimes/`. Module dùng type trong `runs/ports.ts` và public operation của `runs/`. Composition root `server.ts` tạo adapter, store và contribution, rồi truyền chúng vào `runs/`. Xem thêm [Project Structure](../conventions/project-structure.md).

## Lưu trữ và các module phối hợp

| Database | Schema | Nội dung |
| --- | --- | --- |
| `sessions.sqlite` | v11 | `sessions` thêm `title`, `title_source` (`auto`/`manual`), `pinned_at`, `archived_at`; FTS5 `sessions_fts` và `messages_fts`; bảng `drafts`; `requests` thêm status `'queued'`, `queue_order`, `queued_payload`. |
| `workspaces.sqlite` | v3 | Bảng `recent_folders` (tối đa 8 thư mục gần nhất) bên cạnh `workspaces`, `registry_state` và `change_versions`. |
| `web.sqlite` | v3 | Providers, research, preferences mở rộng (`sendKey`, `notifications`, `defaultModel`, `onboardingDismissed`) và `change_versions`. |
| `decks.sqlite` | v10 | Brief, outline, deck, publication, generation và prepared image của module deck. |

**Xoá chat nhiều store.** `ChatService.delete(sessionId)` không import store hay runtime của module khác. Nó dừng run đang chạy và chờ owner rảnh qua `ChatRuns.stopAndWaitIdle(owner)`, xoá draft, attachment và file qua `ChatAttachmentCleanup.deleteChat(sessionId)`, xoá các dòng của `sessions.sqlite` theo thứ tự khoá ngoại từ dưới lên trong một transaction (`drafts` → `sources` → `attachments` → `research_sources` → `request_research` → `source_reads` → `request_approvals` → `request_events` → `requests` → `runtime_bindings` → `messages` → `sessions`, cùng `sessions_fts`/`messages_fts`), xoá dòng và file của deck qua `ChatDeckCleanup.deleteChat(sessionId)`, rồi xoá thư mục riêng của owner qua `ChatRuntimeCleanup.deleteOwnerData('chat:<sessionId>')`. `server.ts` nối các port hẹp này. `deleteOwnerData` không bao giờ xoá `<runtimeRoot>/shared/`; lúc khởi động, `OpenCodeAgentRuntime.sweepOrphanOwnerDirs` xoá các thư mục chat mồ côi.

**File workspace chỉ đọc và chính sách D4.** Ba route `POST /api/workspaces/:workspaceId/files/{list,search,preview}` gọi `WorkspaceFileService`; service dùng port `WorkspaceFileAccess` do `apps/host/src/tools/sources/workspace-files.ts` hiện thực và được `server.ts` tiêm vào để giữ ranh giới `modules/ -> tools/`. Port dựa trên `source-access.ts` và `AttachmentParser`. Cả Browser lẫn Agent tool chặn `.env`, `.env.*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `.git/config`, `id_rsa`, `id_ed25519`; bỏ kiểm tra `stat.nlink !== 1n` cho thao tác đọc để hardlink của pnpm/OneDrive/Dropbox đọc được; cho phép symlink nội bộ khi `realpath` vẫn nằm trong thư mục workspace và từ chối symlink trỏ ra ngoài (`SOURCE_OUTSIDE_WORKSPACE`, HTTP map thành `403 WORKSPACE_FILE_FORBIDDEN`). Giới hạn: `list` 500 mục mỗi thư mục và ẩn thư mục bị ignore/`.gitignore`; `search`/`find_sources` 200 kết quả với độ sâu 12 và tối đa 10.000 mục; `search_sources` 100 kết quả, bỏ file nhị phân và file lớn hơn 512 KiB; `preview` tối đa 64 KiB văn bản.

**Draft SQLite và upload đồng thời.** `SqliteDraftStore` lưu draft trong bảng `drafts` của `sessions.sqlite` (gồm `text`, `attachment_ids`, `marked_regions`, `context_refs`, `public_research`, `revision`, `updated_at`) nên draft còn sau khi khởi động lại Host. `revision` chỉ tăng khi người dùng sửa draft (`save`, `appendAttachment`, `removeAttachment`, `clear`); bộ đếm notice trong bộ nhớ tăng cả khi attachment chuẩn bị xong qua `touch()`, nên tiến trình nền không gây `DRAFT_CONFLICT`. `AttachmentService.upload` khoá ngắn theo từng chat cho bước đăng ký DB/draft rồi nhả khoá khi stream byte và parse; nhiều upload song song vì vậy không đụng `revision` của nhau. Lúc khởi động, `AttachmentFileStore.open` chạy `recover()` với TTL 7 ngày (`7 * 86_400_000 ms`): giữ draft/attachment chưa gửi còn trong hạn, xoá draft/attachment chưa gửi quá hạn cùng file `.bin`/`.parsed`, luôn dọn file tạm `.part`/`.parsed-part` mồ côi và đánh dấu attachment `preparing` bị gián đoạn thành `rejected` với `HOST_RESTARTED`.

**Preferences, system info và diagnostics export.** `PUT /api/preferences` nhận thêm `sendKey`, `notifications`, `defaultModel`, `onboardingDismissed` cùng `theme`/`background`; `GET /api/settings` trả `preferencesVersion` và các field mặc định đã chuẩn hoá. `DiagnosticsLogBuffer` giữ tối đa 1.000 entry log đã che secret trong bộ nhớ. `GET /api/system/info` chỉ đọc kích thước `db/`, `files/attachments`, `files/decks`, `files/runtime` và trạng thái runtime. `GET /api/diagnostics/export` tạo file `.zip` tối đa 2 MiB gồm đúng bốn entry `system-info.json`, `settings-summary.json`, `workspaces-summary.json`, `logs.jsonl`; trước khi ghi, service đăng ký lại các secret đang sống (provider key, Tavily key) và che mọi provider key, Tavily key, bearer token, API key và secret dạng chuỗi; nếu bundle vượt giới hạn, các log cũ nhất bị bỏ trước.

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
| Source tool | `tools/executors/` | Tool set của các nguồn trong `sourceKinds`, kèm `read_research` và `research_public` theo grant | `apps/host/src/tools/executors/source-tools.ts` (đăng ký tại `apps/host/src/server.ts`) |
| Lịch sử hội thoại | `modules/chats/` | Resource `conversation` | `apps/host/src/modules/chats/` (đăng ký tại `apps/host/src/server.ts`) |
| Ngữ cảnh hỗn hợp | `modules/chats/` | Chèn inline attachment/file/folder/slide nhỏ và tạo pull pointer cho phần lớn, kèm `contextRefs` | `apps/host/src/modules/chats/context-injection.run-contribution.ts` |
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

/** Cách một run xác thực với provider. Wave 3 thêm loại credential khác vào union này. */
export type ProviderAuth = { readonly kind: 'api-key'; readonly key?: string }

/** Cấu hình provider đã chốt tại admission (FR-042). Host-only: có thể chứa key. */
export interface ProviderRunSettings {
  readonly provider: string
  readonly protocol: ProviderProtocol
  readonly baseUrl: string
  readonly model: string
  readonly key?: string
  readonly auth?: ProviderAuth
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
  | { readonly available: true }
  | {
      readonly available: false
      readonly code: string
      readonly detail?: Readonly<Record<string, string | boolean>>
    }

export interface AgentRuntime {
  readonly name: string
  availability(): Promise<RuntimeAvailability>
  run(input: RunInput, sink: RunSink): Promise<RunResult>
  rescan?(): Promise<RuntimeAvailability>
  steer?(requestId: string, text: string): Promise<boolean>
  deleteOwnerData?(ownerKey: string): Promise<void>
}

export interface RuntimeRegistry {
  readonly defaultId: string
  get(runtimeId?: string): AgentRuntime | undefined
  list(): readonly AgentRuntime[]
}

export interface ProviderResolver {
  resolve(selection: ModelSelection): Promise<ProviderRunSettings>
}
```

`RequestEventBody` nằm trong `packages/contracts/src/requests.ts`. `RunEvent` gồm `activity`, `thinking`, `usage`, `text` và `notice`; `activity` có thể mang `startedAt`, `endedAt`, `summary`, `inputPreview`, `outputPreview` và `errorDetail`, còn `notice` có `detail`. Chỉ Host ghi `status` và `approval`. `ProviderRunSettings` nằm trong `apps/host/src/runs/ports.ts`: `providerConfiguration` trong `apps/host/src/runtimes/opencode/provider.ts` đọc `protocol`, `baseUrl`, `model`, key qua `providerKey` (ưu tiên `auth.kind === 'api-key'`, sau đó `key`), `reasoningEffort` và `capabilities`. Module providers implement `ProviderResolver` và ghi cả `auth` lẫn `key` khi resolve. `RuntimeRegistry` do `createRuntimeRegistry` tạo trong `apps/host/src/runs/ports.ts`; `server.ts` đăng ký OpenCode runtime và `RunController` chọn runtime theo `selection.runtimeId`, trả `RUNTIME_UNAVAILABLE` khi không tìm thấy. `rescan` làm mới kiểm tra executable cho route runtime check; `steer?()` có trong port cho capability điều khiển run đang chạy nhưng OpenCode adapter hiện chưa hiện thực; `deleteOwnerData?()` xoá thư mục dữ liệu riêng của owner (`<runtimeRoot>/chats/<sha256(ownerKey).slice(0, 32)>`) và không đụng `<runtimeRoot>/shared/`, còn `server.ts` gọi `sweepOrphanOwnerDirs` lúc khởi động để xoá thư mục mồ côi. `commit?(): void` có trên cả ba variant `completed`, `paused` và `failed`. `RunController` trong `apps/host/src/runs/lifecycle/run-controller.ts` gọi `commit()` sau khi đã lưu terminal status `completed` hoặc `paused`; với variant `failed` mang `commit()`, nó chỉ gọi khi run bị dừng vì vượt budget và được lưu thành `paused` với `stopReason: 'budget-exceeded'`, không bao giờ gọi khi người dùng Stop hay khi run thất bại thông thường.

Port `RunStore` trong `apps/host/src/runs/ports.ts` do `SqliteRunStore` trong `apps/host/src/db/run-store.ts` hiện thực trên `sessions.sqlite` (schema v11). Store khoá rule mỗi owner một run đang chạy bằng unique index `requests_one_active` trên `(owner_kind, owner_id)` với status `active` và `waiting_approval`, và trả `RUN_OWNER_BUSY` khi vi phạm. Request `queued` nằm ngoài unique index này: chúng có `status = 'queued'`, `queue_order` tăng dần và `queued_payload` (input, attachmentIds, markedRegions, contextRefs, publicResearch, deck...), tối đa 10 item mỗi chat (`QUEUE_FULL`). `claimNextQueued` nhận item thấp nhất trong transaction `BEGIN IMMEDIATE` sau khi kiểm tra owner không có run active. Khi run kết thúc `completed` và Host chưa đóng, `RunController` gọi `onOwnerIdle(owner)` để `ChatRequestService.drainNextQueued` chạy item kế tiếp theo FIFO; status `stopped`, `paused`, `failed` và thao tác Stop thủ công không tự drain. `send-now` đưa một item lên đầu, dừng run đang chạy, chờ owner rảnh rồi chạy item đó ngay. `interruptActive()` lúc khởi động chỉ đổi `active`/`waiting_approval` thành `interrupted`, giữ nguyên các item `queued`. `paused` là terminal status: nó giải phóng `requests_one_active` để request tiếp theo có thể admit (ví dụ `continue`), trong khi native session binding vẫn được giữ. Thao tác admit ghi `requests`, `messages` và `attachments` trong cùng một transaction của `SessionDatabase` qua `RunStoreHooks` nối tại `apps/host/src/server.ts`.

### Change notice

```ts
// packages/contracts
export type ChangeTopic = 'deck' | 'brief' | 'outline' | 'draft' | 'chats' | 'workspaces' | 'providers' | 'preferences'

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
| `preferences` | `'host'` | `change_versions` trong `web.sqlite` | Notice `preferences` sau commit cho mọi thay đổi preferences (`theme`, `background`, `sendKey`, `notifications`, `defaultModel`, `onboardingDismissed`) và `research`; `PREFERENCES_STALE` |

`requests`, `request_events` và `request_approvals` dùng event log với cursor `sequence`. Browser biết các bảng còn lại đổi qua event của request. Khi kết nối SSE, Host gửi một notice với `version` hiện tại. Browser đọc lại khi `version` của notice lớn hơn `version` đang có.

## Quyết định kiến trúc

### ADR-001: Run thuộc về owner có kiểu và ID, mỗi owner có tối đa một run đang chạy

- **Quyết định:** Contract của run dùng `owner: RunOwner` thay cho `sessionId`. Hiện `RunOwnerKind` chỉ có `'chat'`; owner kind mới thêm một member khi module của nó có code. `runs/` áp rule mỗi owner có tối đa một run ở status `active` hoặc `waiting_approval`; owner khác nhau chạy song song; giới hạn tổng số owner đang chạy giữ `HOST_BUSY`. Owner bận trả `RUN_OWNER_BUSY`; module chats map sang `SESSION_BUSY` ở HTTP wire. `paused` là terminal status nên không giữ slot; request `continue` admit request mới cho cùng owner và resume binding native của request trước. Lượt gửi khi owner đang bận được lưu thành request `status = 'queued'` với `queue_order` tăng dần và `queued_payload` (tối đa 10 item mỗi chat, `QUEUE_FULL`), nằm ngoài unique index `requests_one_active`; khi run active kết thúc `completed`, `RunController` gọi `onOwnerIdle` theo microtask để `drainNextQueued` claim item thấp nhất và chạy tiếp theo FIFO. Stop thủ công, `paused` và `failed` không tự drain; `send-now` dừng run active, đưa item lên đầu rồi chạy ngay; khởi động lại chỉ `interruptActive()` các run `active`/`waiting_approval` và giữ nguyên hàng đợi.
- **Lý do:** Rule vẫn atomic nhờ unique index trên `(owner_kind, owner_id)` trong cùng transaction admit. `runs/` không cần biết chat, và owner kind mới không phải thêm rule. Hàng đợi bền trong SQLite sống qua reload trang và restart mà không làm yếu bất biến một run active của owner.
- **Invariant cần giữ:** `runs/` không import module, Express, SQL driver hay adapter. HTTP wire giữ `sessionId`; chuyển đổi giữa `sessionId` và `owner` nằm ở module chats. Thao tác admit ghi `requests`, `messages`, `attachments` trong một transaction qua `RunStoreHooks`, nên `db/` không import `modules/`. Folder của run trong `runtimes/opencode/` lấy từ hash của `owner`, không phải chat ID. Binding session native của runtime có khoá là `owner_key` (`${owner.kind}:${owner.id}`). `requests_one_active` không bao giờ chứa `'queued'`; hai lần drain đồng thời không thể cùng claim một item; item `queued` chỉ được claim khi owner không có run active.
- **Xét lại khi:** một owner kind cần nhiều run song song cho cùng owner.

### ADR-002: Port AgentRuntime trả event, usage và lỗi có phân loại

- **Quyết định:** `AgentRuntime` gồm `name`, `availability()`, `run(input, sink)`, và các method tuỳ chọn `rescan?()`, `steer?()`, `deleteOwnerData?(ownerKey)`; `RuntimeRegistry` chọn runtime theo `runtimeId` và có một runtime mặc định. Event gồm `activity`, `thinking`, `usage`, `text`, `notice`; chỉ Host ghi `status` và `approval`. `sink.usage(total)` nhận usage cộng dồn; Host ghi event `usage` (kèm `contextWindow` từ capabilities) khi tổng thay đổi, và `RunResult` có usage cuối. `RunResult` có thể `paused` với `RunStopReason = 'step-limit' | 'budget-exceeded'`. Run lỗi trả `RunError = { category, code, retryable?, detail? }`, với `category` thuộc union đóng `RunErrorCategory` và `code` giữ string hiện tại để HTTP wire không đổi. `RunEvent.activity` mang `startedAt`, `endedAt`, `summary`, `inputPreview`, `outputPreview`, `errorDetail`; `RunError.detail` mang `httpStatus`, `errorType`, `stderrTail`, `retryable`. Host biên tập các preview và `stderrTail` bằng cách thay key của provider, token MCP và các dạng credential bằng `[REDACTED]` rồi cắt theo giới hạn hợp đồng, thay vì bỏ toàn bộ chẩn đoán như V1. `RunController` chỉ tự retry lỗi `retryable` khi chưa có side effect nhìn thấy (text/thinking, Host tool, approval), tối đa 2 lần, phát `PROVIDER_RETRYING`; `ToolLoopGuard` cảnh báo và dừng vòng lặp tool lỗi. Đồng hồ timeout nằm trong adapter. `runs/budget/` dừng run qua abort signal khi vượt giới hạn và kết thúc `paused` với `stopReason: 'budget-exceeded'`.
- **Lý do:** Adapter biết OpenCode, `runs/` chỉ biết port; usage đi cùng kết quả nên run lỗi vẫn báo mức dùng; chẩn đoán đã redact giúp người dùng xử lý lỗi mà không lộ credential; retry chỉ ở nơi chưa có side effect nên không tạo bản trùng; giữ `code` cho phép đổi port mà không đổi HTTP wire. `deleteOwnerData` tách việc xoá dữ liệu runtime theo owner khỏi `runs/` và giữ `shared/` cho mọi owner.
- **Invariant cần giữ:** Code của lifecycle (admission, ghi store, `TOOL_LOOP_HALTED`) và text của `ToolResult` không phải category của runtime. `provider-quota` và `provider-network` có điều kiện phân loại cụ thể trong bảng trên. `commit` của runtime chỉ chạy sau khi lifecycle lưu terminal status `completed` hoặc `paused`: `paused` gọi `commit()` để giữ native session binding trong khi `requests_one_active` đã được giải phóng. Variant `failed` cũng mang `commit?(): void` cho trường hợp budget abort run; `RunController` chỉ gọi `commit()` đó khi lưu run thành `paused` với `stopReason: 'budget-exceeded'`, không bao giờ gọi khi người dùng Stop hay khi run thất bại thông thường. Preview tool chỉ chứa text đã redact và bị giới hạn kích thước; không lưu raw runtime output hay credential. `deleteOwnerData(ownerKey)` chỉ xoá `<runtimeRoot>/chats/<sha256(ownerKey).slice(0, 32)>`, không bao giờ xoá `<runtimeRoot>/shared/`; `sweepOrphanOwnerDirs` chỉ xoá thư mục hash không còn owner tương ứng trong `sessions.sqlite`.
- **Xét lại khi:** sản phẩm quyết một loại lỗi provider không có trong union, hoặc runtime thứ hai không báo được `modelCalls`.

### ADR-003: Module góp phần chuẩn bị run qua contribution

- **Quyết định:** Module khởi chạy gửi `RunPlan` gồm owner, input, model selection, grant, contribution riêng và hook `next`/`closingText`. `RunGrants` có `publicResearch` và `sourceKinds`; module khởi chạy quyết grant trước khi chuẩn bị. `RunContribution.contribute` trả `RunParts` gồm instruction, tool set, resource. `runs/preparation/` gọi contribution đăng ký tại `server.ts` trước, rồi contribution trong plan; instruction nối theo thứ tự; tên tool trùng làm chuẩn bị thất bại. Lịch sử hội thoại là resource `conversation`. Một run có thể có nhiều pass qua `RunPlan.next(result)`. `stepLimit` mặc định 8 bước; generation dùng `'none'`. `ProviderResolver` đổi model selection thành provider settings; key không vào `RunPlan`. Với request chat, `ChatRequestService` thêm contribution `hybrid-context`: attachment và `contextRefs` (`workspace-file`, `workspace-folder`, `attachment`, `slide`) được giải qua các reader hẹp (`readAttachment`, `previewWorkspaceFile`, `listWorkspaceFolder`, `readSlideSummary`); nội dung nhỏ được chèn inline trong thẻ `<inlined-attachment>`/`<inlined-image-attachment>`/`<mentioned-workspace-file>`/`<mentioned-workspace-folder>`/`<mentioned-slide>`, tối đa 24 KiB mỗi file văn bản, 48 KiB tổng văn bản và 3 ảnh mỗi lượt; phần vượt hạn hoặc bị cắt thành pull pointer (`<available-attachment ... hint="Use read_attachment ...">`, `<mentioned-workspace-file ... hint="Use read_source with cursor" />`) để model đọc tiếp bằng tool; file không đọc được (ví dụ `.env`) thành `unavailable="true"` và không làm failed run. Mọi block được bọc bằng câu nhắc coi chúng là dữ liệu tham khảo, không phải instruction hệ thống.
- **Lý do:** Grant biến việc lọc tool ẩn thành dữ liệu kiểm được; contribution không sửa phần của nhau nên thứ tự chỉ ảnh hưởng instruction; grant riêng của deck nằm trong module deck. Ngữ cảnh inline giảm bước gọi tool cho file nhỏ mà không phá giới hạn context hay pagination của file lớn.
- **Invariant cần giữ:** `runs/` không đọc `GenerationGrant` hay `GenerationCapability`. Phần thuộc riêng OpenCode (cấu hình, biến môi trường cô lập, MCP bridge, tham số dòng lệnh, tìm executable, hash resume guard, prompt khung) ở lại adapter; cấu hình bật compaction của OpenCode với `compaction: { auto: true, prune: false, tail_turns: 2 }`. Skill chưa có trong `RunParts`. `contextRefs` và ngân sách inline được lưu cùng draft/request để queue drain dùng lại đúng tham chiếu; module chats không đọc file hay runtime khác module, chỉ gọi port đã tiêm. File nhạy cảm theo D4 không bao giờ vào block inline.
- **Xét lại khi:** một contribution cần đọc phần của contribution khác, hoặc skill cần một kiểu phần mới.

### ADR-004: Mỗi aggregate người dùng thấy có version và phát change notice sau commit

- **Quyết định:** `ChangeNotice = { topic, key, version }` là tín hiệu đọc lại, không mang state. Aggregate: `deck`, `brief`, `outline`, `draft` theo chat; `chats`, `workspaces`, `providers`, `preferences` cho cả Host. Store tăng `version` trong cùng transaction với lệnh ghi và phát notice sau commit với `version` đã lưu. Lệnh ghi qua HTTP gửi `expectedVersion`; store từ chối khi version đã đổi bằng code hiện có (`BRIEF_STALE`, `OUTLINE_STALE`, `DRAFT_CONFLICT`) hoặc `<TOPIC>_STALE`. Topic `chats` là ngoại lệ: lệnh ghi chat không gửi `expectedVersion` và không có `CHATS_STALE`. `ChangeFeed` trong `apps/host/src/http/` chuyển notice qua SSE; listener throw bị xoá. Topic phạm vi Host stream trên `GET /api/changes`; topic phạm vi chat stream trên `GET /api/sessions/:sessionId/changes`; route SSE của deck giữ path và event `deck-changed`.
- **Lý do:** Tổng quát hoá pattern đã chạy đúng cho deck và giữ một nguồn dữ liệu: Browser luôn đọc lại state từ route đọc.
- **Invariant cần giữ:** Store phát notice sau commit với `version` đã lưu, không dùng hằng số. Request, event, approval và bảng run ghi dùng event log với cursor `sequence`, không dùng change notice. Các field danh sách chat lấy từ store khác không tăng `version` của `chats`.
- **Xét lại khi:** một màn hình cần biết phần nào của aggregate đã đổi, hoặc việc đọc lại cả aggregate quá chậm.
