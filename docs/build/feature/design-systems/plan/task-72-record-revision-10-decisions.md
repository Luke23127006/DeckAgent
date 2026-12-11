# Task 72: Record the Revision 10 decisions

Read this file to learn the steps of Task 72, which records the decisions of Revision 10 in the use case and measures the baseline.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (the rows `BR-017`, `BR-017.V9`, `FR-096.g`, `FR-099.j`)
- `docs/conventions/use-cases.md`
- `docs/conventions/docs.md`

**Files:**
- Change: `docs/UCs/design-systems.md`

**Interfaces:** none

**STOP when:** Task protocol only

**Forbidden:** Change a row of the use case that this task does not name.

- [x] **Step 1: Change and add the rows**

Change the text of `BR-017` to: `Mỗi design system có các giá trị theme của rule này, chỉ chứa các loại file thương hiệu của rule này, và có thể có một khung slide (BR-017.V9) và một bố cục slide (BR-017.V10)`.

Add these rows. Put each row after the row with the nearest lower ID. Each row has the columns of the table where it goes. The source of each row is `Người dùng (chọn khi duyệt plan Revision 10)` and the status is `Confirmed`.

| ID | Text | Measure | When |
| --- | --- | --- | --- |
| BR-017.V10 | Bố cục slide của design system có thể có: lề trái và phải của slide, cách căn tiêu đề, kiểu của slide bìa, kiểu của slide phân đoạn, và góc của số trang, tên deck và tên phần. Kiểu của slide bìa hoặc slide phân đoạn có màu nền, màu chữ, cách căn tiêu đề và có hay không có khung. Bố cục slide không có chữ của deck mẫu | Lề 24 đến 96 px, tối đa 3 mục ở góc | Khi lưu |
| FR-096.h | Khi xem design system đề xuất, người dùng thấy bố cục slide và được bỏ bố cục slide. Việc bỏ chỉ thay đổi đề xuất | — | Khi xem đề xuất |
| FR-099.k | Hệ thống lấy bố cục slide từ các slide của một file .pptx mẫu: slide 1 là slide bìa, slide có màu nền khác với phần lớn các slide là slide phân đoạn, và chữ nhỏ lặp lại ở mép slide cho biết góc của số trang, tên deck và tên phần. Kiểu làm chữ khó đọc không được giữ. Ảnh phủ kín slide và mục ở góc của logo vào danh sách không dùng, kèm lý do | Một nửa số slide | Khi đọc |
| FR-099.l | Mỗi slide hiển thị số trang, tên deck và tên phần ở góc của bố cục slide, trừ slide bìa. Số trang theo thứ tự hiện tại của slide. Khi design system có kiểu slide bìa hoặc slide phân đoạn, outline mở đầu bằng slide bìa và mở mỗi phần chính bằng slide phân đoạn | — | Khi xem deck, khi lập outline |
| FR-144.d | Thẻ của design system trong thư viện hiển thị khung slide trên slide mẫu | — | Khi xem thư viện |

- [x] **Step 2: Measure the baseline**

Run each command and write its fail count in the table `Baseline` of the report, with the columns `Command | Exit code | Fail count`:

`corepack pnpm@11.28.5 build`, `corepack pnpm@11.28.5 lint`, `corepack pnpm@11.28.5 test:design-systems`, `corepack pnpm@11.28.5 test:layouts`, `corepack pnpm@11.28.5 test:direct-edit`, `corepack pnpm@11.28.5 test:generation-publication`, `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000`, `corepack pnpm@11.28.5 check:docs`.

Expected: each command runs to the end. A fail count that is not 0 is not a STOP in this step.

- [x] **Step 3: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
