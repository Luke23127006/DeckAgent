# Task 48: Record the Revision 7 decisions and the baseline

Read this file to record the Revision 7 rules and the fail counts before Revision 7 (Task 48).

**Type:** Docs and diagnosis

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/use-cases.md` (the heading `Gap analysis`)
- `.agents/skills/ste-vi/SKILL.md`
- `docs/UCs/design-systems.md` (the rows BR-017.V6, BR-017.V7, FR-097 to FR-097.g, FR-099.d, FR-099.e and FR-099.f)

**Files:**
- Change: `docs/UCs/design-systems.md`

**STOP when:** Task protocol, and also: in Step 3, `test:design-systems` gives a fail count that is not 0. Or `test:ui-visual` gives an exit code that is not 0.

**Forbidden:** Do not change a row that this task does not name. Do not change code.

- [x] **Step 1: Add and change the rows of `docs/UCs/design-systems.md`**

Change the row `BR-017.V6` to this row:

```markdown
| BR-017.V6 | Mỗi file logo mà design system lưu có kích thước tối đa 256 KiB (262.144 byte). Mỗi file font có kích thước tối đa 2 MiB (2 × 1.048.576 byte). File lớn hơn bị từ chối | 256 KiB, 2 MiB | Khi thêm file | Người dùng (chọn khi duyệt plan Revision 6 và Revision 7) | Confirmed |
```

Add this row after the row `BR-017.V7`:

```markdown
| BR-017.V8 | Logo của design system có một vị trí trên slide: một trong bốn góc (trên trái, trên phải, dưới trái, dưới phải) và một trong ba cỡ (nhỏ 24 px, vừa 32 px, lớn 40 px chiều cao). Logo nằm trong lề của slide, nên không che nội dung và không đẩy nội dung | 4 góc, 3 cỡ | Khi lưu | Người dùng (chọn khi duyệt plan Revision 7) | Confirmed |
```

Add this row after the row `FR-097.g`:

```markdown
| FR-097.h | Danh sách deck để bắt đầu gồm mỗi deck có ít nhất một slide, ở mọi workspace. Deck thay đổi gần nhất đứng đầu. Hệ thống lấy các giá trị theme, quy tắc bằng lời, logo và font của deck | — | Khi bắt đầu | Người dùng (chọn khi duyệt plan Revision 7) | Confirmed |
```

Change the row `FR-099.d` to this row:

```markdown
| FR-099.d | Lời quy tắc thương hiệu có thể để trống khi người dùng bắt đầu từ một deck, hoặc khi có ít nhất một file mà hệ thống đọc được, hoặc một file logo hoặc font có cách dùng. Trong các trường hợp khác, khi không có lời, hệ thống không bắt đầu việc đọc | — | Khi bắt đầu đọc | Product owner (duyệt plan Revision 6 và Revision 7) | Confirmed |
```

Add these rows after the row `FR-099.f`:

```markdown
| FR-099.g | Mỗi slide mà hệ thống tạo hoặc sửa bằng một design system có logo có vị trí sẽ hiển thị logo ở vị trí đó, trong HTML và trong PPTX. PPTX không hiển thị logo `.svg`. Slide đã có trước giữ nguyên | — | Khi tạo hoặc sửa slide | Người dùng (chọn khi duyệt plan Revision 7) | Confirmed |
| FR-099.h | Hệ thống lấy vị trí logo từ lời người dùng hoặc từ chữ trong file thương hiệu, và nêu nơi vị trí đến từ đó. Khi không có vị trí, người dùng chọn vị trí khi xem design system đề xuất. Hệ thống không tự chọn vị trí, và không lưu design system có logo mà không có vị trí | — | Khi xem và khi lưu | Người dùng (chọn khi duyệt plan Revision 7) | Confirmed |
```

Run: `grep -c -E "^\| (BR-017\.V8|FR-097\.h|FR-099\.g|FR-099\.h) " docs/UCs/design-systems.md`
Expected: `4`.

Run: `grep -c "262.144 byte" docs/UCs/design-systems.md`
Expected: `1`.

Run: `corepack pnpm@11.28.5 check:docs`
Expected: exit code 0.

- [x] **Step 2: Build**

Run: `corepack pnpm@11.28.5 build`
Expected: exit code 0.

- [x] **Step 3: Record the fail counts**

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

On this machine, `os.tmpdir()` can give a short 8.3 path, and then the renderer gives `ARTIFACT_RENDERER_UNAVAILABLE`. When a renderer test fails with that code, set `TEMP` and `TMP` to the long path of the temporary folder. Then run the command again, and write both results.

When `test:web` fails, run it one more time. Write both results. A test that fails with `Test timed out in 5000ms` in one run and passes in the other run is flaky. Name it in the report.

Write the table `Fail counts before Revision 7` in the report, with the columns `Command` and `Fail count`. For each count that is not 0, copy the names of the failed tests.

- [x] **Step 4: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
