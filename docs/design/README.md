# Design

Đọc file này để biết thiết kế giao diện và prototype của DeckAgent nằm ở đâu và dùng thế nào.

Thiết kế giao diện của Browser (`apps/web/`) có một nơi sở hữu duy nhất là hai file trong `apps/web/`. Hai file nằm cạnh code vì skill `impeccable` đọc chúng ở thư mục gốc của app. Folder này chỉ trỏ tới chúng, không chép nội dung.

| File | Nội dung | Dùng khi |
| --- | --- | --- |
| [apps/web/DESIGN.md](../../apps/web/DESIGN.md) | Design system: token màu, typography, bán kính, layout, motion, component, Named Rules (One Blur Rule, Mark Beside Color Rule, One Waiting Block Rule), Do's and Don'ts | Làm hoặc sửa giao diện; review một thay đổi giao diện |
| [apps/web/PRODUCT.md](../../apps/web/PRODUCT.md) | Người dùng, mục đích sản phẩm, bối cảnh sử dụng, khả năng và ràng buộc, nguyên tắc sản phẩm, accessibility | Quyết định một màn hình mới cần gì và nói gì |

Khi giao diện đổi, cập nhật `apps/web/DESIGN.md` trong cùng thay đổi. Quy tắc viết code giao diện (Tailwind, theme variable, primitive) nằm trong [Code](../conventions/code.md). Giao diện được so với screenshot đã duyệt theo [Testware](../conventions/testware.md).
