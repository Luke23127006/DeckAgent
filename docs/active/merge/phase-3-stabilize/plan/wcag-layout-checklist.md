# Phase 3 Checklist: Layout Resilience and WCAG 2.2 AA

Đọc file này để biết pass UI và pass accessibility của Phase 3 kiểm tra những điều kiện layout và tiêu chí WCAG 2.2 AA nào trong DeckAgent.

File này là đề xuất chờ owner review. File chưa thay đổi các aspect của plan Phase 3 [[1]](#ref-1).
Số hiệu và mức của các success criterion được viết theo trí nhớ về WCAG 2.2. Đối chiếu từng số hiệu và mức với bản gốc của W3C trước khi một finding dùng nó [[2]](#ref-2) [[3]](#ref-3).

## Layout resilience

Layout resilience là khả năng UI giữ được bố cục và vẫn dùng được khi điều kiện hiển thị thay đổi.
Zoom của browser là một trong các điều kiện đó. Hiện plan chưa có aspect nào cho nó.
UI và UX (1) xét pattern tương tác. Accessibility (8) xét contrast và cách dùng bằng bàn phím.
**Proposed:** thêm layout resilience thành aspect 10, chạy ngay sau pass UI của mỗi area.

### Zoom thực chất làm gì

Zoom của browser giảm số CSS pixel mà layout nhận được. Vì vậy zoom gần tương đương với viewport nhỏ đi theo cả hai chiều.

| Màn hình thật | Zoom | Kích thước layout (CSS px, xấp xỉ) |
| --- | --- | --- |
| Laptop 1366 × 768 | 100% | 1366 × 650 |
| Laptop 1366 × 768 | 200% | 683 × 325 |
| 1920 × 1080, Windows display scale 150% | 100% | 1280 × 650 |

Lần kiểm tra ở Phase 2 phủ các bề rộng 1440, 1280, 900 và 390px [[4]](#ref-4). Lần đó không phủ viewport thấp.
**Inferred:** ở zoom 200% trên laptop, header, filmstrip, composer và format bar có thể chiếm hết chiều cao.
Khi đó không còn chỗ cho chat hay slide. Bề rộng 390px của mobile không bắt được defect này, vì test mobile vẫn giữ viewport cao.

### Các biến cần test

| Nhóm biến | Defect điển hình | Đã phủ chưa |
| --- | --- | --- |
| Kích thước viewport: rộng, **thấp**, zoom, Windows display scale | Các thanh đè nhau, nút bị đẩy ra ngoài màn hình, phải cuộn cả hai chiều | Chiều rộng: một phần. Chiều cao và zoom: chưa |
| Độ dài nội dung: tên chat hoặc workspace rất dài, URL hoặc từ dài không ngắt, chuỗi rỗng, nhiều slide | Chữ tràn, menu vỡ, filmstrip không cuộn được | Chưa |
| Văn bản: dấu chồng của tiếng Việt, font fallback, người dùng tăng cỡ chữ hoặc khoảng cách chữ | Dấu bị cắt do `line-height`, chữ tràn vì chiều cao cố định bằng pixel | Chưa |
| Chế độ hiển thị: sáng và tối, reduced motion, reduced transparency, **Windows High Contrast (`forced-colors`)** | Icon hoặc viền biến mất, không thấy focus | Bốn chế độ đầu: rồi. `forced-colors`: chưa |
| Lớp chồng: dialog, menu, tooltip, sticky header, toast | Popup bị cắt ở mép màn hình, header che phần tử đang focus | Chưa |
| Riêng DeckAgent: slide 16:9 scale trong frame, overlay của Direct Editing | Overlay lệch khỏi chữ sau khi zoom hoặc resize, vùng được chọn bị sai | Chưa |

Dòng cuối có rủi ro cao nhất, vì nó làm hỏng chức năng chứ không chỉ hình thức.
**Inferred:** overlay đặt các vùng sửa được (`EditableRegion`) trên slide đã scale. Nếu zoom hoặc resize không tính lại vị trí, người dùng click vào chữ A nhưng lại sửa chữ B. Đây là rủi ro Track A có thể sửa sai dữ liệu. Chạy test trước khi ghi nó thành defect.

### Ma trận test

Không test mọi tổ hợp. Chia mỗi biến thành equivalence class, rồi ghép từng cặp (skill `test-design`, `references/equivalence-partitioning-bva.md`).
**Proposed** ma trận tối thiểu:

- Viewport: 1366 × 650, 683 × 325 (laptop ở zoom 200%), và rộng 320.
- Nội dung: bình thường và rất dài.
- Chế độ: sáng, tối và `forced-colors`.
- Màn hình: chat, deck view, và deck edit có overlay.

Thêm các viewport thấp vào `test:ui-visual` để bắt regression về sau.

## Tiêu chí WCAG 2.2 AA cho DeckAgent

### Tiêu chí về layout

| Tiêu chí | Yêu cầu | Kiểm tra trong DeckAgent |
| --- | --- | --- |
| 1.4.10 Reflow (AA) | Nội dung dùng được ở bề rộng 320 CSS px mà không phải cuộn ngang. Bề rộng này bằng zoom 400% trên màn hình 1280px | Mỗi màn hình ở bề rộng 320 |
| 1.4.4 Resize Text (AA) | Chữ ở 200% không làm mất nội dung hay chức năng | Mỗi màn hình với cỡ chữ lớn hơn |
| 1.4.12 Text Spacing (AA) | Tăng line height và khoảng cách chữ không làm vỡ layout | Tin nhắn chat, menu, format bar |
| 2.4.11 Focus Not Obscured (Minimum) (AA, mới trong 2.2) | Sticky header hoặc toast không che phần tử đang focus | Composer cố định, format bar nổi |

### Ưu tiên cao: feature đặc thù của DeckAgent

| Tiêu chí | Yêu cầu | Kiểm tra trong DeckAgent |
| --- | --- | --- |
| 2.5.7 Dragging Movements (AA, mới trong 2.2) | Thao tác kéo có cách làm khác chỉ cần một lần bấm | Sắp xếp slide trong filmstrip. Nếu chỉ kéo được thì fail. Thêm nút lên và xuống, hoặc menu "Move to" |
| 2.1.2 No Keyboard Trap (A) | Khi focus vào được một component, bàn phím đưa focus ra được | Vùng sửa chữ của Direct Editing (`contenteditable`) và iframe của slide. Kiểm tra Tab hoặc Escape đưa focus ra ngoài |
| 2.1.4 Character Key Shortcuts (A) | Phím tắt một ký tự tắt được hoặc đổi được, hoặc chỉ chạy khi component của nó đang focus | Phím tắt của app. Phím tắt một chữ cái có thể chạy khi người dùng đang gõ |
| 4.1.3 Status Messages (AA) | Screen reader đọc status message mà không cần chuyển focus | "Đang tạo slide", "Đã lưu", "Lưu thất bại", "Đã dừng request", và output đang stream |
| 3.3.4 Error Prevention (Legal, Financial, Data) (AA) | Người dùng đảo ngược được thao tác xóa hoặc sửa dữ liệu của mình. Cách khác: app kiểm tra input, hoặc người dùng chấp nhận thao tác ở bước thứ hai | Xóa workspace hoặc chat, ghi đè slide. Nối finding với aspect 5 (toàn vẹn dữ liệu) |
| 3.3.8 Accessible Authentication (Minimum) (AA, mới trong 2.2) | Người dùng không phải nhớ hay gõ lại thông tin bí mật. Ô nhập cho phép paste | Ô nhập API key. Không chặn paste. Cho password manager điền |

### Ưu tiên trung bình: kiểm tra trên mỗi màn hình

| Tiêu chí | Yêu cầu | Kiểm tra trong DeckAgent |
| --- | --- | --- |
| 2.5.8 Target Size (Minimum) (AA, mới trong 2.2) | Vùng bấm tối thiểu 24 × 24 CSS px, hoặc có đủ khoảng trống xung quanh | Icon button trong format bar, filmstrip và workspace actions menu |
| 1.4.11 Non-text Contrast (AA) | Viền control, icon và focus indicator có contrast tối thiểu 3:1 | Button ghost và outline trên nền V3 |
| 2.4.7 Focus Visible (AA) | Thấy được focus indicator | Mọi control ở theme sáng và tối |
| 1.4.13 Content on Hover or Focus (AA) | Tooltip hoặc popover đóng được bằng Escape, rê chuột vào được, và ở lại tới khi người dùng đóng | Tooltip của icon button, preview attachment |
| 1.4.1 Use of Color (A) | Màu không phải cách duy nhất để hiển thị thông tin | Slide đang chọn, trạng thái lỗi, chip đã chọn trong interview |
| 4.1.2 Name, Role, Value (A) và 2.5.3 Label in Name (A) | Component tự dựng có name, role và state đúng. Accessible name chứa chữ hiển thị | Button chỉ có icon `lucide`, model picker, chip |
| 3.3.1 Error Identification (A) và 3.3.3 Error Suggestion (AA) | Chữ nêu rõ lỗi. Khi app biết cách sửa, chữ gợi ý cách đó | Key sai, base URL sai, file bị từ chối. Nối finding với aspect 4 (lỗi) |
| 3.2.2 On Input (A) | Đổi giá trị của control không gây chuyển ngữ cảnh bất ngờ | Select model, select workspace |
| 3.1.1 Language of Page (A) | Trang khai báo ngôn ngữ | Thuộc tính `lang` khớp với UI tiếng Việt |

## Hành vi bàn phím của component

WCAG yêu cầu dùng được bằng bàn phím, nhưng không nói phím nào làm gì.
WAI-ARIA Authoring Practices Guide (APG) quy định hành vi bàn phím mong đợi của menu, dialog, listbox, tabs và combobox [[5]](#ref-5).
Ví dụ, phím mũi tên di chuyển trong menu. Escape đóng dialog và trả focus về control đã mở nó.
Dùng APG làm oracle cho charter về Escape, Enter và focus trong pass UI.
**Inferred:** Radix, nền của shadcn/ui, theo APG. Vì vậy component tự dựng không dùng Radix có rủi ro cao hơn.

## Giới hạn

- Tool tự động như axe hay Lighthouse chỉ tìm được một phần defect, ví dụ contrast, thiếu label và sai role. Bẫy bàn phím, thứ tự focus, status message và cách thay cho kéo thả cần test thủ công: chỉ dùng bàn phím, và dùng NVDA trên Windows cho các flow chính.
- WCAG áp cho UI của app. WCAG không áp cho nội dung slide mà model tạo ra. Accessibility của deck xuất ra (alt text của ảnh, contrast của theme, thứ tự đọc) là câu hỏi sản phẩm. Ghi nó thành finding Track B cho owner.

## References

1. <a id="ref-1"></a>[Phase 3 Plan: Stabilize Product Behavior](README.md)
2. <a id="ref-2"></a>W3C, *Web Content Accessibility Guidelines (WCAG) 2.2*. <https://www.w3.org/TR/WCAG22/>
3. <a id="ref-3"></a>[Lessons Learned](../../../../../LESSONS.md)
4. <a id="ref-4"></a>[Merge Workstream](../../README.md)
5. <a id="ref-5"></a>W3C, *ARIA Authoring Practices Guide*. <https://www.w3.org/WAI/ARIA/apg/>
