# Task 10: Record the Revision 2 decisions in the use cases

Read this file to learn the steps of Task 10, which records the interview, delete and saved time decisions of the product owner in `docs/UCs/`.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/use-cases.md`
- `docs/conventions/docs.md`
- `.agents/skills/ste-vi/SKILL.md`
- `docs/UCs/deck.md` (the rows `FR-021` to `FR-021.f`)
- `docs/UCs/design-systems.md` (the rows `FR-097` to `FR-098.b`)

**Files:**
- Change: `docs/UCs/deck.md` (new rows `FR-021.g`, `FR-021.h`, `FR-021.i`, `FR-021.j`, `FR-021.k`)
- Change: `docs/UCs/design-systems.md` (new rows `FR-097.e`, `FR-098.c`)

**Interfaces:**
- Produces: the rule IDs `FR-021.g`, `FR-021.h`, `FR-021.i`, `FR-021.j`, `FR-021.k`, `FR-097.e` and `FR-098.c`.

**STOP when:** One of the IDs `FR-021.g`, `FR-021.h`, `FR-021.i`, `FR-021.j`, `FR-021.k`, `FR-097.e` or `FR-098.c` already exists in `docs/UCs/`.

**Forbidden:** Do not change a row or a paragraph that this task does not name.

- [x] **Step 1: Add the interview rules**

In `docs/UCs/deck.md`, add these rows directly after the row that starts with `| FR-021.f |`, in this order:

```markdown
| FR-021.g | Với câu hỏi chọn design system, các câu trả lời gợi ý là tên của mọi design system có sẵn và tự tạo: design system có sẵn trước, rồi các design system tự tạo theo tên | — | — | Product owner | Confirmed |
| FR-021.h | Khi lời người dùng nêu một design system trong danh sách, hệ thống đặt design system đó lên đầu các câu trả lời gợi ý, chọn sẵn nó và hiện đoạn lời khớp. Người dùng đổi được lựa chọn này | — | — | Product owner | Confirmed |
| FR-021.i | Request kế tiếp gửi câu trả lời được chọn sẵn như một câu trả lời đã chọn (FR-021.e). Câu trả lời được chọn sẵn mà người dùng không đổi không chặn việc bỏ qua các câu hỏi còn lại (FR-021.f) | — | — | Product owner | Confirmed |
| FR-021.j | Khi người dùng bỏ qua câu hỏi chọn design system và lời người dùng nêu một design system trong danh sách, hệ thống dùng design system đó. Khi lời người dùng không nêu design system nào trong danh sách, hệ thống dùng design system mặc định (BR-003) | — | — | Product owner | Confirmed |
| FR-021.k | Khi brief chưa khóa dùng một design system tự tạo đã bị xoá, request kế tiếp hỏi lại câu hỏi chọn design system | — | — | Agent đề xuất: một tham chiếu không còn trong danh sách không được chặn chat | Proposed |
```

- [x] **Step 2: Add the design system rules**

In `docs/UCs/design-systems.md`, add this row directly after the row that starts with `| FR-097.d |`:

```markdown
| FR-097.e | Hệ thống giữ thời điểm lưu version mới nhất của mỗi design system tự tạo | — | — | Product owner | Confirmed |
```

Add this row directly after the row that starts with `| FR-098.b |`:

```markdown
| FR-098.c | Trước khi xoá một design system tự tạo, hệ thống hỏi người dùng xác nhận, và nói rằng mỗi deck đã dùng design system đó giữ theme của deck (FR-106) | — | — | Product owner | Confirmed |
```

- [x] **Step 3: Run the document check**

Run: `corepack pnpm@11.28.5 check:docs`
Expected: exit code 0.

Run: `git grep -c -E "^\| (FR-021\.[g-k]|FR-097\.e|FR-098\.c) \|" -- docs/UCs`
Expected: two lines. The line of `docs/UCs/deck.md` ends with `:5`, and the line of `docs/UCs/design-systems.md` ends with `:2`.

- [x] **Step 4: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
