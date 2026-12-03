# Design

Đọc file này để biết thiết kế giao diện và prototype của DeckAgent nằm ở đâu và dùng thế nào.

## Prototype

| Folder | Nội dung | Dùng thế nào |
| --- | --- | --- |
| [prototypes/design-systems/](prototypes/design-systems/src/build.mjs) | Mockup HTML tĩnh của 11 màn thiết lập và dùng design system cho deck, theo [Design Systems](../UCs/design-systems.md). Mỗi màn ứng với một nút A–K của sơ đồ trên trang System Design: A mở màn Design System, B thư viện, C chọn điểm bắt đầu, D quy tắc thương hiệu, E model đang đọc, F xem đề xuất, G đặt tên và lưu, H phỏng vấn của deck mới, I chọn design system, J outline, brief và slide, K request tiếp theo. Dữ liệu trong mockup là dữ liệu mẫu | Chạy `node docs/design/prototypes/design-systems/src/build.mjs` để dựng `html/<nút>-<màn>.html`, rồi mở file HTML trong trình duyệt ở 1440×900. `png/` là ảnh đã chụp ở 1440×900, tỉ lệ 2x |

Code của prototype chia theo module, để kiểm từng màn mà không phải đọc cả luồng:

| Module trong `src/` | Nội dung |
| --- | --- |
| `screens/a-open-design-systems.mjs` … `screens/k-next-request.mjs` | Một màn A–K mỗi file, kèm helper chỉ màn đó dùng |
| `parts/review.mjs` | Đề xuất design system (giá trị theme, quy tắc, file thương hiệu, slide mẫu), dùng cho màn E, F và G |
| `parts/interview.mjs` | Thẻ phỏng vấn của deck mới, dùng cho màn H và I |
| `shell.mjs`, `shell.css` | Phần mọi màn dùng chung: trang, sidebar, các bước thiết lập, composer, deck panel |
| `data.mjs` | Dữ liệu mẫu: năm design system, swatch, logo Acme, slide mẫu |
| `icons.mjs` | Icon theo hình học của lucide, nét 1.75 |
| `build.mjs` | Ghép 11 màn và ghi `html/` |

Prototype không phải code production: Browser không import nó, và giá trị trong prototype chưa phải giá trị đã chốt. Khi làm màn thật, lấy hành vi từ use case và style từ `apps/web/DESIGN.md`.
