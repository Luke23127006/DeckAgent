# Task 85: Record the Revision 11 decisions

Read this file to learn the steps of Task 85, which records the Revision 11 decisions and measures the baseline.

**Type:** Diagnosis

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (the rows `BR-017.V1`, `BR-017.V9`, `BR-017.V10`, `FR-099.l`, `FR-144.d`)
- `docs/UCs/deck.md` (the rows `BR-018.V2`, `FR-008.c`, `FR-021.l`)
- `docs/conventions/use-cases.md`
- `docs/conventions/docs.md`

**Files:**
- Change: `docs/UCs/design-systems.md`, `docs/UCs/deck.md`

**Interfaces:** none

**STOP when:** Task protocol only

**Forbidden:** Change a row of a use case that this task does not name.

- [ ] **Step 1: Change the rows**

In `docs/UCs/design-systems.md`, change the text of these rows. Keep the other columns.

| ID | New text |
| --- | --- |
| BR-017.V1 | Giá trị theme là danh sách đóng các vai trò có tên. Màu: `color.background`, `color.surface`, `color.text`, `color.muted`, `color.accent`, `color.accent2`, `color.accent3`, `color.onAccent`, `color.border`. Họ font: `font.heading`, `font.body`. Cỡ chữ: `type.display`, `type.heading`, `type.body`, `type.caption`. Đơn vị khoảng cách: `space.unit`. Chiều cao dòng: `type.lineHeight`. Một theme không có `color.accent2` hoặc `color.accent3` dùng giá trị của `color.accent` cho vai trò đó |
| BR-017.V9 | Khung slide của design system là danh sách từ 1 đến 12 hình. Mỗi hình là hình chữ nhật, hình chữ nhật bo góc hoặc hình elip, với một vị trí, một kích thước, một màu nền hoặc không có màu nền, có thể có độ đục từ 5% đến 100% và có thể có một đường viền dày 1 đến 8 px. Hình không có màu nền thì phải có đường viền. Khung nằm phía sau nội dung của mỗi slide, nên khung không che nội dung và không đẩy nội dung. Khung không có chữ |
| BR-017.V10 | Bố cục slide của design system có thể có: lề trái và phải của slide, cách căn tiêu đề, kiểu của slide bìa, kiểu của slide phân đoạn, và góc của số trang, tên deck và tên phần. Kiểu của slide bìa hoặc slide phân đoạn có màu nền, màu chữ, cách căn tiêu đề, và không có khung, có khung của design system hoặc có khung riêng. Kiểu đó có thể có nền chuyển màu sang một màu thứ hai. Kiểu của slide phân đoạn có thể đánh số phần. Chữ của kiểu đọc được trên cả hai màu nền. Slide kết thúc dùng kiểu của slide bìa. Bố cục slide không có chữ của deck mẫu |

- [ ] **Step 2: Add the rows**

Add these rows. Put each row after the row with the nearest lower ID in its file. Each row has the columns of the table where it goes. The source of each row is `Người dùng (duyệt bản xem trước của Revision 11)` and the status is `Confirmed`.

| File | ID | Text | Measure | When |
| --- | --- | --- | --- | --- |
| `design-systems.md` | BR-017.V11 | Hệ thống có 11 design system có sẵn: DeckAgent Neutral, rồi Pitch Minimal, Pitch Bold Dark, Pitch Playful (pitching), Lecture Calm, Lecture Kids (bài giảng), Student Report, Student Creative, Heritage (học tập), Business Corporate, Business Green (doanh nghiệp). Mỗi design system có sẵn trừ DeckAgent Neutral thuộc một loại deck | 11 design system, 4 loại deck | Khi xem thư viện, khi chọn design system |
| `design-systems.md` | BR-017.V12 | Design system có thể có một loại deck và một danh sách layout ưu tiên. Layout ưu tiên là các layout của template HTML Basic phiên bản 4, không lặp lại | 1 đến 14 layout | Khi lưu |
| `design-systems.md` | FR-096.i | Khi tạo design system mới, người dùng chọn loại deck trước: pitching, bài giảng, học tập, doanh nghiệp hoặc loại khác. Danh sách để bắt đầu có các design system của loại đó và DeckAgent Neutral. Với loại khác, danh sách có mọi design system. Design system mới thuộc loại đã chọn | 4 loại deck | Khi bắt đầu |
| `design-systems.md` | FR-096.j | Người dùng có thể mô tả nội dung muốn trình bày. Hệ thống chọn các layout của template phù hợp với nội dung đó và hiển thị chúng khi xem đề xuất. Phần nội dung không có layout nào phù hợp được liệt kê. Màu, font, logo, khung và bố cục slide lấy từ lời và file của người dùng trước, phần không có thì lấy từ design system bắt đầu | Mô tả tối đa 2000 ký tự | Khi xem đề xuất |
| `design-systems.md` | FR-099.m | Khi kiểu của slide phân đoạn có đánh số phần, mỗi slide phân đoạn hiển thị số thứ tự của phần đó với hai chữ số. Số theo thứ tự hiện tại của các slide. File PPTX không có số phần | — | Khi xem deck |
| `design-systems.md` | FR-099.n | Khi design system của deck có layout ưu tiên, outline dùng layout ưu tiên cho nội dung phù hợp với layout đó | — | Khi lập outline |
| `design-systems.md` | FR-144.e | Thư viện nhóm các design system theo loại deck. Thẻ của design system có loại deck hiển thị loại deck đó | — | Khi xem thư viện |
| `deck.md` | BR-018.V3 | Template HTML Basic phiên bản 4 có các layout của phiên bản 3 và thêm các layout: mục lục, thẻ, con số lớn, mốc thời gian, trích dẫn, bảng và slide kết thúc. Deck đang dùng phiên bản 3 giữ phiên bản 3. Một lựa chọn template mới dùng phiên bản 4 | 7 layout mới | Khi chọn template, khi dựng slide |
| `deck.md` | FR-008.d | Khi loại deck là pitching, bài giảng, học tập hoặc doanh nghiệp, outline sắp các phần chính theo các phần thường có của loại deck đó, bỏ phần mà nguồn không hỗ trợ và giữ mỗi phần người dùng yêu cầu | 4 loại deck | Khi lập outline |
| `deck.md` | FR-021.m | Phỏng vấn hỏi loại deck trước câu hỏi design system. Khi người dùng chọn một loại, câu hỏi design system đưa ra các design system của loại đó và DeckAgent Neutral. Khi người dùng bỏ qua câu hỏi loại deck, câu hỏi design system đưa ra mọi design system | 4 loại deck | Khi phỏng vấn |

- [ ] **Step 3: Measure the baseline**

Run each command and write its fail count in the table `Baseline` of the report, with the columns `Command | Exit code | Fail count`:

`corepack pnpm@11.28.5 build`, `corepack pnpm@11.28.5 lint`, `corepack pnpm@11.28.5 test:design-systems`, `corepack pnpm@11.28.5 test:layouts`, `corepack pnpm@11.28.5 test:direct-edit`, `corepack pnpm@11.28.5 test:generation-publication`, `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000`, `corepack pnpm@11.28.5 test:ui-visual`, `corepack pnpm@11.28.5 check:docs`.

Expected: each command runs to the end. A fail count that is not 0 is not a STOP in this step.

- [ ] **Step 4: Record the tests that expect one built-in design system**

Run: `git grep -n -E "builtInDesignCatalog\.designSystems(\.length|\))|designSystems\)\.toHaveLength\(|designSystems, \[|designSystems\.length, 1|'deckagent-neutral'" -- "*.test.mjs" "*.test.tsx"`

Expected: exit code 0 and one or more lines.

Read each line and the test around it. Write the table `One built-in` with the columns `File | Line | Expects | Action`. Use this table for `Action`:

| Signal | Action |
| --- | --- |
| The test compares the full list of the built-in catalog, or its length | `Compare with the list of the built-in design systems of Revision 11` |
| The test compares a list of a custom catalog that starts with the built-in design systems | `Compare with the list of the built-in design systems of Revision 11` |
| The test takes `designSystems[0]` as DeckAgent Neutral | `Keep` |
| The test names `deckagent-neutral` as the default or as a fallback | `Keep` |
| No row matches | Write `unknown` and add the line to `Open items` in the report. |

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
