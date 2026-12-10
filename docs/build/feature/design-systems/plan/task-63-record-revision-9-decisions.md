# Task 63: Record the Revision 9 decisions and the baseline

Read this file to learn how Task 63 records the Revision 9 rules and the fail counts before Revision 9.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (the rule table of UC-010)
- `docs/conventions/use-cases.md`
- `docs/conventions/docs.md`
- `.agents/skills/ste-vi/SKILL.md`

**Files:**
- Change: `docs/UCs/design-systems.md` (the row `BR-017`, and new rows after `BR-017.V8`, `FR-096.f` and `FR-099.h`)

**Interfaces:**
- Uses: none
- Produces: the rule IDs `BR-017.V9`, `FR-096.g`, `FR-099.i`, `FR-099.j` and the changed `BR-017`

**STOP when:** Task protocol only

**Forbidden:** Change a row that this task does not name.

- [x] **Step 1: Change the row `BR-017`**

Replace the text of the Rule column with:

`Mỗi design system có các giá trị theme của rule này, chỉ chứa các loại file thương hiệu của rule này, và có thể có một khung slide (BR-017.V9)`

Keep the other columns.

- [x] **Step 2: Add the row `BR-017.V9` after the row `BR-017.V8`**

| Column | Value |
| --- | --- |
| ID | `BR-017.V9` |
| Rule | `Khung slide của design system là danh sách từ 1 đến 12 hình. Mỗi hình là hình chữ nhật, hình chữ nhật bo góc hoặc hình elip, với một vị trí, một kích thước và một màu. Khung nằm phía sau nội dung của mỗi slide, nên khung không che nội dung và không đẩy nội dung. Khung không có chữ` |
| Value | `1 đến 12 hình` |
| Measured at | `Khi lưu` |
| Source | `Người dùng (chọn khi duyệt plan Revision 9)` |
| Status | `Confirmed` |

- [x] **Step 3: Add the row `FR-096.g` after the row `FR-096.f`**

| Column | Value |
| --- | --- |
| ID | `FR-096.g` |
| Rule | `Khi xem design system đề xuất, người dùng thấy khung slide trên slide mẫu và được bỏ khung. Việc bỏ chỉ thay đổi đề xuất` |
| Value | `—` |
| Measured at | `Khi xem đề xuất` |
| Source | `Người dùng (chọn khi duyệt plan Revision 9)` |
| Status | `Confirmed` |

- [x] **Step 4: Add the rows `FR-099.i` and `FR-099.j` after the row `FR-099.h`**

| Column | `FR-099.i` | `FR-099.j` |
| --- | --- | --- |
| Rule | `Với mỗi file .pptx mẫu, hệ thống đếm font, cỡ chữ, màu chữ và màu hình trên các slide. Hệ thống đưa bản đếm cho model đọc quy tắc thương hiệu như một phần chữ của file, tên là style summary. Lời của người dùng đi trước giá trị lấy từ bản đếm. Hệ thống không đếm màu chữ của slide có ảnh phủ kín slide` | `Hệ thống lấy khung slide từ các hình có màu lặp lại ở cùng vị trí trên ít nhất một nửa số slide của một file .pptx mẫu (BR-017.V9). Hình có chữ, và hình làm chữ khó đọc, không vào khung. Hệ thống nêu các hình đó trong danh sách quy tắc không dùng, kèm lý do. Mỗi slide mà hệ thống tạo hoặc sửa bằng design system có khung sẽ hiển thị khung, trong HTML và trong PPTX. Slide đã có trước giữ nguyên` |
| Value | `—` | `Một nửa số slide, 12 hình` |
| Measured at | `Khi đọc` | `Khi đọc, khi tạo hoặc sửa slide` |
| Source | `Người dùng (chọn khi duyệt plan Revision 9)` | `Người dùng (chọn khi duyệt plan Revision 9)` |
| Status | `Confirmed` | `Confirmed` |

Use the column order and the cell format of the table that has the rows.

- [x] **Step 5: Check the rows and the documents**

Run: `grep -c -E "^\| (BR-017\.V9|FR-096\.g|FR-099\.i|FR-099\.j) " docs/UCs/design-systems.md && corepack pnpm@11.28.5 check:docs`
Expected: exit code 0. The count is `4`, and the last line contains `0 error(s)`.

- [x] **Step 6: Record the fail counts before Revision 9**

Run each command after `corepack pnpm@11.28.5 build`, with `TEMP` and `TMP` set as in Global Constraints:

`test:deck-review`, `test:generation-publication`, `test:layouts`, `test:local-foundation`, `test:local-web`, `test:direct-edit`, `test:design-systems`, `test:web`, `test:ui-visual`, and `node --test "packages/contracts/tests/*.test.mjs" "packages/presentation/html/tests/*.test.mjs" "packages/presentation/pptx/tests/*.test.mjs" "packages/presentation/design/tests/*.test.mjs" e2e/http-edge.test.mjs`.

Expected: each command ends. Write the table `Fail counts before Revision 9` with the columns `Command | Fail count | Failed tests`. Take the count from the `ℹ fail` line, or from the `Tests` line of Vitest. For each failed test that fails with `EPERM`, run its file alone one time and write the result in `Failed tests`.

- [x] **Step 7: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
