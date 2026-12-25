# Task 133: Record the generation decisions

Read this file to record the generation decisions of the owner in UC-010.

**Type:** Diagnosis

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (the paragraph after the state diagram, the rows `UC-010.A7`, `UC-010.A12`, `BR-017`, `BR-017.V13`, `FR-096.c`, `FR-096.e`, `FR-097`, `FR-099.e`, `FR-160`)
- `docs/conventions/use-cases.md` (rule table)
- `docs/conventions/docs.md`
- `.agents/skills/ste-vi/SKILL.md`

**Files:**
- Change: `docs/UCs/design-systems.md`

**Interfaces:**
- Uses: none.
- Produces: `FR-161` to `FR-171`, `BR-017.V14` and `BR-017.V15` in `docs/UCs/design-systems.md`. Later tasks cite these IDs.

**STOP when:** Step 1 finds a line. A text to replace in Step 3 does not occur exactly one time.

**Forbidden:** Change a rule ID. Change a row other than the rows that Step 3 names.

- [x] **Step 1: Check the new IDs**

Run: `git grep -nE '(FR-16[1-9]|FR-17[01]|BR-017\.V1[45])([^0-9]|$)' -- docs/UCs`

Expected: exit code 1 and no line.

- [x] **Step 2: Add the rows**

Add these rows directly after the row that starts with `| BR-017.V13 |`. Copy the text exactly.

```markdown
| BR-017.V14 | Design system có thể có hồ sơ đặc trưng gồm các nhóm: chữ (cỡ theo cấp, độ đậm, chữ nghiêng, khoảng cách chữ, kiểu chữ hoa, chiều cao dòng, khoảng cách đoạn, bullet, thụt lề), màu (bảng màu đầy đủ, biến thể sáng và tối, gradient, độ trong), hình học (tỷ lệ khung, lề, lưới, khoảng cách, bo góc, viền, bóng), danh mục bố cục của file mẫu, thành phần (bảng, biểu đồ, card, callout), ảnh và icon, logo (biến thể, vùng trống, cỡ nhỏ nhất), chân trang, số trang, ngày và giọng văn. Mỗi giá trị có thể là chưa biết, không hỗ trợ hoặc không ánh xạ được | 13 nhóm | Khi lưu | Product owner (18/12/2026) | Confirmed |
| BR-017.V15 | Ảnh mà người dùng dùng làm tham khảo có kích thước tối đa theo BR-017.V5. Giới hạn 256 KiB của BR-017.V6 chỉ áp dụng cho ảnh dùng làm logo | 20 MiB | Khi thêm file | Product owner (18/12/2026) | Confirmed |
```

Add these rows directly after the row that starts with `| FR-160 |`. Copy the text exactly.

```markdown
| FR-161 | Khi lời người dùng ở một lượt sau nói về cùng vai trò và cùng phạm vi với lời ở một lượt trước, hệ thống dùng lời ở lượt sau và nêu lời bị thay. Lời về chủ đề khác không xóa câu hỏi đang mở | — | Khi xem đề xuất | Product owner (18/12/2026) | Confirmed |
| FR-162 | Khi người dùng cho phép xem hình, hệ thống gửi cho model ảnh của slide mẫu kèm chữ thật trên slide | — | Khi đọc file thương hiệu | Product owner (18/12/2026) | Confirmed |
| FR-163 | Khi các nguồn cho một giá trị khác nhau, hệ thống dùng nguồn theo thứ tự: lời người dùng; giá trị ghi rõ trong brand guideline và giá trị khai báo trong file mẫu, hai nguồn này ngang hàng; cách dùng trên slide; ảnh chụp màn hình, chỉ cho màu; file logo, chỉ cho logo; design system bắt đầu. Giá trị theme trùng giá trị mặc định của Office và nằm trong bảng màu hoặc bộ font có tên mặc định của Office là giá trị không khai báo. Model không là nguồn tường minh của giá trị nào. Khi lời người dùng yêu cầu thay đổi mà không nêu giá trị, hệ thống dùng giá trị mà model suy ra thay giá trị của design system bắt đầu, và ghi giá trị đó là suy luận | — | Khi đọc file thương hiệu | Product owner (18/12/2026) | Confirmed |
| FR-164 | Hai giá trị tường minh từ hai file cho cùng vai trò và cùng phạm vi, khác nhau vượt ngưỡng sai khác và chưa được người dùng chọn, là xung đột theo UC-010.A7. Màu dùng riêng cho biểu đồ không cùng vai trò với màu chính | — | Khi xem đề xuất | Product owner (18/12/2026) | Confirmed |
| FR-165 | Khi bằng chứng cho một vai trò yếu hoặc không có, hệ thống giữ giá trị của design system bắt đầu. Deck mẫu không có theme riêng và ảnh chụp màn hình vẫn cho giá trị đề xuất. Khi hai ứng viên từ cách dùng trên slide gần ngang nhau, đề xuất nêu cả hai như một lựa chọn không chặn việc lưu | Ứng viên thứ hai có từ 2/3 trọng số của ứng viên thứ nhất | Khi xem đề xuất | Product owner (18/12/2026) | Confirmed |
| FR-166 | Hệ thống đánh giá cách dùng trên slide theo vai trò: nền, bề mặt, màu nhấn, chữ tiêu đề, chữ nội dung. Nền lớn và đoạn chữ dài không quyết định màu nhấn hay font tiêu đề. Màu của biểu đồ và của tiêu đề bảng là vai trò riêng. Bố cục chỉ có trên một slide vẫn được tính | — | Khi đọc file thương hiệu | Product owner (18/12/2026) | Confirmed |
| FR-167 | Mỗi quy tắc bằng lời có một loại: bắt buộc, nên dùng hoặc cấm. Chỉ lời người dùng và câu quy định trong file có vai trò brand guideline cho loại bắt buộc hoặc cấm. Nội dung slide mẫu, ghi chú và ví dụ chỉ cho loại nên dùng | — | Khi xem đề xuất | Product owner (18/12/2026) | Confirmed |
| FR-168 | Hệ thống ghi nguồn, vị trí và cách đọc của mỗi giá trị, và kiểm tra rằng giá trị có ở vị trí được nêu. Nguồn của một giá trị không đổi được giữ qua các phiên bản sau. Hệ thống không dùng nhãn nguồn do model đưa ra | — | Khi xem đề xuất, khi lưu | Product owner (18/12/2026) | Confirmed |
| FR-169 | Đề xuất nêu mỗi bố cục của file mẫu là đã ánh xạ, ánh xạ gần đúng hoặc không ánh xạ được, và nêu các slide và trang mà hệ thống đã đọc | — | Khi xem đề xuất | Product owner (18/12/2026) | Confirmed |
| FR-170 | Cách dùng mà người dùng chọn cho một file là lời người dùng. Cách dùng mà hệ thống tự gán là nguồn từ file, và người dùng có thể đổi | — | Khi thêm file | Product owner (18/12/2026) | Confirmed |
| FR-171 | Hệ thống không lưu khi còn câu hỏi chưa trả lời. Hệ thống kiểm tra lại toàn bộ design system sau mỗi lần sửa, trước khi lưu | — | Khi lưu | Product owner (18/12/2026) | Confirmed |
```

- [x] **Step 3: Change the existing rows**

Make each replacement. Each text to replace occurs one time.

| Row | Replace | With |
| --- | --- | --- |
| Paragraph after the state diagram | `Design system không có Required Rule hay Preferred Rule; quy tắc bằng lời` | `Mỗi quy tắc bằng lời có một loại: bắt buộc, nên dùng hoặc cấm (FR-167); quy tắc bằng lời` |
| `UC-010.A7` | `Hai quy tắc từ hai file thương hiệu không thống nhất` | `Hai giá trị hoặc quy tắc tường minh từ hai file thương hiệu cho cùng vai trò và cùng phạm vi không thống nhất theo FR-164 (vượt ngưỡng sai khác, người dùng chưa chọn), kể cả giá trị theme khai báo trong file .pptx` |
| `UC-010.A12` | `Hệ thống dùng quy tắc trong lời người dùng. Design system đề xuất` | `Hệ thống dùng quy tắc trong lời người dùng, và lời ở lượt sau thay lời ở lượt trước (FR-161). Design system đề xuất` |
| `BR-017` | `(BR-017.V9) và một bố cục slide (BR-017.V10)` | `(BR-017.V9), một bố cục slide (BR-017.V10) và một hồ sơ đặc trưng (BR-017.V14)` |
| `FR-096.c` | `Hệ thống nêu mỗi cặp quy tắc không thống nhất đến từ hai file thương hiệu` | `Hệ thống nêu mỗi cặp giá trị hoặc quy tắc không thống nhất theo FR-164 (cùng vai trò và cùng phạm vi, vượt ngưỡng sai khác, người dùng chưa chọn) đến từ hai file thương hiệu` |
| `FR-096.e` | `và nêu quy tắc của file bị thay kèm file mà quy tắc đó đến từ đó` | `và nêu quy tắc của file bị thay kèm file mà quy tắc đó đến từ đó. Cách dùng mà người dùng chọn cho một file cũng là lời người dùng (FR-170)` |
| `FR-097` | `Hệ thống giữ mỗi giá trị theme mà người dùng không thay đổi (BR-017)` | `Hệ thống giữ mỗi giá trị theme mà người dùng không thay đổi, cùng nguồn của giá trị đó (BR-017, FR-168)` |
| `FR-099.e` (1) | `logo cho file ảnh` | `logo hoặc ảnh tham khảo cho file ảnh (BR-017.V15)` |
| `FR-099.e` (2) | `Hệ thống đọc chữ trong file` | `Hệ thống đọc chữ và hình trong file. File .pptx hoặc .pdf chỉ có hình vẫn được dùng. Hệ thống đọc chữ trong file` |

Run: `git grep -c 'Required Rule hay Preferred Rule' -- docs/UCs/design-systems.md`

Expected: exit code 1 and no line.

- [x] **Step 4: Check the rows**

Run: `git grep -cE '^\| (FR-16[1-9]|FR-17[01]|BR-017\.V1[45]) \|' -- docs/UCs/design-systems.md`

Expected: `docs/UCs/design-systems.md:13`.

Run: `corepack pnpm@11.28.5 check:docs`

Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
