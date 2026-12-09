# Task 40: Record the Revision 6 decisions and the baseline

Read this file to record the Revision 6 rules and the fail counts before Revision 6 (Task 40).

**Type:** Docs and diagnosis

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/use-cases.md` (the heading `Gap analysis`)
- `.agents/skills/ste-vi/SKILL.md`
- `docs/UCs/design-systems.md` (the rows BR-017.V2 to BR-017.V5, FR-099.d, FR-099.e, and the table of `## Gap analysis`)
- `docs/open-questions.md` (the row OQ-035, and the table of `## Resolved & Dropped`)

**Files:**
- Change: `docs/UCs/design-systems.md`
- Change: `docs/open-questions.md`

**STOP when:** Task protocol, and also: in Step 4, `test:design-systems` gives a fail count that is not 0. Or `test:ui-visual` gives an exit code that is not 0.

**Forbidden:** Do not change a row that this task does not name. Do not change code.

- [x] **Step 1: Add and change the rows of `docs/UCs/design-systems.md`**

Add these rows after the row `BR-017.V5`:

```markdown
| BR-017.V6 | Mỗi file logo hoặc file font mà design system lưu có kích thước tối đa 2 MiB (2 × 1.048.576 byte). File lớn hơn bị từ chối | 2 MiB | Khi thêm file | Người dùng (chọn khi duyệt plan Revision 6) | Confirmed |
| BR-017.V7 | Một design system có tối đa một logo, một font cho tiêu đề và một font cho nội dung | 3 file | Khi lưu | Người dùng (chọn khi duyệt plan Revision 6) | Confirmed |
```

Change the row `FR-099.d` to this row:

```markdown
| FR-099.d | Lời quy tắc thương hiệu có thể để trống khi có ít nhất một file mà hệ thống đọc được, hoặc một file logo hoặc font có cách dùng. Khi không có lời, không có file đọc được và không có file có cách dùng, hệ thống không bắt đầu việc đọc | — | Khi bắt đầu đọc | Product owner (duyệt plan Revision 6) | Confirmed |
```

Change the row `FR-099.e` to this row:

```markdown
| FR-099.e | Hệ thống đọc chữ trong file `.txt`, `.md`, `.pdf`, `.docx`, `.pptx` và `.zip`. Với file ảnh, `.svg` và file font, người dùng chọn cách dùng: logo cho file ảnh, font tiêu đề hoặc font nội dung cho file font, hoặc không dùng. Hệ thống nêu mỗi file không dùng trong danh sách quy tắc không dùng, với lý do `You did not choose a use for this file.` | — | Khi đọc | Người dùng (chọn khi duyệt plan Revision 6) | Confirmed |
```

Add this row after the row `FR-099.e`:

```markdown
| FR-099.f | Khi design system có font từ file, mỗi slide dùng design system đó nhúng file font, nên slide hiển thị đúng font trên mọi máy. Mẫu slide của design system hiển thị logo | — | Khi hiển thị slide và mẫu slide | Người dùng (chọn cho OQ-035 khi duyệt plan Revision 6) | Confirmed |
```

In the table of `## Gap analysis`, change the row `GAP-04`: the column of the decision becomes `FR-099.f` and the column of the state becomes `Closed`.

Run: `grep -c -E "BR-017\.V[67]|FR-099\.f" docs/UCs/design-systems.md`
Expected: `4` (the three new rows and the row `GAP-04`).

- [x] **Step 2: Move OQ-035 in `docs/open-questions.md`**

Delete the row `OQ-035` from the table of `## Use cases`. Add this row at the end of the table of `## Resolved & Dropped`:

```markdown
| <a id="oq-035"></a>OQ-035 | Khi font của một design system không có trên máy, hệ thống làm gì? | Resolved | Design system lưu file font; mỗi slide nhúng file font đó | [Design system (FR-099.f)](UCs/design-systems.md) |
```

Then in `docs/UCs/design-systems.md`, delete each link to `open-questions.md#oq-035` that remains outside the table of `## Gap analysis`.

Run: `grep -c "oq-035" docs/open-questions.md`
Expected: `1`.

Run: `corepack pnpm@11.28.5 check:docs`
Expected: exit code 0.

- [x] **Step 3: Build**

Run: `corepack pnpm@11.28.5 build`
Expected: exit code 0.

- [x] **Step 4: Record the fail counts**

Run each command. Run each long command in the background with its log in a file. Copy the line `ℹ fail` of each command, or the exit code when the command has no such line:

```bash
corepack pnpm@11.28.5 test:deck-review
corepack pnpm@11.28.5 test:generation-publication
corepack pnpm@11.28.5 test:layouts
corepack pnpm@11.28.5 test:local-foundation
corepack pnpm@11.28.5 test:local-web
corepack pnpm@11.28.5 test:direct-edit
corepack pnpm@11.28.5 test:design-systems
corepack pnpm@11.28.5 test:web
corepack pnpm@11.28.5 test:ui-visual
node --test "packages/contracts/tests/*.test.mjs" "packages/presentation/html/tests/*.test.mjs" "packages/presentation/pptx/tests/*.test.mjs" e2e/http-edge.test.mjs
```

Expected: `test:design-systems` gives `ℹ fail 0`. `test:ui-visual` gives exit code 0. The other commands can give any count.

When `test:web` fails, run it one more time. Write both results. A test that fails with `Test timed out in 5000ms` in one run and passes in the other run is flaky. Name it in the report.

Write the table `Fail counts before Revision 6` in the report, with the columns `Command` and `Fail count`. For each count that is not 0, copy the names of the failed tests.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
