# Task 1: Record the decisions in the use cases

Read this file to learn the steps of Task 1, which records three decisions of the product owner in `docs/UCs/` and moves OQ-030 to Resolved.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/use-cases.md`
- `docs/conventions/docs.md`
- `.agents/skills/ste-vi/SKILL.md`
- `docs/UCs/design-systems.md` (the section `Thiết lập design system cho các deck (UC-010)`)
- `docs/UCs/deck.md` (the rows `FR-093` to `FR-093.d` and the row `UC-002.A21`)
- `docs/open-questions.md` (the section `Quy ước`, the row `OQ-030` and the section `Resolved & Dropped`)

**Files:**
- Change: `docs/UCs/design-systems.md` (the rows `UC-010.A7`, `FR-096.c`, and new rows `UC-010.A12`, `FR-096.e`, `FR-097.d`, `FR-135.c`, and the paragraph that starts with `Mỗi design system có sẵn`)
- Change: `docs/UCs/deck.md` (the row `UC-002.A21` and a new row `FR-093.e`)
- Change: `docs/open-questions.md` (the row `OQ-030`)

**Interfaces:**
- Produces: the rule IDs `UC-010.A12`, `FR-096.e`, `FR-097.d`, `FR-135.c` and `FR-093.e`.

**STOP when:** One of the IDs `UC-010.A12`, `FR-096.e`, `FR-097.d`, `FR-135.c` or `FR-093.e` already exists in `docs/UCs/`.

**Forbidden:** Do not change a row or a paragraph that this task does not name.

- [x] **Step 1: Change the exception flows of UC-010**

In `docs/UCs/design-systems.md`, replace the row that starts with `| UC-010.A7 |` with this row:

```markdown
| UC-010.A7 | Tại bước 3. Hai quy tắc từ hai file thương hiệu không thống nhất, hoặc hai quy tắc trong lời người dùng không thống nhất, ví dụ hai màu chính khác nhau. Quay lại bước 2 | Hệ thống nêu cả hai quy tắc và nơi mỗi quy tắc đến từ đó. Hệ thống không chọn quy tắc nào. Hệ thống không lưu gì. Hệ thống giữ những gì người dùng đã đưa | Product owner | Confirmed |
```

Add this row directly after the row that starts with `| UC-010.A11 |`:

```markdown
| UC-010.A12 | Tại bước 2. Một quy tắc trong lời người dùng không thống nhất với một quy tắc trong file thương hiệu. Tiếp tục tại bước 3 | Hệ thống dùng quy tắc trong lời người dùng. Design system đề xuất nêu mỗi quy tắc của file bị thay, kèm file mà quy tắc đó đến từ đó | Product owner | Confirmed |
```

- [x] **Step 2: Change the rules of UC-010**

In `docs/UCs/design-systems.md`, replace the row that starts with `| FR-096.c |` with this row:

```markdown
| FR-096.c | Hệ thống nêu mỗi cặp quy tắc không thống nhất đến từ hai file thương hiệu, hoặc từ lời người dùng, kèm nơi mỗi quy tắc đến từ đó, và không chọn quy tắc nào trong hai quy tắc đó | — | — | Product owner | Confirmed |
```

Add this row directly after the row that starts with `| FR-096.d |`:

```markdown
| FR-096.e | Khi một quy tắc trong lời người dùng không thống nhất với một quy tắc trong file thương hiệu, hệ thống dùng quy tắc trong lời người dùng, và nêu quy tắc của file bị thay kèm file mà quy tắc đó đến từ đó | — | — | Product owner | Confirmed |
```

Add this row directly after the row that starts with `| FR-097.c |`:

```markdown
| FR-097.d | Khi lưu một design system tự tạo đã thay đổi, hệ thống giữ ID và tên, và tăng version của design system đó thêm 1. Mỗi deck đã dùng một version cũ giữ theme của version đó (FR-106) | — | — | Product owner | Confirmed |
```

Add this row directly after the row that starts with `| FR-135.b |`:

```markdown
| FR-135.c | Phần thiết lập cho người dùng chọn model đọc trong các model chọn được (BR-005). Lựa chọn ban đầu là model đã chọn của chat đang mở. Khi không có chat nào đang mở, lựa chọn ban đầu là model đầu tiên của danh sách | — | — | Product owner | Confirmed |
```

- [x] **Step 3: Change the open points in the paragraph**

In the paragraph of `docs/UCs/design-systems.md` that starts with `Mỗi design system có sẵn`, replace this text:

```markdown
Các điểm sau chưa được quyết: [model nào đọc quy tắc thương hiệu (OQ-030)](../open-questions.md#oq-030), [khi nào hai tên design system là cùng một tên (OQ-031)](../open-questions.md#oq-031), và [quy tắc về loại, số lượng và kích thước của file thương hiệu (OQ-032)](../open-questions.md#oq-032).
```

with this text:

```markdown
Người dùng chọn model đọc quy tắc thương hiệu trong phần thiết lập (FR-135.c). Các điểm sau chưa được quyết: [khi nào hai tên design system là cùng một tên (OQ-031)](../open-questions.md#oq-031) và [quy tắc về loại, số lượng và kích thước của file thương hiệu (OQ-032)](../open-questions.md#oq-032).
```

- [x] **Step 4: Change the deck rules**

In `docs/UCs/deck.md`, in the row that starts with `| UC-002.A21 |`, replace the text `Tại bước 3. Request yêu cầu dùng design system khác cho deck. Tiếp tục tại bước 3` with the text `Tại bước 3. Request yêu cầu dùng design system khác cho deck, hoặc version mới hơn của design system mà deck đang dùng. Tiếp tục tại bước 3`.

Add this row directly after the row that starts with `| FR-093.d |`:

```markdown
| FR-093.e | Khi một request chọn design system mà deck đang dùng và design system đó có version mới hơn version trong theme của deck, hệ thống áp version mới như khi chọn design system khác (FR-093.c, FR-093.d) | — | — | Product owner | Confirmed |
```

- [x] **Step 5: Move OQ-030 to Resolved**

In `docs/open-questions.md`, remove the row that starts with `| <a id="oq-030"></a>OQ-030 |` from its section. Add this row to the table of the section `Resolved & Dropped`, in the order of the IDs:

```markdown
| <a id="oq-030"></a>OQ-030 | Model chọn được nào đọc lời và file thương hiệu mà người dùng đưa khi thiết lập design system? | Resolved | Người dùng chọn model đọc trong phần thiết lập. Lựa chọn ban đầu là model đã chọn của chat đang mở, hoặc model đầu tiên của danh sách khi không có chat nào đang mở | [Design system (FR-135.c)](UCs/design-systems.md) |
```

- [x] **Step 6: Run the document check**

Run: `corepack pnpm@11.28.5 check:docs`
Expected: exit code 0.

Run: `git grep -n "oq-030" -- docs/UCs`
Expected: no line.

- [x] **Step 7: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
