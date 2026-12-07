# Task 16: Record the Revision 3 decisions and the baseline

Read this file to learn the steps of Task 16, which checks the rebase and records the Revision 3 rules and fail counts.

**Type:** Docs and diagnosis

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/use-cases.md`
- `.agents/skills/ste-vi/SKILL.md`
- `docs/UCs/deck.md` (the rows FR-021 to FR-021.k and FR-093 to FR-093.e)
- `docs/UCs/design-systems.md` (the rows FR-135 to FR-135.c)

**Files:**
- Change: `docs/UCs/deck.md`
- Change: `docs/UCs/design-systems.md`

**STOP when:** Task protocol, and also:
- A check of Step 1 fails. The rebase is not complete. A person must do it.
- `test:design-systems` or `test:web` gives a fail count that is not 0 in Step 4. The rebase broke Revision 1 or Revision 2.

**Forbidden:** Do not change a row that this task does not name. Do not change code.

- [x] **Step 1: Check the base**

Run each command:

```bash
test -d packages/contracts/src && test -z "$(git ls-files packages/host/contracts)" && echo contracts-moved
grep -c "NodeStyleOverrides" packages/presentation/document/src/contracts.ts
grep -c "catalog: DesignCatalog = builtInDesignCatalog" packages/presentation/design/src/index.ts
test -f packages/contracts/src/design-system-validation.ts && echo design-validation-moved
git status --short -- packages apps e2e
```

Expected: `contracts-moved`. A number that is not 0. A number that is not 0. `design-validation-moved`. The last command prints nothing.

- [x] **Step 2: Add the rows of `docs/UCs/deck.md`**

Add this row after the row `FR-021.k`:

```markdown
| FR-021.l | Mỗi lựa chọn của câu hỏi design system hiển thị một slide mẫu và các màu chính dựng từ theme của design system đó | — | — | Product owner (duyệt plan Revision 3) | Confirmed |
```

Add these rows after the row `FR-093.e`:

```markdown
| FR-093.f | Người dùng chỉ được chọn design system khác cho deck khi mọi slide của deck đã dựng xong. Khi deck còn slide chưa dựng, hệ thống không thay đổi gì và báo lý do | — | — | Product owner (duyệt plan Revision 3) | Confirmed |
| FR-093.g | Sau khi thay đổi design system của deck, hệ thống báo số slide đã kiểm tra lại và nêu mỗi slide có cảnh báo bố cục. Slide có cảnh báo vẫn dùng theme mới, như sau một thay đổi trực tiếp của người dùng. Đây là ngoại lệ của FR-092, vì người dùng chọn thay đổi này | — | — | Product owner (chọn lưu kèm cảnh báo khi duyệt plan Revision 3) | Confirmed |
```

- [x] **Step 3: Add the rows of `docs/UCs/design-systems.md`**

Add these rows after the last row of FR-135:

```markdown
| FR-144 | Màn hình design systems hiển thị mỗi design system mà người dùng được phép chọn, với tên, một slide mẫu dựng từ theme, nhóm có sẵn hoặc tự tạo, và thời điểm lưu của design system tự tạo | — | — | Product owner (duyệt plan Revision 3) | Confirmed |
| FR-144.b | Người dùng mở màn hình design systems từ thanh bên và từ câu hỏi design system của interview. Chat đang mở và draft của chat giữ như cũ | — | — | Product owner (duyệt plan Revision 3) | Confirmed |
```

Run: `grep -rn "FR-144" docs/UCs | wc -l`
Expected: `2`.

Run: `corepack pnpm@11.28.5 check:docs`
Expected: exit code 0.

- [x] **Step 4: Record the fail counts**

Run: `corepack pnpm@11.28.5 build`
Expected: exit code 0.

Run each command. Copy the line `ℹ fail` of each command, or the exit code when the command has no such line. Run each long command in the background with its log in a file, because the machine has little memory:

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

Write the table `Fail counts before Revision 3` in the report, with the columns `Command`, `Fail count` and `Count before Revision 2` (the counts of the Global Constraints of Revision 2: `test:deck-review` 9, `test:generation-publication` 7, `test:layouts` 2, `test:local-foundation` 4, `test:local-web` 1). For each count that is different from the count before Revision 2, copy the names of the failed tests.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
