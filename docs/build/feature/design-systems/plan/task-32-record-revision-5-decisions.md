# Task 32: Record the Revision 5 decisions and the baseline

Read this file to record the brand file rules and the fail counts before Revision 5 (Task 32).

**Type:** Docs and diagnosis

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/use-cases.md` (the heading `Gap analysis`)
- `.agents/skills/ste-vi/SKILL.md`
- `docs/UCs/design-systems.md` (the rows BR-017 to BR-017.V2, FR-099 to FR-099.c, and the table of `## Gap analysis`)
- `docs/open-questions.md` (the row OQ-032, and the table of `## Resolved & Dropped`)

**Files:**
- Change: `docs/UCs/design-systems.md`
- Change: `docs/open-questions.md`

**STOP when:** Task protocol, and also: in Step 4, `test:design-systems` gives a fail count that is not 0. Or `test:web` gives an exit code that is not 0.

**Forbidden:** Do not change a row that this task does not name. Do not change code.

- [x] **Step 1: Add the rows of `docs/UCs/design-systems.md`**

Add these rows after the row `BR-017.V2`:

```markdown
| BR-017.V3 | File thương hiệu mà người dùng đưa vào lúc thiết lập có loại thuộc danh sách đóng: `.txt`, `.md`, `.pdf`, `.docx`, `.pptx`, `.zip`, `.png`, `.jpg`, `.jpeg`, `.svg`, `.ttf`, `.otf`, `.woff2` | 13 loại | Khi thêm file | Người dùng (chọn cho OQ-032 khi duyệt plan Revision 5) | Confirmed |
| BR-017.V4 | Một lần thiết lập nhận tối đa 10 file thương hiệu. File bị từ chối vẫn được tính cho đến khi người dùng bỏ nó | 10 file | Khi thêm file | Người dùng (chọn cho OQ-032 khi duyệt plan Revision 5) | Confirmed |
| BR-017.V5 | Mỗi file thương hiệu có kích thước tối đa 20 MiB (20 × 1.048.576 byte), bằng giới hạn của file đính kèm trong request (BR-001.V3) | 20 MiB | Khi thêm file | Người dùng (chọn cho OQ-032 khi duyệt plan Revision 5) | Confirmed |
```

Add these rows after the row `FR-099.c`:

```markdown
| FR-099.d | Lời quy tắc thương hiệu có thể để trống khi có ít nhất một file mà hệ thống đọc được. Khi không có lời và không có file đọc được, hệ thống không bắt đầu việc đọc | — | Khi bắt đầu đọc | Product owner (duyệt plan Revision 5) | Confirmed |
| FR-099.e | Hệ thống đọc chữ trong file `.txt`, `.md`, `.pdf`, `.docx`, `.pptx` và `.zip`. Hệ thống nhận file ảnh, `.svg` và file font nhưng chưa đọc và chưa lưu chúng; hệ thống nêu mỗi file đó trong danh sách quy tắc không dùng, với lý do `DeckAgent does not read or save logo and font files in this version.` | — | Khi đọc | Người dùng (chọn cho OQ-032 khi duyệt plan Revision 5) | Confirmed |
```

In the table of `## Gap analysis`, change the row `GAP-01`: the column `Quyết định` becomes `BR-017.V3, BR-017.V4, BR-017.V5` and the column `Trạng thái` becomes `Closed`.

Run: `grep -c -E "BR-017\.V[345]|FR-099\.[de]" docs/UCs/design-systems.md`
Expected: `6` (the five new rows and the row `GAP-01`).

- [x] **Step 2: Move OQ-032 in `docs/open-questions.md`**

Delete the row `OQ-032` from the table of `## Use cases`. Add this row at the end of the table of `## Resolved & Dropped`:

```markdown
| <a id="oq-032"></a>OQ-032 | Loại, số lượng và kích thước nào của file thương hiệu mà người dùng đưa vào lúc thiết lập một design system? | Resolved | Loại của file đính kèm trong request, cộng `.svg`, `.ttf`, `.otf` và `.woff2`; tối đa 10 file; tối đa 20 MiB mỗi file | [Design system (BR-017.V3, BR-017.V4, BR-017.V5)](UCs/design-systems.md) |
```

Then in `docs/UCs/design-systems.md`, delete each link to `open-questions.md#oq-032` that remains outside the table of `## Gap analysis`. If the paragraph before the table of the exception flows names no open question, delete the sentence that says that a point is not decided.

Run: `grep -c "oq-032" docs/open-questions.md`
Expected: `1`.

Run: `corepack pnpm@11.28.5 check:docs`
Expected: exit code 0.

- [x] **Step 3: Build**

Run: `corepack pnpm@11.28.5 build`
Expected: exit code 0.

- [x] **Step 4: Record the fail counts**

Run each command. Run each long command in the background with its log in a file, because the machine has little memory. Copy the line `ℹ fail` of each command, or the exit code when the command has no such line:

```bash
corepack pnpm@11.28.5 test:deck-review
corepack pnpm@11.28.5 test:generation-publication
corepack pnpm@11.28.5 test:layouts
corepack pnpm@11.28.5 test:local-foundation
corepack pnpm@11.28.5 test:local-web
corepack pnpm@11.28.5 test:direct-edit
corepack pnpm@11.28.5 test:design-systems
corepack pnpm@11.28.5 test:web
```

Expected: `test:design-systems` gives `ℹ fail 0`. `test:web` gives exit code 0. The other commands can give any count.

Write the table `Fail counts before Revision 5` in the report, with the columns `Command` and `Fail count`. For each count that is not 0, copy the names of the failed tests.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
