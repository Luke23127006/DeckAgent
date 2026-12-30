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
| `runs/lifecycle/` | Admit run, rule mỗi owner một run đang chạy, giới hạn số owner đang chạy, event log, approval, stop, pass tiếp theo, terminal status | `apps/host/src/runs/lifecycle/run-controller.ts`, `apps/host/src/db/run-store.ts` |
| `runs/preparation/` | Gọi contribution, gộp instruction, tool set và resource thành `RunInput` | `apps/host/src/runs/preparation/index.ts` |
| `runs/budget/` | Đọc usage và dừng run khi vượt giới hạn | `apps/host/src/runs/budget/index.ts` |
| `runs/ports.ts` | Các type trong [Contract](#contract) | `apps/host/src/runs/ports.ts` |
| `runtimes/opencode/` | Implement `AgentRuntime` cho OpenCode | `apps/host/src/runtimes/opencode/` |
| `ChangeFeed` trong `http/` | Chuyển change notice từ store tới Browser | `apps/host/src/http/change-feed.ts` |

`runs/` không import module, Express, SQL driver hay adapter trong `runtimes/`. Module dùng type trong `runs/ports.ts` và public operation của `runs/`. Composition root `server.ts` tạo adapter, store và contribution, rồi truyền chúng vào `runs/`. Xem thêm [Project Structure](../conventions/project-structure.md).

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

`ModelSelection` và `TerminalStatus` giữ nguyên định nghĩa trong `packages/contracts/src/requests.ts`. Module chats tạo `RunPlan` với `owner = { kind: 'chat', id: sessionId }`. Module deck tạo `RunPlan` cho lệnh deck và cho generation, với `sourceKinds` lấy từ nguồn của Brief.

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
}

export type RunResult =
  | { readonly status: 'completed'; readonly usage: RunUsage; commit?(): void }
  | { readonly status: 'failed'; readonly usage: RunUsage; readonly error: RunError }

export type RuntimeAvailability = { readonly available: true } | { readonly available: false; readonly code: string }

export interface AgentRuntime {
  readonly name: string
  availability(): Promise<RuntimeAvailability>
  run(input: RunInput, sink: RunSink): Promise<RunResult>
}

export interface ProviderResolver {
  resolve(selection: ModelSelection): Promise<ProviderRunSettings>
}
```

`RequestEventBody` giữ nguyên định nghĩa trong `packages/contracts/src/requests.ts`. `RunEvent` có ba loại `activity`, `text` và `notice`. `ProviderRunSettings` nằm trong `apps/host/src/runs/ports.ts` và cung cấp các trường mà `providerConfiguration` đọc trong `apps/host/src/runtimes/opencode/provider.ts`. Module providers implement `ProviderResolver`. `commit` chỉ chạy sau khi `apps/host/src/runs/lifecycle/run-controller.ts` đã lưu status `completed`.

Port `RunStore` trong `apps/host/src/runs/ports.ts` do `SqliteRunStore` trong `apps/host/src/db/run-store.ts` hiện thực trên `sessions.sqlite` (schema v9). Store khoá rule mỗi owner một run đang chạy bằng unique index trên `(owner_kind, owner_id)` với status `active` và `waiting_approval`, và trả `RUN_OWNER_BUSY` khi vi phạm. Thao tác admit ghi `requests`, `messages` và `attachments` trong cùng một transaction của `SessionDatabase` qua `RunStoreHooks` nối tại `apps/host/src/server.ts`.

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

## Map từ code lỗi sang category

| Code | Điều kiện hiện tại | Category |
| --- | --- | --- |
| `PROVIDER_AUTH` | Event lỗi có status `401` hoặc `403`, hoặc tên `ProviderAuthError` | `provider-auth` |
| `PROVIDER_RATE_LIMIT` | Event lỗi có status `429` | `provider-rate-limit` |
| `PROVIDER_MODEL_UNAVAILABLE` | Event lỗi có status `404` | `provider-model` |
| `PROVIDER_HTTP` | Event lỗi có status khác từ 100 đến 599 | `provider-other` |
| `RUNTIME_FAILED` | Event lỗi không có status, không có tên khớp và không báo ảnh | `provider-other` |
| `CONTEXT_LIMIT` | Tên lỗi khớp `context` hoặc `overflow` | `context-limit` |
| `IMAGE_INPUT_UNAVAILABLE` | Message của provider cho biết model không nhận ảnh | `input-unsupported` |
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
| `RUNTIME_INCOMPLETE` | Không bước nào chạy, không có lý do kết thúc, lý do kết thúc là `tool-calls`, hoặc không có session ID native | `runtime-incomplete` |

`provider-quota` và `provider-network` chưa có điều kiện nào. `NEW_RUNTIME_SESSION` và `CONVERSATION_SUMMARIZED` là notice, không phải lỗi. Code của admission, approval và lệnh ghi store (ví dụ `SESSION_BUSY`, `HOST_BUSY`, `APPROVAL_CONFLICT`) là code của `runs/lifecycle/`, không có category.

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
| `preferences` | `'host'` | `change_versions` trong `web.sqlite` | Notice `preferences` sau commit cho `theme` và `research`; `PREFERENCES_STALE` |

`requests`, `request_events` và `request_approvals` dùng event log với cursor `sequence`. Browser biết các bảng còn lại đổi qua event của request. Khi kết nối SSE, Host gửi một notice với `version` hiện tại. Browser đọc lại khi `version` của notice lớn hơn `version` đang có.

## Quyết định kiến trúc

### ADR-001: Run thuộc về owner có kiểu và ID, mỗi owner có tối đa một run đang chạy

- **Quyết định:** Contract của run dùng `owner: RunOwner` thay cho `sessionId`. Hiện `RunOwnerKind` chỉ có `'chat'`; owner kind mới thêm một member khi module của nó có code. `runs/` áp rule mỗi owner có tối đa một run ở status `active` hoặc `waiting_approval`; owner khác nhau chạy song song; giới hạn tổng số owner đang chạy giữ `HOST_BUSY`. Owner bận trả `RUN_OWNER_BUSY`; module chats map sang `SESSION_BUSY` ở HTTP wire.
- **Lý do:** Rule vẫn atomic nhờ unique index trên `(owner_kind, owner_id)` trong cùng transaction admit. `runs/` không cần biết chat, và owner kind mới không phải thêm rule.
- **Invariant cần giữ:** `runs/` không import module, Express, SQL driver hay adapter. HTTP wire giữ `sessionId`; chuyển đổi giữa `sessionId` và `owner` nằm ở module chats. Thao tác admit ghi `requests`, `messages`, `attachments` trong một transaction qua `RunStoreHooks`, nên `db/` không import `modules/`. Folder của run trong `runtimes/opencode/` lấy từ hash của `owner`, không phải chat ID. Binding session native của runtime có khoá là `owner_key` (`${owner.kind}:${owner.id}`).
- **Xét lại khi:** một owner kind cần nhiều run song song cho cùng owner.

### ADR-002: Port AgentRuntime trả event, usage và lỗi có phân loại

- **Quyết định:** `AgentRuntime` gồm `name`, `availability()`, `run(input, sink)`. Event gồm `activity`, `text`, `notice`; chỉ Host ghi `status` và `approval`. `sink.usage(total)` nhận usage cộng dồn, `RunResult` có usage cuối. Run lỗi trả `RunError = { category, code }`, với `category` thuộc union đóng `RunErrorCategory` và `code` giữ string hiện tại để HTTP wire không đổi. Đồng hồ timeout nằm trong adapter. `runs/budget/` dừng run qua abort signal khi vượt giới hạn.
- **Lý do:** Adapter biết OpenCode, `runs/` chỉ biết port; usage đi cùng kết quả nên run lỗi vẫn báo mức dùng; giữ `code` cho phép đổi port mà không đổi HTTP wire.
- **Invariant cần giữ:** Code của lifecycle (admission, ghi store) và text của `ToolResult` không phải category của runtime. `provider-quota` và `provider-network` có trong union nhưng chỉ thêm điều kiện khi có bằng chứng từ provider thật. `commit` chỉ chạy sau khi lifecycle lưu `completed`.
- **Xét lại khi:** sản phẩm quyết một loại lỗi provider không có trong union, hoặc runtime thứ hai không báo được `modelCalls`.

### ADR-003: Module góp phần chuẩn bị run qua contribution

- **Quyết định:** Module khởi chạy gửi `RunPlan` gồm owner, input, model selection, grant, contribution riêng và hook `next`/`closingText`. `RunGrants` có `publicResearch` và `sourceKinds`; module khởi chạy quyết grant trước khi chuẩn bị. `RunContribution.contribute` trả `RunParts` gồm instruction, tool set, resource. `runs/preparation/` gọi contribution đăng ký tại `server.ts` trước, rồi contribution trong plan; instruction nối theo thứ tự; tên tool trùng làm chuẩn bị thất bại. Lịch sử hội thoại là resource `conversation`. Một run có thể có nhiều pass qua `RunPlan.next(result)`. `stepLimit` mặc định 8 bước; generation dùng `'none'`. `ProviderResolver` đổi model selection thành provider settings; key không vào `RunPlan`.
- **Lý do:** Grant biến việc lọc tool ẩn thành dữ liệu kiểm được; contribution không sửa phần của nhau nên thứ tự chỉ ảnh hưởng instruction; grant riêng của deck nằm trong module deck.
- **Invariant cần giữ:** `runs/` không đọc `GenerationGrant` hay `GenerationCapability`. Phần thuộc riêng OpenCode (cấu hình, biến môi trường cô lập, MCP bridge, tham số dòng lệnh, tìm executable, hash resume guard, prompt khung) ở lại adapter. Skill chưa có trong `RunParts`.
- **Xét lại khi:** một contribution cần đọc phần của contribution khác, hoặc skill cần một kiểu phần mới.

### ADR-004: Mỗi aggregate người dùng thấy có version và phát change notice sau commit

- **Quyết định:** `ChangeNotice = { topic, key, version }` là tín hiệu đọc lại, không mang state. Aggregate: `deck`, `brief`, `outline`, `draft` theo chat; `chats`, `workspaces`, `providers`, `preferences` cho cả Host. Store tăng `version` trong cùng transaction với lệnh ghi và phát notice sau commit với `version` đã lưu. Lệnh ghi qua HTTP gửi `expectedVersion`; store từ chối khi version đã đổi bằng code hiện có (`BRIEF_STALE`, `OUTLINE_STALE`, `DRAFT_CONFLICT`) hoặc `<TOPIC>_STALE`. Topic `chats` là ngoại lệ: lệnh ghi chat không gửi `expectedVersion` và không có `CHATS_STALE`. `ChangeFeed` trong `apps/host/src/http/` chuyển notice qua SSE; listener throw bị xoá. Topic phạm vi Host stream trên `GET /api/changes`; topic phạm vi chat stream trên `GET /api/sessions/:sessionId/changes`; route SSE của deck giữ path và event `deck-changed`.
- **Lý do:** Tổng quát hoá pattern đã chạy đúng cho deck và giữ một nguồn dữ liệu: Browser luôn đọc lại state từ route đọc.
- **Invariant cần giữ:** Store phát notice sau commit với `version` đã lưu, không dùng hằng số. Request, event, approval và bảng run ghi dùng event log với cursor `sequence`, không dùng change notice. Các field danh sách chat lấy từ store khác không tăng `version` của `chats`.
- **Xét lại khi:** một màn hình cần biết phần nào của aggregate đã đổi, hoặc việc đọc lại cả aggregate quá chậm.
