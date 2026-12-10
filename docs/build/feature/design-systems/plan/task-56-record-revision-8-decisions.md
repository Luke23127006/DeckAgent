# Task 56: Record the Revision 8 decisions and the baseline

Read this file to learn how Task 56 records the Revision 8 rules and the fail counts before Revision 8.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (the rule table of UC-010)
- `docs/UCs/deck.md` (the rows `FR-093` to `FR-093.g`)
- `docs/conventions/use-cases.md`
- `docs/conventions/docs.md`
- `.agents/skills/ste-vi/SKILL.md`

**Files:**
- Change: `docs/UCs/design-systems.md` (the rows `FR-099.h`, and new rows after `FR-096.e`, `FR-098.c`)
- Change: `docs/UCs/deck.md` (a new row after `FR-093.g`)

**Interfaces:**
- Uses: none
- Produces: the rule IDs `FR-093.h`, `FR-096.f`, `FR-098.d` and the changed `FR-099.h`

**STOP when:** Task protocol only

**Forbidden:** Change a row that this task does not name.

- [x] **Step 1: Change the row `FR-099.h` of `docs/UCs/design-systems.md`**

Replace the text of the Rule column with:

`Hệ thống lấy vị trí logo từ lời người dùng, từ chữ trong file thương hiệu, hoặc từ vị trí của ảnh logo trong file .pptx mẫu, theo thứ tự đó, và nêu nơi vị trí đến từ đó. Ảnh trong file .pptx là logo khi byte của ảnh giống byte của file logo. Khi ảnh logo nằm ở các góc khác nhau, hoặc không nằm ở góc nào, hệ thống nêu điều đó và người dùng chọn vị trí. Khi không có vị trí, người dùng chọn vị trí khi xem design system đề xuất. Hệ thống không tự chọn vị trí, và không lưu design system có logo mà không có vị trí`

Set the Source column to `Người dùng (chọn khi duyệt plan Revision 7 và Revision 8)`. Keep the other columns.

- [x] **Step 2: Add the row `FR-096.f` after the row `FR-096.e`**

| Column | Value |
| --- | --- |
| ID | `FR-096.f` |
| Rule | `Khi xem design system đề xuất, người dùng được bỏ logo hoặc một font của đề xuất. Vai trò theme của font bị bỏ nhận lại giá trị của design system bắt đầu, hoặc font hệ thống khi giá trị đó là một font đã bỏ. Việc bỏ không thay đổi design system đã lưu nào và không thay đổi deck nào` |
| Value | `—` |
| Measured at | `Khi xem đề xuất` |
| Source | `Người dùng (chọn khi duyệt plan Revision 8)` |
| Status | `Confirmed` |

- [x] **Step 3: Add the row `FR-098.d` after the row `FR-098.c`**

| Column | Value |
| --- | --- |
| ID | `FR-098.d` |
| Rule | `Mỗi lần khởi động, hệ thống xoá byte của mỗi logo và font mà không design system nào và không deck nào dùng. Hệ thống không bao giờ xoá byte mà một deck còn dùng (FR-106)` |
| Value | `—` |
| Measured at | `Khi khởi động` |
| Source | `Người dùng (chọn khi duyệt plan Revision 8)` |
| Status | `Confirmed` |

- [x] **Step 4: Add the row `FR-093.h` after the row `FR-093.g` of `docs/UCs/deck.md`**

| Column | Value |
| --- | --- |
| ID | `FR-093.h` |
| Rule | `Khi tạo slide, hệ thống đưa cho model các quy tắc bằng lời của design system mà deck dùng, như dữ liệu hướng dẫn và không như lệnh. Khi một quy tắc bằng lời khác quy tắc của hệ thống, quy tắc của hệ thống được dùng` |
| Value | `—` |
| Measured at | `Khi tạo slide` |
| Source | `Người dùng (chọn khi duyệt plan Revision 8 của UC-010)` |
| Status | `Confirmed` |

Use the column order and the cell format of the table that has the row.

- [x] **Step 5: Check the rows and the documents**

Run: `grep -c -E "^\| (FR-096\.f|FR-098\.d|FR-099\.h) " docs/UCs/design-systems.md && grep -c -E "^\| FR-093\.h " docs/UCs/deck.md && corepack pnpm@11.28.5 check:docs`
Expected: exit code 0. The first count is `3`, the second count is `1`, and the last line contains `0 error(s)`.

- [x] **Step 6: Record the fail counts before Revision 8**

Run each command with `TEMP` and `TMP` set to `C:\Users\THIEN DUC\AppData\Local\Temp`, after `corepack pnpm@11.28.5 build`:

`test:deck-review`, `test:generation-publication`, `test:layouts`, `test:local-foundation`, `test:local-web`, `test:direct-edit`, `test:design-systems`, `test:web`, `test:ui-visual`, and `node --test "packages/contracts/tests/*.test.mjs" "packages/presentation/html/tests/*.test.mjs" "packages/presentation/pptx/tests/*.test.mjs" "packages/presentation/design/tests/*.test.mjs" e2e/http-edge.test.mjs`.

Expected: each command ends. Write the table `Fail counts before Revision 8` with the columns `Command | Fail count`. Take the count from the `ℹ fail` line, or from the `Tests` line of Vitest.

- [x] **Step 7: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
