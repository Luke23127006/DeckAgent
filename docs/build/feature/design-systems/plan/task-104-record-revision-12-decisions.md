# Task 104: Record the Revision 12 decisions

Read this file to learn the steps of Task 104, which records the Revision 12 decisions in the use cases and measures the baseline.

**Type:** Diagnosis

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (the rows `BR-017.V11`, `BR-017.V12`, `FR-096.i`, `FR-096.j`, `FR-099.n`, `FR-106`, `FR-106.b`, `FR-144.e`)
- `docs/UCs/deck.md` (the rows `BR-018.V3`, `FR-008.d`, `FR-021.m`)
- `docs/conventions/use-cases.md` (the heading `Rule có số đo`)
- `docs/conventions/docs.md` (the headings `Giá trị cụ thể có nguồn` and `ID`)

**Files:**
- Change: `docs/UCs/design-systems.md`, `docs/UCs/deck.md`

**Interfaces:** none

**STOP when:** A row that this task names is not in the file.

**Forbidden:** Change a row of a use case that this task does not name. Delete a row.

- [x] **Step 1: Mark the dropped rows**

In each row of this table, change only the column `Trạng thái` to the text in the column `New status`. Keep the other columns.

| File | ID | New status |
| --- | --- | --- |
| `design-systems.md` | BR-017.V11 | `Dropped (người dùng bỏ các design system có sẵn theo loại deck ngày 2026-12-13)` |
| `design-systems.md` | BR-017.V12 | `Dropped (người dùng bỏ loại deck và layout ưu tiên ngày 2026-12-13)` |
| `design-systems.md` | FR-096.i | `Dropped (người dùng bỏ loại deck ngày 2026-12-13)` |
| `design-systems.md` | FR-096.j | `Dropped (người dùng bỏ ô nội dung muốn trình bày ngày 2026-12-13)` |
| `design-systems.md` | FR-099.n | `Dropped (người dùng bỏ layout ưu tiên ngày 2026-12-13)` |
| `design-systems.md` | FR-144.e | `Dropped (người dùng bỏ loại deck ngày 2026-12-13)` |
| `deck.md` | BR-018.V3 | `Dropped (người dùng bỏ template HTML Basic phiên bản 1 đến 3 ngày 2026-12-13)` |
| `deck.md` | FR-008.d | `Dropped (người dùng bỏ loại deck ngày 2026-12-13)` |
| `deck.md` | FR-021.m | `Dropped (người dùng bỏ loại deck ngày 2026-12-13)` |

- [x] **Step 2: Add the rows**

Add these rows. Put each row directly after the row in the column `After`. Each row has the six columns `ID | Rule | Giá trị | Đo tại | Nguồn | Trạng thái`. Copy each cell as it is.

| File | After | ID | Rule | Giá trị | Đo tại | Nguồn | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `design-systems.md` | BR-017.V12 | BR-017.V13 | Hệ thống có một design system có sẵn: DeckAgent Neutral | 1 design system | Khi xem thư viện, khi chọn design system | Người dùng (chọn hướng mới của design system ngày 2026-12-13) | Confirmed |
| `design-systems.md` | FR-106.b | FR-106.c | Một deck đã dùng một design system có sẵn mà hệ thống không còn có giữ theme của deck, và được hiển thị và thay đổi như trước | — | — | Người dùng (duyệt đề xuất của agent ngày 2026-12-13): giữ theme như với design system tự tạo đã xoá, vì deck lưu theme của nó | Confirmed |
| `deck.md` | BR-018.V3 | BR-018.V4 | Template HTML Basic chỉ có phiên bản 4. Phiên bản 4 có các layout: bìa, phân đoạn, tiêu đề và nội dung, hai cột, số liệu chính, ảnh và chữ, hai ảnh, mục lục, thẻ, con số lớn, mốc thời gian, trích dẫn, bảng và slide kết thúc | 14 layout | Khi chọn template, khi dựng slide | Người dùng (chọn hướng mới của design system ngày 2026-12-13) | Confirmed |
| `deck.md` | BR-018.V4 | FR-145 | Ở lần khởi động đầu tiên sau bản cập nhật bỏ template HTML Basic phiên bản 1 đến 3, hệ thống xoá mỗi deck dùng phiên bản 1, 2 hoặc 3 | — | — | Người dùng (chọn ngày 2026-12-13) | Confirmed |
| `deck.md` | FR-145 | FR-145.b | Khi hệ thống xoá một deck dùng template đã bỏ (FR-145), chat của deck giữ cuộc hội thoại, mất outline và Brief, và có thể tạo deck mới | — | — | Người dùng (duyệt đề xuất của agent ngày 2026-12-13): chat vẫn mở được. Outline và Brief cũ dùng template đã bỏ | Confirmed |

- [x] **Step 3: Run the document linter**

Run: `corepack pnpm@11.28.5 check:docs`

Expected: exit code 0.

- [x] **Step 4: Measure the baseline**

Run each command and write its fail count in the table `Baseline` of the report, with the columns `Command | Exit code | Fail count`:

`corepack pnpm@11.28.5 build`, `corepack pnpm@11.28.5 lint`, `corepack pnpm@11.28.5 test:design-systems`, `corepack pnpm@11.28.5 test:layouts`, `corepack pnpm@11.28.5 test:direct-edit`, `corepack pnpm@11.28.5 test:generation-publication`, `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000`, `corepack pnpm@11.28.5 test:ui-visual`, `corepack pnpm@11.28.5 check:docs`.

Expected: each command runs to the end. A fail count that is not 0 is not a STOP in this step.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
