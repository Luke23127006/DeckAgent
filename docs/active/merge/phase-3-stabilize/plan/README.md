# Phase 3 Plan: Stabilize Product Behavior

Đọc file này để biết Phase 3 tìm defect và khoảng trống thiết kế trong sản phẩm V3 như thế nào, và khi nào phase hoàn thành.

## Bối cảnh và mục tiêu

Phase 3 bắt đầu trên revision V3 đã tích hợp Direct Editing (`44b2652` trên nhánh `merge`) [[1]](#ref-1).
Phần lớn hành vi của sản phẩm đến từ code mà agent sinh ra từ các use case cũ, không có review kỹ.
Vì vậy sản phẩm có defect thuộc nhiều loại: màn hình chưa có quyết định thiết kế, flow bị gãy, và rủi ro mà code không xử lý.
Test hiện có cũng không nêu rõ chúng phải phủ những gì.

Phase này đi qua từng feature hiện có và tìm hành vi lệch khỏi một oracle.
Phase này sửa các defect chặn delivery flow hoặc làm mất dữ liệu.
Spec không phải nguồn sự thật của phase này. Team so sản phẩm với oracle, sửa, rồi mới cập nhật spec.
Owner không tin spec đủ để làm baseline nghiệm thu [[1]](#ref-1).

| Mảng | Kết quả mong đợi |
| --- | --- |
| UI | Mỗi màn hình có một việc chính rõ ràng. Mọi màn hình dùng chung một bộ component. Tương tác theo pattern mà người dùng đã quen từ sản phẩm tương tự. Mục tiêu không phải là "UI đẹp hơn" |
| Behavior | Mỗi tình huống rủi ro có hành vi được định nghĩa và có chủ đích, kể cả khi chưa có test nào phủ |
| Testing | Team biết mình test gì, vì sao, và khi nào dừng. Không đặt mục tiêu phủ toàn bộ |
| Process | Cách làm lặp lại được, để cùng một defect không quay lại sau khi sửa |

Ngoài phạm vi: implement Design System, bản thân thiết kế hình ảnh của V3, và định dạng deck mới.

## Hai track

Phase có hai track. Giữ hai track tách riêng trong finding register và trong mọi report.

| | Track A: Defect | Track B: Change request |
| --- | --- | --- |
| Định nghĩa | Hành vi quan sát được lệch khỏi một oracle có tên | Sản phẩm chưa có oracle cho một hành vi, hoặc sản phẩm tham chiếu cho thấy một khoảng trống. Finding cần một quyết định sản phẩm mới |
| Ví dụ | Save thất bại làm mất draft. Các quyết định của Direct Editing yêu cầu commit thất bại phải giữ draft local [[2]](#ref-2) | Provider runtime đặt `reasoning: false` cho mọi model (`apps/host/src/runtimes/opencode/provider.ts`). Không use case nào yêu cầu chọn reasoning level. Các sản phẩm tham chiếu cho người dùng chọn |
| Ai quyết | Agent phân loại severity bằng skill `test-design` (`references/defect-classification.md`). Owner có thể đổi phân loại | Owner quyết có làm hay không |
| Trước khi code | Tái hiện trên V3, ghi các bước, truy root cause | Owner chấp nhận thay đổi. Cập nhật use case trước |
| Vào Phase 3 khi | Severity cao, hoặc defect chặn delivery flow hay làm mất dữ liệu. Defect khác nhận disposition rõ ràng | Thay đổi nhỏ **và** delivery flow cần nó. Change request khác chờ tới sau Phase 4 |

Một change request không thành defect chỉ vì sản phẩm tham chiếu có feature đó.
Một chỗ khác với spec cũng chưa đủ làm bằng chứng cho defect.

## Oracle

Một finding chỉ là defect khi nó lệch khỏi một oracle.
Khi không có oracle, agent tự nghĩ ra kết quả mong đợi, và bản sửa thành code mới chưa ai review.
Mỗi finding ghi tên một loại oracle dưới đây.

| Loại oracle | Dùng cho | Cách dùng trong finding |
| --- | --- | --- |
| Quality attribute hoặc oracle còn trong repo | Business flow, lỗi, security, privacy | Trích rule, ghi ID kèm nội dung. Các file use case lịch sử trong `docs/UCs/` đã bị xóa; dùng product code, tài liệu kiến trúc và quyết định của owner làm oracle. Rule là điểm để so, không phải bằng chứng cho kết quả mong đợi |
| Quyết định đã duyệt và tài liệu kiến trúc hiện tại | Hành vi của Direct Editing và agent core | Direct Editing lấy theo [Direct Editing](../../../../architecture/direct-edit.md) [[2]](#ref-2); contract của agent lấy theo [Agent core](../../../../architecture/agent-core.md) [[10]](#ref-10). Các file use case lịch sử trong `docs/UCs/` đã bị xóa, nên Phase 3 dùng product code, hai tài liệu kiến trúc này và quyết định của owner làm oracle; ghi mỗi khoảng trống thiếu oracle thành finding Track B |
| Pattern hành vi của sản phẩm tham chiếu | UI và tương tác | Nêu tên hai hoặc ba sản phẩm có cùng pattern, ví dụ "Claude.ai, ChatGPT và Gamma cho người dùng dừng khi đang generate". So hành vi, không so style hình ảnh |
| Heuristic có tên | UI, tương tác với AI, tính nhất quán | Nielsen 10 usability heuristics, Microsoft HAX guidelines G1 tới G18, và tính nhất quán với các màn hình khác của DeckAgent. Ghi số của heuristic |
| Chuẩn bên ngoài | Security, accessibility | OWASP ASVS 5.0.0, OWASP Top 10 for LLM Applications 2025, WCAG 2.2 AA. Lấy ID và mức của từng mục từ bản gốc, không lấy từ bản tóm tắt [[4]](#ref-4) |
| Kết quả mong đợi do owner viết | Aspect không có oracle nào khác | Owner viết một tới ba dòng. Finding ghi nguồn là "Owner" |

Issue public của các sản phẩm open-source tương tự không phải oracle. Chỉ dùng chúng làm danh sách loại lỗi cho experience-based testing (skill `test-design`, `references/experience-based.md`).
Advisory và issue của dependency, ví dụ OpenCode `1.19.5` và Express `5.2.1`, là bằng chứng cho pass security và privacy.

## Mô hình: một feature area, rồi nhiều pass

Phase làm từng feature area một. Feature area là nhóm feature có chung một module sở hữu, ví dụ Provider, Workspace hoặc Chat.
Area chứa mọi use case của nó, gồm main flow và exception flow.
Với mỗi area, team làm một chuỗi pass. Mỗi pass xét một aspect.

```mermaid
flowchart LR
    F["Feature area<br/>(ví dụ Provider)"] --> U["Pass 1: UI<br/>hành vi mong đợi<br/>so với oracle của UI"]
    U --> P["Pass 2 tới n:<br/>mỗi pass một aspect,<br/>mỗi aspect một oracle"]
    P --> N["Feature area tiếp theo"]
```

Pass UI đi trước, vì kết quả mong đợi của một màn hình dễ định nghĩa nhất. Owner nói được người dùng phải thấy gì ở mỗi bước.
Kết quả mong đợi đó thành mốc cho các pass sau. Các pass sau kiểm tra các tầng phía sau màn hình có làm đúng điều màn hình hứa không.

Defect hiện ra ở UI không phải lúc nào cũng có root cause ở UI.
Truy mỗi defect từ trên xuống: component, hook, route, service, store. Sửa defect ở tầng chứa root cause.
Sau khi sửa, kiểm tra lại từ UI xuống.

## Feature area

Thứ tự đi theo phụ thuộc giữa các area, từ nền lên.
Khi các area nền đã chạy đúng, finding trong một area gần như luôn có root cause trong chính area đó. Khi đó defect của Deck không phải là defect ẩn của Provider hay Request.
Số của aspect lấy theo bảng ở mục [Aspect](#aspect).

| Thứ tự | Area | Feature cần đi qua | Lý do của vị trí | Aspect sau UI |
| --- | --- | --- | --- | --- |
| 1 | Provider | Thiết lập provider bằng key của người dùng (`UC-005`), model catalog, model picker, settings | Không flow nào chạy khi chưa có model. Màn hình settings ít rủi ro, nên nó là pilot cho cách làm và cho các primitive đầu tiên (Select, form, Dialog) | 2 flow, 4 lỗi, 6 security (key, base URL) |
| 2 | Workspace | Danh sách workspace, chọn thư mục, workspace đang chọn, workspace actions menu (`UC-013`) | Nó là ngữ cảnh của mỗi chat, và nó chạm vào file system | 2 flow, 3 state, 6 security (quyền truy cập thư mục) |
| 3 | Chat | Bắt đầu chat mới (`UC-012`), mở lại chat cũ (`UC-006`), danh sách chat | Nó chứa request và deck: sidebar và danh sách chat | 2 flow (tên chat, chat rỗng), 3 state |
| 4 | Request | Gửi request và chờ (`UC-003`), stop, approval, attachment, public research, change feed | Đường đi chung của mọi tin nhắn | 3 state, 4 lỗi, 6 privacy (query research, file đính kèm), 5 concurrency (gửi hai lần), 9 performance |
| 5 | Deck | Interview, brief, outline, bản nháp đầu (`UC-001`), sửa bằng request tiếp theo (`UC-002`), hỏi về deck (`UC-009`), preview | Giá trị chính của sản phẩm | 2 flow, 3 state, 7 output của AI, 9 performance |
| 6 | Deck editing | Sửa chữ trực tiếp, format bar, style override, undo và redo, chọn và sắp xếp slide, save, revision, khóa sửa khi có run | Nó sửa deck mà area 5 tạo ra, nên nó phụ thuộc mọi area khác | 3 state, 4 lỗi, 5 concurrency, 6 security (rule nội dung deck với thay đổi của người dùng), 9 performance |

Area 1 tới 3 có giới hạn thời gian. Trong các area này, chỉ sửa defect có severity cao. Ghi các defect khác kèm disposition. Nhờ vậy công việc tới Deck sớm hơn.

Chỉ thêm primitive của shadcn/ui vào `apps/web/src/components/ui/` khi một finding cần nó.
Các area nền dựng phần lớn component mà Deck cần. Provider dựng form và select. Workspace và Chat dựng sidebar. Request dựng composer.

Việc chung cho nhiều area:

- Test hiệu năng notes-only fail không ổn định trong các lần chạy của Phase 1 và Phase 2 [[1]](#ref-1). Xử lý nó như một finding Track A ngay đầu phase. Test không ổn định làm mọi lần chạy regression sau đó kém tin cậy.
- Phím tắt, theme control và background control thuộc pass UI của area hiển thị chúng.

## Aspect

Mỗi aspect có oracle riêng, vì không chuẩn nào tìm được mọi loại defect.
Ví dụ, OWASP ASVS là checklist security. Nó không có mục nào cho business flow bị gãy hay output sai của AI.
Charter trong bảng là điểm xuất phát. Thêm charter khi một session tìm ra rủi ro mới.

| # | Aspect | Defect mà aspect tìm | Oracle trong repo này | Ví dụ trong DeckAgent | Charter đầu tiên |
| --- | --- | --- | --- | --- | --- |
| 1 | UI và UX | Màn hình khó hiểu, sai pattern, thiếu component | Pattern hành vi của sản phẩm tham chiếu (Claude.ai, Gamma, Perplexity), Nielsen 10 heuristics, `apps/web/DESIGN.md` và `apps/web/PRODUCT.md` | Interview từng dùng một panel cố định với checkbox và select thô. Một select bắt người dùng tự phân loại tin nhắn. Kiểm tra V3 còn hiện điều này không | Mỗi màn hình có một việc chính. Mỗi action có trạng thái loading, lỗi, disabled và rỗng. Dialog, menu và composer xử lý Escape, Enter và focus giống nhau. Không control nào của V3 bấm vào mà không làm gì |
| 2 | Business flow | Sai bước, thiếu exception flow | Main flow và exception flow của use case, dùng làm điểm để so | Người dùng không bỏ qua được một câu hỏi interview, chỉ bỏ qua được mọi câu còn lại [[3]](#ref-3). Chat lấy tên từ câu trả lời chip của interview [[5]](#ref-5) | Đi từng main flow, rồi từng exception flow tại bước của nó. Ghi mỗi flow mà sản phẩm không hoàn thành được, và mỗi bước mà sản phẩm thêm vào hoặc bỏ qua. Ghi mỗi feature chưa có use case thành finding Track B |
| 3 | State và lifecycle | Chuyển trạng thái không hợp lệ, mất state | State transition model cho mỗi đối tượng có trạng thái (skill `test-design`, `references/state-transition.md`) | Lựa chọn interview nằm trong DOM node và có thể mất khi người dùng đổi chat (Inferred). Lifecycle của outline: current, previous, accepted [[3]](#ref-3) | Vẽ trạng thái của request, interview, outline, attachment và slide draft. Test mỗi chuyển trạng thái không hợp lệ, ví dụ Stop sau khi run đã xong, hoặc Edit khi đang có run. Kiểm tra state còn nguyên sau khi đổi chat và reload trang |
| 4 | Lỗi và phục hồi | Lỗi bị nuốt, message vô nghĩa, không có lối ra | Exception flow của use case, HAX guidelines G9 tới G11, rule về stop (`NFR-011`), rule về file người dùng thêm vào (`NFR-010`) | Provider lỗi trong lúc tạo slide. Không có cách chạy lại request đã lỗi (OQ-064) | Key sai, provider timeout, mất mạng giữa run, file bị từ chối, save thất bại. Mỗi lỗi có message nói chuyện gì xảy ra và có lối ra. Không lỗi nào chỉ hiện trong console. Không spinner nào chạy tiếp sau khi thao tác của nó đã fail |
| 5 | Toàn vẹn dữ liệu và concurrency | Dữ liệu bị ghi đè, bị trùng, lệch nhau | Checklist race condition: lost update, double submit, stale tab, retry không idempotent. Rule khi DeckAgent dừng ngoài dự kiến (`NFR-008`). Các mã xung đột của Direct Editing `SESSION_BUSY`, `DECK_STALE`, `DECK_CONFLICT` [[2]](#ref-2). Các regression về phục hồi của Phase 1 [[6]](#ref-6) | Hai tab, hoặc bấm Send hai lần. Code xử lý được một phần. Phần còn mở là tab thứ hai hiển thị gì (OQ-061) | Bấm Send hai lần. Sửa cùng một deck ở hai tab. Dừng Host giữa run và giữa lúc save, rồi khởi động lại và mở lại chat. Retry một save đã fail sau khi đã sửa thêm |
| 6 | Security và privacy | Dữ liệu riêng tư rời khỏi máy, input độc hại | Các trust boundary ở mục [Trust boundary cho security](#trust-boundary-cho-security), STRIDE, OWASP ASVS 5.0.0 [[7]](#ref-7), OWASP Top 10 for LLM Applications 2025 [[8]](#ref-8). Các rule về phạm vi truy cập của agent, nội dung deck, key và nội dung gửi ra ngoài (`NFR-003`, `NFR-004`, `NFR-006`, `NFR-007`) | Query research có thể chứa chữ lấy từ tài liệu (Inferred). Use case Deck không cho nội dung riêng tư đi vào public research [[3]](#ref-3). Prompt injection qua file đính kèm | Xem mục [Trust boundary cho security](#trust-boundary-cho-security) |
| 7 | Chất lượng output của AI | Số liệu bịa, nguồn sai, tuyên bố đã kiểm tra trong khi không kiểm tra | OWASP LLM09 (misinformation) [[8]](#ref-8), HAX guideline G2, các rule về nội dung cần nguồn và placeholder [[3]](#ref-3), rule về cách một slide hoàn tất hiển thị (`NFR-009`) | Slide có số liệu không nguồn. Message cuối nói hệ thống đã kiểm tra một điều mà nó không kiểm tra | Yêu cầu một deck cần số liệu mà không đưa tài liệu nguồn. Kiểm tra mỗi số liệu có nguồn hoặc placeholder. Kiểm tra message cuối chỉ nêu các bước kiểm tra đã thật sự chạy. Kiểm tra chữ không tràn hay đè nhau trên slide đã hoàn tất |
| 8 | Accessibility | Contrast thấp, không dùng được bằng bàn phím | WCAG 2.2 AA | Các mảng nền màu làm giảm contrast của chữ | Đi từng bước của delivery flow chỉ bằng bàn phím. Kiểm tra contrast của chữ trên nền V3 ở theme sáng và tối. Kiểm tra thứ tự focus trong dialog và format bar. Kiểm tra icon button có accessible name |
| 9 | Performance | Màn hình chậm hoặc bị treo | Các rule về phản hồi khi gửi request, khi chấp nhận outline, khi stop, và khi gửi request tiếp theo (`NFR-001`, `NFR-002`, `NFR-011`, `NFR-012`). Performance budget của Direct Editing [[9]](#ref-9) | Không rule nào nêu thời gian chờ provider (OQ-062) | Chỉ so thời gian đo được với các ngưỡng này. Không tự đặt ngưỡng cho thao tác chưa có ngưỡng. Ghi thao tác đó thành finding Track B |

Quy tắc cho các aspect:

- Một area không đi qua đủ chín aspect. Mỗi area chỉ dùng các aspect trong dòng của nó ở mục [Feature area](#feature-area).
- Sau pass UI, thứ tự là: business flow (2), state (3), lỗi (4), output của AI (7), security và privacy (6), concurrency (5). Business flow bị gãy thì các aspect khác mất ý nghĩa.
- Accessibility (8) thuộc pass UI. Performance (9) chỉ chạy ở chỗ đã có ngưỡng.
- [Checklist Layout Resilience và WCAG 2.2 AA](wcag-layout-checklist.md) đề xuất các tiêu chí cho aspect 8 và một aspect mới về layout resilience.
- Test các rủi ro có impact cao nhất trước (skill `test-design`, `references/risk-analysis.md`). Kỹ thuật test đi theo aspect, không đi theo một danh sách loại test.

### Trust boundary cho security

Bắt đầu pass security và privacy từ các trust boundary của DeckAgent. Không đi hết ASVS. Chỉ chọn các mục ASVS và LLM Top 10 khớp với một boundary.

| Boundary | Rủi ro cần kiểm tra | Oracle hiện có |
| --- | --- | --- |
| Trang web khác → Local Host trên localhost | Request cross-site và DNS rebinding. Host kiểm tra header `Host` và `Origin` (`checkOrigin` trong `apps/host/src/http/app.ts`). Kiểm tra mọi route, kể cả route SSE và multipart, đều dùng check này | Chưa có quality attribute. Ghi một finding Track B nếu owner muốn có rule bằng văn bản |
| Workspace → file system | Path traversal và symbolic link ra ngoài thư mục workspace | Phạm vi truy cập của agent (`NFR-003`) |
| Attachment hoặc file của dự án → model | Prompt injection mở rộng phạm vi truy cập của agent | Phạm vi truy cập của agent (`NFR-003`) |
| Output của model hoặc thay đổi của người dùng → render slide | Script trong nội dung deck. Direct Editing thêm một đường ghi mới cho style override của người dùng | Rule về nội dung deck (`NFR-004`) |
| Key → provider hoặc dịch vụ research | Key xuất hiện trong log, message, deck hoặc input của model | Rule về lưu key (`NFR-006`) |
| Nội dung người dùng → kết nối ra ngoài | Nội dung nằm trong query public research | Rule về nội dung gửi ra ngoài (`NFR-007`) |

Để kiểm tra key, lưu một key mẫu rồi chạy một request.
Sau đó tìm key đó trong log, cuộc hội thoại, file deck và input đã ghi lại của model.

## Cách xử lý mỗi finding

```mermaid
flowchart TD
    S["Smoke delivery flow trên V3:<br/>mở workspace, tạo deck,<br/>preview, edit, save, mở lại"] --> C["Với một area, chạy một session cho mỗi aspect:<br/>khám phá area theo aspect,<br/>so với oracle có tên"]
    C --> T{"Triage finding"}
    T -->|Lệch khỏi oracle| A["Track A: đặt severity và priority,<br/>tái hiện, truy root cause,<br/>sửa ở tầng đó, thêm regression test"]
    T -->|Không có oracle, hoặc là khoảng trống| B["Track B: ghi khoảng trống và sản phẩm tham chiếu.<br/>Owner quyết"]
    A --> R["Review độc lập bản sửa.<br/>Biến defect lặp lại thành check tự động"]
    R --> U["Cập nhật spec"]
    B --> U
```

Mỗi session có một charter: "Khám phá <area> theo <aspect> để tìm <loại thông tin>, so với <oracle>". Một session cho ra danh sách finding. Mỗi finding có oracle của nó, hoặc là finding Track B.

Hai bước giữ cho cùng một defect không quay lại:

- **Review độc lập.** Một subagent chưa đọc spec review bản sửa.
- **Check tự động cho defect lặp lại.** Khi một defect có thể xảy ra lại, biến nó thành lint rule hoặc test fail trên defect cũ (skill `correct`). Thiếu bước này, agent có thể sinh lại đúng defect đó.

## Finding register

Ghi finding vào `report/findings.md`. Mỗi finding có các trường mà Merge Workstream yêu cầu [[1]](#ref-1).
Các trường đó là revision, setup, các bước, kết quả quan sát, kết quả mong đợi kèm nguồn, và flow bị ảnh hưởng.
Ngoài ra còn có impact, đề xuất, quyết định của owner, và kết quả kiểm tra sau khi sửa.

| Tiền tố | Nhóm | Nguồn |
| --- | --- | --- |
| `P3D` | Defect Track A của Phase 3 | File này, mục [Hai track](#hai-track) |
| `P3C` | Change request Track B của Phase 3 | File này, mục [Hai track](#hai-track) |

Mỗi disposition là một trong các giá trị: `Fix in Phase 3`, `Backlog`, `Accepted risk` (owner), `Not a defect` (kèm oracle chứng minh), hoặc `Duplicate`.

## Thứ tự task

Viết từng file task trong `plan/` khi input của task đó sẵn sàng. Một task phủ một area hoặc một việc chung cho nhiều area.

| Task | Nội dung |
| --- | --- |
| 01 | Smoke delivery flow trên V3. Điều tra test hiệu năng notes-only không ổn định |
| 02 tới 07 | Mỗi area một task, theo thứ tự ở mục [Feature area](#feature-area) |
| 08 | Pass security và privacy qua các trust boundary, và kiểm tra advisory của dependency |
| 09 | Owner review mọi finding Track B. Cập nhật use case cho các thay đổi được chấp nhận |
| 10 | Kiểm tra kết thúc phase |

## Tiêu chí hoàn thành

- Delivery flow chạy được trên V3: mở workspace, tạo deck, preview, edit, save và mở lại [[1]](#ref-1).
- Không finding Track A nào còn mở mà chặn delivery flow hoặc làm mất dữ liệu.
- Mỗi finding có disposition. Mỗi defect đã sửa có regression test, hoặc có lý do ghi lại cho việc kiểm tra thủ công.
- Owner quyết mỗi finding Track B. Mỗi thay đổi được chấp nhận có use case đã cập nhật.
- `build`, `lint`, `format:check`, `check:docs`, `check:ui-style`, các bộ test non-live và `test:ui-visual` đều pass. Report ghi mỗi check là `Passed`, `Failed`, `Not run` hoặc `Blocked`.

Các file use case trong `docs/UCs/` đã bị xóa khỏi repo. Mục 3 và 5 chỉ còn để giữ lịch sử trích dẫn; Phase 3 dùng product code, `docs/architecture/agent-core.md`, `docs/architecture/direct-edit.md` và quyết định của owner làm oracle thay cho các file use case đã xóa.

## References

1. <a id="ref-1"></a>[Merge Workstream](../../README.md)
2. <a id="ref-2"></a>[Direct Editing](../../../../architecture/direct-edit.md)
3. <a id="ref-3"></a>Deck (historical use case in `docs/UCs/`, removed)
4. <a id="ref-4"></a>[Lessons Learned](../../../../../LESSONS.md)
5. <a id="ref-5"></a>Chat (historical use case in `docs/UCs/`, removed)
6. <a id="ref-6"></a>[Task 1 Report: Direct Editing Migration into V2](../../phase-1/report/task-01-integrate-direct-edit.md)
7. <a id="ref-7"></a>OWASP, *Application Security Verification Standard 5.0.0*. <https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en>
8. <a id="ref-8"></a>OWASP, *Top 10 for LLM Applications 2025*. <https://genai.owasp.org/llm-top-10/>
9. <a id="ref-9"></a>[Direct Editing Performance Budget and Latency Design](../../../../architecture/direct-edit.md)
10. <a id="ref-10"></a>[Agent core](../../../../architecture/agent-core.md)
