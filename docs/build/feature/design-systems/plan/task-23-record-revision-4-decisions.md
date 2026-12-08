# Task 23: Record the Revision 4 decisions and the baseline

Read this file to learn the steps of Task 23, which records the name rules of Revision 4 and the fail counts before Revision 4.

**Type:** Docs and diagnosis

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/use-cases.md` (the heading `Gap analysis`)
- `.agents/skills/ste-vi/SKILL.md`
- `docs/UCs/design-systems.md` (the rows FR-097 to FR-097.e, FR-135 to FR-135.c, FR-144 to FR-144.b, and the table of `## Gap analysis`)
- `docs/open-questions.md` (the rows OQ-031 and OQ-033, and the table of `## Resolved & Dropped`)

**Files:**
- Change: `docs/UCs/design-systems.md`
- Change: `docs/open-questions.md`

**STOP when:** Task protocol, and also: in Step 4, `test:design-systems` gives a fail count that is not 0. Or `test:web` gives an exit code that is not 0.

**Forbidden:** Do not change a row that this task does not name. Do not change code.

- [x] **Step 1: Add the rows of `docs/UCs/design-systems.md`**

Add these rows after the row `FR-097.e`:

```markdown
| FR-097.f | Hai tên design system là cùng một tên khi chúng giống nhau sau khi bỏ khoảng trắng ở đầu và ở cuối, thay mỗi chuỗi khoảng trắng bằng một dấu cách, chuẩn hoá Unicode NFC và đổi sang chữ thường. Tên của design system có sẵn cũng được so sánh. Hệ thống lưu tên đã bỏ khoảng trắng ở đầu và ở cuối, với một dấu cách cho mỗi chuỗi khoảng trắng | — | Khi lưu | Người dùng (chọn cho OQ-031 khi duyệt plan Revision 4) | Confirmed |
| FR-097.g | Tên của một design system có từ 1 đến 200 ký tự, đếm sau khi áp dụng FR-097.f | 1 đến 200 ký tự | Khi lưu | Người dùng (chọn giới hạn của contract danh sách design system cho OQ-033 khi duyệt plan Revision 4) | Confirmed |
```

Add this row after the last row of FR-135:

```markdown
| FR-135.d | Lời mà người dùng đưa cho một lần đọc quy tắc thương hiệu dài tối đa 16.000 ký tự, bằng giới hạn của draft chat | 16.000 ký tự | Khi bắt đầu đọc | Product owner (duyệt plan Revision 4) | Confirmed |
```

Add this row after the row `FR-144.b`:

```markdown
| FR-144.c | Mỗi design system trong màn hình design systems có lệnh bắt đầu một design system mới từ design system đó. Design system tự tạo có thêm lệnh thay đổi và lệnh xoá | — | — | Product owner (duyệt plan Revision 4) | Confirmed |
```

In the paragraph before the table of the exception flows, change the text `[khi nào hai tên design system là cùng một tên (OQ-031)](../open-questions.md#oq-031) và ` to nothing. The paragraph then names only OQ-032 as not decided. Change the word `Các điểm sau chưa được quyết:` to `Điểm sau chưa được quyết:`.

In the table of `## Gap analysis`, change the row `GAP-02`: the column `Quyết định` becomes `FR-097.g` and the column `Trạng thái` becomes `Closed`.

Run: `grep -c -E "FR-097\.f|FR-097\.g|FR-135\.d|FR-144\.c" docs/UCs/design-systems.md`
Expected: `5` (the four new rows and the row `GAP-02`).

- [x] **Step 2: Move OQ-031 and OQ-033 in `docs/open-questions.md`**

Delete the rows `OQ-031` and `OQ-033` from the table of `## Use cases`. Add these rows at the end of the table of `## Resolved & Dropped`:

```markdown
| <a id="oq-031"></a>OQ-031 | Khi nào hai tên design system được coi là cùng một tên, ví dụ khác chữ hoa và chữ thường, hoặc khác khoảng trắng ở đầu hay cuối? | Resolved | Hai tên là cùng một tên sau khi bỏ khoảng trắng ở đầu và ở cuối, thay mỗi chuỗi khoảng trắng bằng một dấu cách, chuẩn hoá Unicode NFC và đổi sang chữ thường | [Design system (FR-097.f)](UCs/design-systems.md) |
| <a id="oq-033"></a>OQ-033 | Tên của một design system dài tối đa bao nhiêu ký tự? | Resolved | 200 ký tự, bằng giới hạn của contract danh sách design system | [Design system (FR-097.g)](UCs/design-systems.md) |
```

Run: `grep -c "oq-031\|oq-033" docs/open-questions.md`
Expected: `2`.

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

Write the table `Fail counts before Revision 4` in the report, with the columns `Command`, `Fail count` and `Count after Revision 3`. The counts after Revision 3 are: `test:deck-review` 9, `test:generation-publication` 8, `test:layouts` 2, `test:local-foundation` 0, `test:local-web` 0, `test:direct-edit` 1. For each count that is different, copy the names of the failed tests.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
