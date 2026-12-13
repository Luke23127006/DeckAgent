# Design system

Đọc file này để biết người dùng thiết lập design system cho các deck như thế nào.

## Tổng quan

Actor duy nhất là người dùng. File này chứa việc thiết lập design system: tạo design system tự tạo từ một design system có sẵn, từ một design system tự tạo hoặc từ theme của một deck; thay đổi và xoá design system tự tạo. Việc chọn design system cho một deck nằm trong phỏng vấn của file deck [[1]](#ref-1). File này không dựng deck nào. ID trong file theo [Tiền tố ID](README.md#tiền-tố-id).

Ngoài phạm vi:

- Chọn design system cho một deck. Việc này nằm trong phỏng vấn [[1]](#ref-1).
- Layout. Layout thuộc template mà người dùng chọn trong phỏng vấn (BR-018) [[1]](#ref-1).
- Luồng import riêng cho gói design system của sản phẩm khác. Gói đó là một file thương hiệu như mọi file thương hiệu khác.

```mermaid
flowchart LR
    user([Người dùng])
    uc010["Thiết lập design system cho các deck (UC-010)"]
    user --- uc010
```

## Thiết lập design system cho các deck (UC-010)

Người dùng làm các deck phải theo cùng một thương hiệu, ví dụ thương hiệu của công ty họ hoặc của một khách hàng, hoặc theo diện mạo họ đã thích ở một deck trước đó. Họ muốn thiết lập màu, font và quy tắc của thương hiệu đó một lần, để chọn nó cho bất kỳ deck nào và không phải mô tả lại trong request.

**Trigger:** Người dùng chọn thiết lập, thay đổi hoặc xoá một design system.

**Precondition:** DeckAgent chạy trên máy của người dùng.

**Kết quả khi thành công:** Design system tự tạo mà người dùng đã lưu nằm trong các design system mà người dùng được phép chọn cho một deck, với đủ mọi giá trị theme (BR-017). Mọi deck giữ nguyên.

**Kết quả khi thất bại:** Không deck nào thay đổi. Mọi design system giữ nguyên, trừ design system tự tạo mà người dùng đã lưu hoặc đã xoá. Draft của chat giữ nguyên.

Luồng chính:

1. Người dùng chọn thiết lập một design system. Hệ thống hiển thị các design system có sẵn, các design system tự tạo, và design system nào là design system mặc định (BR-003) [[1]](#ref-1). Hệ thống giữ draft của chat (FR-038) [[2]](#ref-2).
2. Người dùng chọn một design system để bắt đầu, và đưa quy tắc thương hiệu bằng lời. Hệ thống bắt đầu một design system mới từ design system đã chọn, hoặc từ design system mặc định khi người dùng không chọn design system nào (FR-097). Hệ thống đọc những gì người dùng đưa bằng một model chọn được (FR-135). Hệ thống giữ mỗi giá trị theme mà người dùng không thay đổi. Hệ thống không thay đổi deck nào.
3. Người dùng xem design system đề xuất. Hệ thống hiển thị mỗi giá trị theme, mỗi quy tắc bằng lời và mỗi file thương hiệu của design system đề xuất, cùng một slide mẫu làm bằng design system đó (FR-096). Hệ thống nêu mỗi quy tắc mà hệ thống không dùng được, kèm lý do. Hệ thống không thay đổi deck nào.
4. Người dùng đặt tên và lưu design system. Hệ thống lưu nó làm một design system tự tạo mà người dùng được phép chọn cho một deck (FR-097.b). Mọi design system khác và mọi deck giữ nguyên. Hệ thống giữ draft của chat.

```mermaid
sequenceDiagram
    participant U as Người dùng
    participant S as DeckAgent
    U->>S: Chọn thiết lập một design system
    S-->>U: Hiển thị design system có sẵn, tự tạo và mặc định (BR-003)
    U->>S: Chọn design system để bắt đầu, đưa quy tắc thương hiệu bằng lời
    S-->>U: Bắt đầu design system mới, đọc bằng model chọn được (FR-097, FR-135)
    U->>S: Xem design system đề xuất
    S-->>U: Hiển thị giá trị theme, quy tắc, file thương hiệu và slide mẫu (FR-096)
    U->>S: Đặt tên và lưu
    S-->>U: Lưu làm design system tự tạo, không đổi deck nào (FR-097.b)
```

Vòng đời của một design system tự tạo:

```mermaid
stateDiagram-v2
    [*] --> DeXuat: Bắt đầu từ một design system hoặc theme của deck (FR-097)
    DeXuat --> DaLuu: Người dùng lưu với tên chưa có (FR-097.b)
    DeXuat --> [*]: Người dùng rời đi trước khi lưu (UC-010.A5)
    DaLuu --> DeXuat: Người dùng thay đổi design system tự tạo (UC-010.A2)
    DaLuu --> [*]: Người dùng xoá (FR-098)
    DeXuat: Đề xuất
    DaLuu: Đã lưu
```

Mỗi design system có sẵn và mỗi design system tự tạo có một giá trị cho mỗi vai trò có tên (BR-017.V1). Mỗi giá trị theme có một vai trò; một màu hoặc font mà người dùng đặt vào theme của một deck thay cho một giá trị có vai trò. Một bài thuyết trình tham khảo là một file thương hiệu, và design system không lấy nội dung nào của bài thuyết trình đó. Design system không có Required Rule hay Preferred Rule; quy tắc bằng lời của design system bao gồm quy tắc về mật độ nội dung, tiêu đề, thứ bậc, biểu đồ và ảnh. Một design system mới luôn bắt đầu từ một design system đầy đủ, nên mọi design system có đủ mọi giá trị theme. Diện mạo của một deck trước đó là design system mà deck đó đã dùng: người dùng chọn lại design system đó cho deck mới, hoặc tạo design system mới từ theme của deck đó (UC-010.A11). Người dùng chọn model đọc quy tắc thương hiệu trong phần thiết lập (FR-135.c).

| ID | Điều kiện | Phản hồi người dùng thấy | Nguồn | Trạng thái |
| --- | --- | --- | --- | --- |
| UC-010.A2 | Tại bước 1. Người dùng chọn thay đổi một design system tự tạo và đưa quy tắc thương hiệu mới. Tiếp tục tại bước 3 | Hệ thống đọc quy tắc mới bằng một model chọn được, như ở bước 2. Hệ thống đề xuất design system đã thay đổi với tên cũ của nó. Mỗi deck dùng design system đó giữ theme của deck | Product owner | Confirmed |
| UC-010.A3 | Tại bước 1. Người dùng xoá một design system tự tạo. Quay lại bước 1 | Hệ thống bỏ design system đó khỏi các design system mà người dùng được phép chọn. Mỗi deck đã dùng nó giữ theme của deck và vẫn thay đổi được | Product owner | Confirmed |
| UC-010.A4 | Tại bước 2. Người dùng đưa file thương hiệu, ví dụ brand guide, bài thuyết trình, logo, file font hoặc gói design system của sản phẩm khác. Tiếp tục tại bước 3 | Hệ thống lấy các giá trị theme, quy tắc bằng lời và file thương hiệu mà hệ thống tìm thấy (BR-017). Hệ thống nêu file mà mỗi thứ đến từ đó, và mỗi file hoặc phần mà hệ thống không dùng được, kèm lý do. Hệ thống không bao giờ nói rằng đã tìm thấy mọi quy tắc | Product owner | Confirmed |
| UC-010.A5 | Tại bước 2, 3 hoặc 4. Người dùng rời việc thiết lập trước khi lưu. Kết thúc | Hệ thống không lưu design system nào và không thay đổi design system nào, theo [rule rời phần thiết lập (FR-044)](providers.md). Hệ thống hiển thị draft của chat không đổi (FR-038) [[2]](#ref-2) | Product owner | Confirmed |
| UC-010.A7 | Tại bước 3. Hai quy tắc từ hai file thương hiệu không thống nhất, hoặc hai quy tắc trong lời người dùng không thống nhất, ví dụ hai màu chính khác nhau. Quay lại bước 2 | Hệ thống nêu cả hai quy tắc và nơi mỗi quy tắc đến từ đó. Hệ thống không chọn quy tắc nào. Hệ thống không lưu gì. Hệ thống giữ những gì người dùng đã đưa | Product owner | Confirmed |
| UC-010.A8 | Tại bước 1. Người dùng yêu cầu thay đổi hoặc xoá một design system có sẵn. Ở lại bước đó | Hệ thống không thay đổi và không xoá gì. Với yêu cầu thay đổi: hệ thống đề nghị bắt đầu một design system mới từ design system đó. Với yêu cầu xoá: hệ thống báo rằng design system có sẵn không bao giờ bị xoá | Product owner | Confirmed |
| UC-010.A9 | Tại bước 2. Không có model chọn được nào (BR-005) [[3]](#ref-3), hoặc model không trả lời. Ở lại bước đó | Hệ thống không đề xuất gì và không lưu gì. Hệ thống giữ những gì người dùng đã đưa. Hệ thống báo lý do | Product owner | Confirmed |
| UC-010.A10 | Tại bước 4. Tên người dùng đưa là tên của một design system khác. Ở lại bước đó | Hệ thống không lưu gì. Hệ thống báo design system nào có tên đó. Hệ thống giữ design system đề xuất | Product owner | Confirmed |
| UC-010.A11 | Tại bước 2. Người dùng chọn một deck để bắt đầu, thay vì một design system. Tiếp tục tại bước 3 | Hệ thống bắt đầu một design system mới từ các giá trị theme hiện tại của deck, gồm mỗi màu và font mà người dùng đã đặt vào theme của deck (BR-017). Hệ thống không lấy văn bản, hình hay slide nào của deck. Hệ thống không thay đổi deck nào | Product owner | Confirmed |
| UC-010.A12 | Tại bước 2. Một quy tắc trong lời người dùng không thống nhất với một quy tắc trong file thương hiệu. Tiếp tục tại bước 3 | Hệ thống dùng quy tắc trong lời người dùng. Design system đề xuất nêu mỗi quy tắc của file bị thay, kèm file mà quy tắc đó đến từ đó | Product owner | Confirmed |

| ID | Rule | Giá trị | Đo tại | Nguồn | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| BR-017 | Mỗi design system có các giá trị theme của rule này, chỉ chứa các loại file thương hiệu của rule này, và có thể có một khung slide (BR-017.V9) và một bố cục slide (BR-017.V10) | — | — | Product owner | Confirmed |
| BR-017.V1 | Giá trị theme là danh sách đóng các vai trò có tên. Màu: `color.background`, `color.surface`, `color.text`, `color.muted`, `color.accent`, `color.accent2`, `color.accent3`, `color.onAccent`, `color.border`. Họ font: `font.heading`, `font.body`. Cỡ chữ: `type.display`, `type.heading`, `type.body`, `type.caption`. Đơn vị khoảng cách: `space.unit`. Chiều cao dòng: `type.lineHeight`. Một theme không có `color.accent2` hoặc `color.accent3` dùng giá trị của `color.accent` cho vai trò đó | — | — | Product owner | Confirmed |
| BR-017.V2 | Loại file thương hiệu mà design system chứa là danh sách đóng: logo, file font | — | — | Product owner | Confirmed |
| BR-017.V3 | File thương hiệu mà người dùng đưa vào lúc thiết lập có loại thuộc danh sách đóng: `.txt`, `.md`, `.pdf`, `.docx`, `.pptx`, `.zip`, `.png`, `.jpg`, `.jpeg`, `.svg`, `.ttf`, `.otf`, `.woff2` | 13 loại | Khi thêm file | Người dùng (chọn cho OQ-032 khi duyệt plan Revision 5) | Confirmed |
| BR-017.V4 | Một lần thiết lập nhận tối đa 10 file thương hiệu. File bị từ chối vẫn được tính cho đến khi người dùng bỏ nó | 10 file | Khi thêm file | Người dùng (chọn cho OQ-032 khi duyệt plan Revision 5) | Confirmed |
| BR-017.V5 | Mỗi file thương hiệu có kích thước tối đa 20 MiB (20 × 1.048.576 byte), bằng giới hạn của file đính kèm trong request (BR-001.V3) | 20 MiB | Khi thêm file | Người dùng (chọn cho OQ-032 khi duyệt plan Revision 5) | Confirmed |
| BR-017.V6 | Mỗi file logo mà design system lưu có kích thước tối đa 256 KiB (262.144 byte). Mỗi file font có kích thước tối đa 2 MiB (2 × 1.048.576 byte). File lớn hơn bị từ chối | 256 KiB, 2 MiB | Khi thêm file | Người dùng (chọn khi duyệt plan Revision 6 và Revision 7) | Confirmed |
| BR-017.V7 | Một design system có tối đa một logo, một font cho tiêu đề và một font cho nội dung | 3 file | Khi lưu | Người dùng (chọn khi duyệt plan Revision 6) | Confirmed |
| BR-017.V8 | Logo của design system có một vị trí trên slide: một trong bốn góc (trên trái, trên phải, dưới trái, dưới phải) và một trong ba cỡ (nhỏ 24 px, vừa 32 px, lớn 40 px chiều cao). Logo nằm trong lề của slide, nên không che nội dung và không đẩy nội dung | 4 góc, 3 cỡ | Khi lưu | Người dùng (chọn khi duyệt plan Revision 7) | Confirmed |
| BR-017.V9 | Khung slide của design system là danh sách từ 1 đến 12 hình. Mỗi hình là hình chữ nhật, hình chữ nhật bo góc hoặc hình elip, với một vị trí, một kích thước, một màu nền hoặc không có màu nền, có thể có độ đục từ 5% đến 100% và có thể có một đường viền dày 1 đến 8 px. Hình không có màu nền thì phải có đường viền. Khung nằm phía sau nội dung của mỗi slide, nên khung không che nội dung và không đẩy nội dung. Khung không có chữ | 1 đến 12 hình | Khi lưu | Người dùng (chọn khi duyệt plan Revision 9) | Confirmed |
| BR-017.V10 | Bố cục slide của design system có thể có: lề trái và phải của slide, cách căn tiêu đề, kiểu của slide bìa, kiểu của slide phân đoạn, và góc của số trang, tên deck và tên phần. Kiểu của slide bìa hoặc slide phân đoạn có màu nền, màu chữ, cách căn tiêu đề, và không có khung, có khung của design system hoặc có khung riêng. Kiểu đó có thể có nền chuyển màu sang một màu thứ hai. Kiểu của slide phân đoạn có thể đánh số phần. Chữ của kiểu đọc được trên cả hai màu nền. Slide kết thúc dùng kiểu của slide bìa. Bố cục slide không có chữ của deck mẫu | Lề 24 đến 96 px, tối đa 3 mục ở góc | Khi lưu | Người dùng (chọn khi duyệt plan Revision 10) | Confirmed |
| BR-017.V11 | Hệ thống có 11 design system có sẵn: DeckAgent Neutral, rồi Pitch Minimal, Pitch Bold Dark, Pitch Playful (pitching), Lecture Calm, Lecture Kids (bài giảng), Student Report, Student Creative, Heritage (học tập), Business Corporate, Business Green (doanh nghiệp). Mỗi design system có sẵn trừ DeckAgent Neutral thuộc một loại deck | 11 design system, 4 loại deck | Khi xem thư viện, khi chọn design system | Người dùng (duyệt bản xem trước của Revision 11) | Dropped (người dùng bỏ các design system có sẵn theo loại deck ngày 2026-12-13) |
| BR-017.V12 | Design system có thể có một loại deck và một danh sách layout ưu tiên. Layout ưu tiên là các layout của template HTML Basic phiên bản 4, không lặp lại | 1 đến 14 layout | Khi lưu | Người dùng (duyệt bản xem trước của Revision 11) | Dropped (người dùng bỏ loại deck và layout ưu tiên ngày 2026-12-13) |
| BR-017.V13 | Hệ thống có một design system có sẵn: DeckAgent Neutral | 1 design system | Khi xem thư viện, khi chọn design system | Người dùng (chọn hướng mới của design system ngày 2026-12-13) | Confirmed |
| FR-096 | Trước khi một design system được lưu, hệ thống hiển thị mỗi giá trị theme, mỗi quy tắc bằng lời và mỗi file thương hiệu của design system đề xuất (BR-017), cùng một slide mẫu làm bằng design system đó | — | — | Product owner | Confirmed |
| FR-096.b | Hệ thống nêu mỗi quy tắc mà hệ thống không dùng được, kèm lý do | — | — | Product owner | Confirmed |
| FR-096.c | Hệ thống nêu mỗi cặp quy tắc không thống nhất đến từ hai file thương hiệu, hoặc từ lời người dùng, kèm nơi mỗi quy tắc đến từ đó, và không chọn quy tắc nào trong hai quy tắc đó | — | — | Product owner | Confirmed |
| FR-096.d | Việc hiển thị một design system đề xuất không thay đổi deck nào | — | — | Product owner | Confirmed |
| FR-096.e | Khi một quy tắc trong lời người dùng không thống nhất với một quy tắc trong file thương hiệu, hệ thống dùng quy tắc trong lời người dùng, và nêu quy tắc của file bị thay kèm file mà quy tắc đó đến từ đó | — | — | Product owner | Confirmed |
| FR-096.f | Khi xem design system đề xuất, người dùng được bỏ logo hoặc một font của đề xuất. Vai trò theme của font bị bỏ nhận lại giá trị của design system bắt đầu, hoặc font hệ thống khi giá trị đó là một font đã bỏ. Việc bỏ không thay đổi design system đã lưu nào và không thay đổi deck nào | — | Khi xem đề xuất | Người dùng (chọn khi duyệt plan Revision 8) | Confirmed |
| FR-096.g | Khi xem design system đề xuất, người dùng thấy khung slide trên slide mẫu và được bỏ khung. Việc bỏ chỉ thay đổi đề xuất | — | Khi xem đề xuất | Người dùng (chọn khi duyệt plan Revision 9) | Confirmed |
| FR-096.h | Khi xem design system đề xuất, người dùng thấy bố cục slide và được bỏ bố cục slide. Việc bỏ chỉ thay đổi đề xuất | — | Khi xem đề xuất | Người dùng (chọn khi duyệt plan Revision 10) | Confirmed |
| FR-096.i | Khi tạo design system mới, người dùng chọn loại deck trước: pitching, bài giảng, học tập, doanh nghiệp hoặc loại khác. Danh sách để bắt đầu có các design system của loại đó và DeckAgent Neutral. Với loại khác, danh sách có mọi design system. Design system mới thuộc loại đã chọn | 4 loại deck | Khi bắt đầu | Người dùng (duyệt bản xem trước của Revision 11) | Dropped (người dùng bỏ loại deck ngày 2026-12-13) |
| FR-096.j | Người dùng có thể mô tả nội dung muốn trình bày. Hệ thống chọn các layout của template phù hợp với nội dung đó và hiển thị chúng khi xem đề xuất. Phần nội dung không có layout nào phù hợp được liệt kê. Màu, font, logo, khung và bố cục slide lấy từ lời và file của người dùng trước, phần không có thì lấy từ design system bắt đầu | Mô tả tối đa 2000 ký tự | Khi xem đề xuất | Người dùng (duyệt bản xem trước của Revision 11) | Dropped (người dùng bỏ ô nội dung muốn trình bày ngày 2026-12-13) |
| FR-097 | Hệ thống bắt đầu một design system mới từ một design system đã có mà người dùng chọn, từ các giá trị theme hiện tại của một deck mà người dùng chọn và không lấy nội dung nào của deck, hoặc từ design system mặc định khi người dùng không chọn gì (BR-003) [[1]](#ref-1). Hệ thống giữ mỗi giá trị theme mà người dùng không thay đổi (BR-017) | — | — | Product owner | Confirmed |
| FR-097.b | Khi lưu, hệ thống thêm một design system tự tạo mới với tên mà không design system nào khác có, hoặc giữ tên của design system tự tạo mà người dùng đã thay đổi | — | — | Product owner | Confirmed |
| FR-097.c | Việc lưu không thay đổi deck nào và không thay đổi design system nào khác | — | — | Product owner | Confirmed |
| FR-097.d | Khi lưu một design system tự tạo đã thay đổi, hệ thống giữ ID và tên, và tăng version của design system đó thêm 1. Mỗi deck đã dùng một version cũ giữ theme của version đó (FR-106) | — | — | Product owner | Confirmed |
| FR-097.e | Hệ thống giữ thời điểm lưu version mới nhất của mỗi design system tự tạo | — | — | Product owner | Confirmed |
| FR-097.f | Hai tên design system là cùng một tên khi chúng giống nhau sau khi bỏ khoảng trắng ở đầu và ở cuối, thay mỗi chuỗi khoảng trắng bằng một dấu cách, chuẩn hoá Unicode NFC và đổi sang chữ thường. Tên của design system có sẵn cũng được so sánh. Hệ thống lưu tên đã bỏ khoảng trắng ở đầu và ở cuối, với một dấu cách cho mỗi chuỗi khoảng trắng | — | Khi lưu | Người dùng (chọn cho OQ-031 khi duyệt plan Revision 4) | Confirmed |
| FR-097.g | Tên của một design system có từ 1 đến 200 ký tự, đếm sau khi áp dụng FR-097.f | 1 đến 200 ký tự | Khi lưu | Người dùng (chọn giới hạn của contract danh sách design system cho OQ-033 khi duyệt plan Revision 4) | Confirmed |
| FR-097.h | Danh sách deck để bắt đầu gồm mỗi deck có ít nhất một slide, ở mọi workspace. Deck thay đổi gần nhất đứng đầu. Hệ thống lấy các giá trị theme, quy tắc bằng lời, logo và font của deck | — | Khi bắt đầu | Người dùng (chọn khi duyệt plan Revision 7) | Confirmed |
| FR-098 | Hệ thống xoá một design system tự tạo khi người dùng yêu cầu | — | — | Product owner | Confirmed |
| FR-098.b | Việc xoá một design system tự tạo không thay đổi deck nào và không thay đổi design system nào khác | — | — | Product owner | Confirmed |
| FR-098.c | Trước khi xoá một design system tự tạo, hệ thống hỏi người dùng xác nhận, và nói rằng mỗi deck đã dùng design system đó giữ theme của deck (FR-106) | — | — | Product owner | Confirmed |
| FR-098.d | Mỗi lần khởi động, hệ thống xoá byte của mỗi logo và font mà không design system nào và không deck nào dùng. Hệ thống không bao giờ xoá byte mà một deck còn dùng (FR-106) | — | Khi khởi động | Người dùng (chọn khi duyệt plan Revision 8) | Confirmed |
| FR-099 | Khi người dùng đưa file thương hiệu, hệ thống lấy các giá trị theme, quy tắc bằng lời và file thương hiệu mà hệ thống tìm thấy trong các file đó (BR-017) | — | — | Product owner | Confirmed |
| FR-099.b | Hệ thống nêu file mà mỗi thứ đến từ đó, và mỗi file hoặc phần mà hệ thống không dùng được, kèm lý do | — | — | Product owner | Confirmed |
| FR-099.c | Hệ thống không bao giờ nói rằng đã tìm thấy mọi quy tắc trong các file | — | — | Product owner | Confirmed |
| FR-099.d | Lời quy tắc thương hiệu có thể để trống khi người dùng bắt đầu từ một deck, hoặc khi có ít nhất một file mà hệ thống đọc được, hoặc một file logo hoặc font có cách dùng. Trong các trường hợp khác, khi không có lời, hệ thống không bắt đầu việc đọc | — | Khi bắt đầu đọc | Product owner (duyệt plan Revision 6 và Revision 7) | Confirmed |
| FR-099.e | Hệ thống đọc chữ trong file `.txt`, `.md`, `.pdf`, `.docx`, `.pptx` và `.zip`. Với file ảnh, `.svg` và file font, người dùng chọn cách dùng: logo cho file ảnh, font tiêu đề hoặc font nội dung cho file font, hoặc không dùng. Hệ thống nêu mỗi file không dùng trong danh sách quy tắc không dùng, với lý do `You did not choose a use for this file.` | — | Khi đọc | Người dùng (chọn khi duyệt plan Revision 6) | Confirmed |
| FR-099.f | Khi design system có font từ file, mỗi slide dùng design system đó nhúng file font, nên slide hiển thị đúng font trên mọi máy. Mẫu slide của design system hiển thị logo | — | Khi hiển thị slide và mẫu slide | Người dùng (chọn cho OQ-035 khi duyệt plan Revision 6) | Confirmed |
| FR-099.g | Mỗi slide mà hệ thống tạo hoặc sửa bằng một design system có logo có vị trí sẽ hiển thị logo ở vị trí đó, trong HTML và trong PPTX. PPTX không hiển thị logo `.svg`. Slide đã có trước giữ nguyên | — | Khi tạo hoặc sửa slide | Người dùng (chọn khi duyệt plan Revision 7) | Confirmed |
| FR-099.h | Hệ thống lấy vị trí logo từ lời người dùng, từ chữ trong file thương hiệu, hoặc từ vị trí của ảnh logo trong file .pptx mẫu, theo thứ tự đó, và nêu nơi vị trí đến từ đó. Ảnh trong file .pptx là logo khi byte của ảnh giống byte của file logo. Khi ảnh logo nằm ở các góc khác nhau, hoặc không nằm ở góc nào, hệ thống nêu điều đó và người dùng chọn vị trí. Khi không có vị trí, người dùng chọn vị trí khi xem design system đề xuất. Hệ thống không tự chọn vị trí, và không lưu design system có logo mà không có vị trí | — | Khi xem và khi lưu | Người dùng (chọn khi duyệt plan Revision 7 và Revision 8) | Confirmed |
| FR-099.i | Với mỗi file .pptx mẫu, hệ thống đếm font, cỡ chữ, màu chữ và màu hình trên các slide. Hệ thống đưa bản đếm cho model đọc quy tắc thương hiệu như một phần chữ của file, tên là style summary. Lời của người dùng đi trước giá trị lấy từ bản đếm. Hệ thống không đếm màu chữ của slide có ảnh phủ kín slide | — | Khi đọc | Người dùng (chọn khi duyệt plan Revision 9) | Confirmed |
| FR-099.j | Hệ thống lấy khung slide từ các hình có màu lặp lại ở cùng vị trí trên ít nhất một nửa số slide của một file .pptx mẫu (BR-017.V9). Hình có chữ, và hình làm chữ khó đọc, không vào khung. Hệ thống nêu các hình đó trong danh sách quy tắc không dùng, kèm lý do. Mỗi slide mà hệ thống tạo hoặc sửa bằng design system có khung sẽ hiển thị khung, trong HTML và trong PPTX. Slide đã có trước giữ nguyên | Một nửa số slide, 12 hình | Khi đọc, khi tạo hoặc sửa slide | Người dùng (chọn khi duyệt plan Revision 9) | Confirmed |
| FR-099.k | Hệ thống lấy bố cục slide từ các slide của một file .pptx mẫu: slide 1 là slide bìa, slide có màu nền khác với phần lớn các slide là slide phân đoạn, và chữ nhỏ lặp lại ở mép slide cho biết góc của số trang, tên deck và tên phần. Kiểu làm chữ khó đọc không được giữ. Ảnh phủ kín slide và mục ở góc của logo vào danh sách không dùng, kèm lý do | Một nửa số slide | Khi đọc | Người dùng (chọn khi duyệt plan Revision 10) | Confirmed |
| FR-099.l | Mỗi slide hiển thị số trang, tên deck và tên phần ở góc của bố cục slide, trừ slide bìa. Số trang theo thứ tự hiện tại của slide. Tên deck là tiêu đề của slide bìa; khi deck không có slide bìa, tên deck là tên chat. Khi design system có kiểu slide bìa hoặc slide phân đoạn, outline mở đầu bằng slide bìa và mở mỗi phần chính bằng slide phân đoạn | — | Khi xem deck, khi lập outline | Người dùng (chọn khi duyệt plan Revision 10) | Confirmed |
| FR-099.m | Khi kiểu của slide phân đoạn có đánh số phần, mỗi slide phân đoạn hiển thị số thứ tự của phần đó với hai chữ số. Số theo thứ tự hiện tại của các slide. File PPTX không có số phần | — | Khi xem deck | Người dùng (duyệt bản xem trước của Revision 11) | Confirmed |
| FR-099.n | Khi design system của deck có layout ưu tiên, outline dùng layout ưu tiên cho nội dung phù hợp với layout đó | — | Khi lập outline | Người dùng (duyệt bản xem trước của Revision 11) | Dropped (người dùng bỏ layout ưu tiên ngày 2026-12-13) |
| FR-106 | Việc thay đổi hoặc xoá một design system tự tạo không thay đổi deck nào. Mỗi deck đã dùng design system đó giữ theme của deck, và được hiển thị và thay đổi như trước, kể cả khi design system đó không còn tồn tại | — | — | Product owner | Confirmed |
| FR-106.b | Một deck chỉ nhận design system đã thay đổi khi một request sau chọn design system đó cho deck | — | — | Product owner | Confirmed |
| FR-106.c | Một deck đã dùng một design system có sẵn mà hệ thống không còn có giữ theme của deck, và được hiển thị và thay đổi như trước | — | — | Người dùng (duyệt đề xuất của agent ngày 2026-12-13): giữ theme như với design system tự tạo đã xoá, vì deck lưu theme của nó | Confirmed |
| FR-112 | Hệ thống không bao giờ thay đổi hoặc xoá một design system có sẵn | — | — | Product owner | Confirmed |
| FR-112.b | Khi người dùng yêu cầu thay đổi một design system có sẵn, hệ thống không thay đổi gì và đề nghị bắt đầu một design system mới từ design system đó | — | — | Product owner | Confirmed |
| FR-112.c | Khi người dùng yêu cầu xoá một design system có sẵn, hệ thống không xoá gì và báo rằng design system có sẵn không bao giờ bị xoá | — | — | Product owner | Confirmed |
| FR-112.d | Hệ thống không lưu design system mới nào khi người dùng không lưu | — | — | Product owner | Confirmed |
| FR-135 | Hệ thống đọc lời và file thương hiệu mà người dùng đưa cho một design system bằng một model chọn được (BR-005) [[3]](#ref-3) | — | — | Product owner | Confirmed |
| FR-135.b | Khi không có model chọn được nào hoặc model không trả lời, hệ thống không đề xuất gì, không lưu gì, giữ những gì người dùng đã đưa và báo lý do | — | — | Product owner | Confirmed |
| FR-135.c | Phần thiết lập cho người dùng chọn model đọc trong các model chọn được (BR-005). Lựa chọn ban đầu là model đã chọn của chat đang mở. Khi không có chat nào đang mở, lựa chọn ban đầu là model đầu tiên của danh sách | — | — | Product owner | Confirmed |
| FR-135.d | Lời mà người dùng đưa cho một lần đọc quy tắc thương hiệu dài tối đa 16.000 ký tự, bằng giới hạn của draft chat | 16.000 ký tự | Khi bắt đầu đọc | Product owner (duyệt plan Revision 4) | Confirmed |
| FR-144 | Màn hình design systems hiển thị mỗi design system mà người dùng được phép chọn, với tên, một slide mẫu dựng từ theme, nhóm có sẵn hoặc tự tạo, và thời điểm lưu của design system tự tạo | — | — | Product owner (duyệt plan Revision 3) | Confirmed |
| FR-144.b | Người dùng mở màn hình design systems từ thanh bên và từ câu hỏi design system của interview. Chat đang mở và draft của chat giữ như cũ | — | — | Product owner (duyệt plan Revision 3) | Confirmed |
| FR-144.c | Mỗi design system trong màn hình design systems có lệnh bắt đầu một design system mới từ design system đó. Design system tự tạo có thêm lệnh thay đổi và lệnh xoá | — | — | Product owner (duyệt plan Revision 4) | Confirmed |
| FR-144.d | Thẻ của design system trong thư viện hiển thị khung slide trên slide mẫu | — | Khi xem thư viện | Người dùng (chọn khi duyệt plan Revision 10) | Confirmed |
| FR-144.e | Thư viện nhóm các design system theo loại deck. Thẻ của design system có loại deck hiển thị loại deck đó | — | Khi xem thư viện | Người dùng (duyệt bản xem trước của Revision 11) | Dropped (người dùng bỏ loại deck ngày 2026-12-13) |

## Gap analysis

Baseline độc lập là bộ use case mà một subagent viết cho vùng này mà không đọc spec [[4]](#ref-4). Mức áp dụng: mọi use case và mọi luồng ngoại lệ của baseline. Mục nào file này đáp ứng đủ thì không có dòng trong bảng.

| ID | Gap | Baseline | Quyết định | Trạng thái |
| --- | --- | --- | --- | --- |
| GAP-01 | Không rule nào nêu loại, số lượng và kích thước của file thương hiệu | [BL-DS-01 1b, 1c](../build/refactor/UCs/baseline/design-systems.md) | BR-017.V3, BR-017.V4, BR-017.V5 | Closed |
| GAP-02 | Không rule nào giới hạn độ dài tên design system | [BL-DS-01 3b](../build/refactor/UCs/baseline/design-systems.md) | FR-097.g | Closed |
| GAP-03 | Hệ thống không cảnh báo khi màu chữ và màu nền có độ tương phản thấp | [BL-DS-02 4a](../build/refactor/UCs/baseline/design-systems.md) | [Độ tương phản của design system (OQ-034)](../open-questions.md#oq-034) | Open |
| GAP-04 | Không rule nào nói kết quả khi font của design system không có trên máy | [BL-DS-01 5a](../build/refactor/UCs/baseline/design-systems.md) | FR-099.f | Closed |
| GAP-05 | Không có design system mặc định riêng cho từng workspace | [BL-DS-05](../build/refactor/UCs/baseline/design-systems.md) | Rủi ro được chấp nhận: người dùng không đặt design system khác làm design system mặc định (BR-003.V1) [[1]](#ref-1) | Accepted |
| GAP-06 | Hai giao diện cùng thay đổi một design system | [BL-DS-03 4a](../build/refactor/UCs/baseline/design-systems.md) | [Hai giao diện cùng thay đổi một đối tượng (OQ-061)](../open-questions.md#oq-061) | Open |
| GAP-07 | Người dùng không sửa trực tiếp giá trị theme, ví dụ mã màu | [BL-DS-03 bước 2](../build/refactor/UCs/baseline/design-systems.md) | Rủi ro được chấp nhận: người dùng thay đổi design system bằng quy tắc bằng lời và file thương hiệu (UC-010.A2) | Accepted |

## References

1. <a id="ref-1"></a>[Deck](deck.md)
2. <a id="ref-2"></a>[Gửi request](requests.md)
3. <a id="ref-3"></a>[Provider và model](providers.md)
4. <a id="ref-4"></a>[Baseline design-systems](../build/refactor/UCs/baseline/design-systems.md)
