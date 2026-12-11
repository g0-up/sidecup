# Brainstorm: chiến dịch ưu đãi do người bán tự dựng

Ngày: 2026-12-10 · Trạng thái: chờ người dùng duyệt hướng trước khi lập plan

## Yêu cầu

- Lần 1: người bán muốn chạy các ưu đãi "mua 2 tặng 1", "đặt đồ ăn trưa/tối thêm 20k được 1 nước" và "mua 5 suất thì suất thứ 6 được giảm". Người bán cấu hình được, người mua áp dụng được.
- Lần 2: ưu đãi phải cấu hình được hoàn toàn, để người bán tự tạo chiến dịch theo chiến lược của mình, không chỉ đổi con số của ba ưu đãi trên.

## Hiện trạng (đã kiểm trong code)

- Giá do server tính trong `apps/api/internal/features/orders/pricing.go` (`MergeLines`); client không gửi giá.
- Cột `orders.discount_total` có từ `000001_init`, luôn bằng 0, ghi chú là chỗ để sẵn cho khuyến mãi. PRD P2-4 yêu cầu đơn lưu giá gốc và số tiền giảm tách riêng.
- `orders.total` được dùng cho hoa hồng quán và sale (`statemachine.go`, lúc `paid`), doanh thu báo cáo (`reports/repository.go`) và số tiền VietQR (`payments/service.go`).
- Khách không có tài khoản. Mỗi lần "Gọi thêm" tạo một đơn mới. Mỗi đơn tối đa 50 món.
- Danh mục món (`categories`, `product_categories`) dùng chung cho mọi quán, và một món thuộc được nhiều danh mục.
- `partners.OpenHours` là kiểu khung giờ theo thứ, có sẵn `Validate` và `Contains`; dùng lại được cho giờ chạy chiến dịch.

## Quyết định của người dùng (2026-12-10)

1. Ưu đãi tính trong **một đơn**, không cộng dồn qua nhiều đơn.
2. Hoa hồng quán và sale tính trên **tiền khách trả** (sau giảm).
3. Khách **tự bấm chọn** ưu đãi ở giỏ; không tự động áp và không có mã ưu đãi.
4. Người bán **chọn quán** cho từng chiến dịch.
5. Người bán dựng được **cả bốn kiểu**: mua N tặng/giảm món, giảm giá nhóm món, giảm trên tổng đơn, combo giá cố định.
6. **Giới hạn lượt dùng** là tuỳ chọn: người bán tự đặt (hoặc bỏ trống) tổng số lượt và số lượt mỗi ngày.
7. **Mỗi đơn dùng một ưu đãi**.

## Hợp đồng

### Kết quả

**Chiến dịch** gồm phần chung và đúng một quy tắc ưu đãi.

Phần chung:
- Tên hiện cho khách và mô tả ngắn (tuỳ chọn).
- Bật hoặc tắt.
- Các quán áp dụng.
- Ngày bắt đầu và kết thúc (tuỳ chọn).
- Khung giờ theo thứ (tuỳ chọn), ví dụ T2–T6 10:30–14:00 và 17:00–21:00.
- Tổng số lượt tối đa và số lượt mỗi ngày (tuỳ chọn).
- Điều kiện đơn (tuỳ chọn): tạm tính tối thiểu (đ) và số món tối thiểu.

**Nhóm món** là thành phần mọi quy tắc dùng lại. Một nhóm là tập món chọn theo từng món, theo danh mục, hoặc "mọi món". Danh mục được tra lúc tính giá, nên món mới thêm vào danh mục "Cơm trưa" tự vào nhóm.

**Cách giảm cho món** (dùng ở kiểu 1 và 2): miễn phí, giảm %, giảm số tiền, hoặc đồng giá. Một món không bao giờ bị tăng giá: món đã rẻ hơn mức đồng giá thì giữ nguyên giá.

**Bốn kiểu quy tắc:**

| Kiểu | Cấu hình | Ví dụ |
|---|---|---|
| 1. Mua N tặng/giảm món | Nhóm A và số N; nhóm B và số M; cách giảm; lặp lại trong đơn (có hoặc không) | Mua 2 tặng 1 (A = B, N = 2, M = 1, miễn phí). Đồ ăn trưa thêm 20k được 1 nước (A = đồ ăn trưa, B = nước, N = 1, đồng giá 20.000đ). 5 suất thì suất thứ 6 giảm 30% (A = B, N = 5). Món thứ 2 giảm 50%. |
| 2. Giảm giá nhóm món | Nhóm B; cách giảm; số món tối đa được giảm mỗi đơn (tuỳ chọn) | Giờ vàng 14–16h giảm 20% mọi loại nước; đồng giá 25k cho trà sữa |
| 3. Giảm trên tổng đơn | Giảm % kèm mức giảm tối đa (tuỳ chọn), hoặc giảm số tiền; điều kiện là điều kiện đơn ở phần chung | Đơn từ 200.000đ giảm 10%, tối đa 30.000đ |
| 4. Combo giá cố định | Từ 2 ô trở lên, mỗi ô là một nhóm và số lượng; giá trọn bộ; lặp lại (có hoặc không) | 1 cơm trưa + 1 nước = 45.000đ |

**Quy tắc tính** (nằm ở server, một chỗ duy nhất):
- Khi có nhiều cách ghép, món rẻ nhất đủ điều kiện là món được ưu đãi. Ở kiểu 1 khi A trùng B, món được ưu đãi là món rẻ nhất trong mỗi nhóm N + M. Combo chỉ áp khi giá trọn bộ thấp hơn tổng giá các món trong bộ.
- Tổng giảm không vượt tạm tính, nên tổng phải trả không âm. Món tặng vẫn tính vào giới hạn 50 món mỗi đơn.
- Giảm của kiểu 1, 2 và 4 ghi vào từng dòng đơn (với combo, phần giảm chia cho các dòng trong bộ theo tỷ lệ giá). Giảm của kiểu 3 ghi ở cấp đơn.

**Người bán** có trang "Ưu đãi":
- Danh sách chiến dịch có trạng thái (đang chạy, chưa tới giờ, hết hạn, hết lượt, đã tắt), số lượt đã dùng so với giới hạn, và nút bật/tắt.
- Form tạo và sửa: chọn kiểu trước, rồi form chỉ hiện các trường của kiểu đó.
- Mọi thay đổi phát `menu.updated`.

**Khách:**
- Menu hiện các chiến dịch đang chạy ở quán đó, gồm tên và mô tả.
- Giỏ liệt kê chiến dịch. Chiến dịch đủ điều kiện có nút "Áp dụng" kèm số tiền giảm. Chiến dịch chưa đủ thì mờ, kèm câu thiếu gì ("Thêm 1 món Nước", "Đơn từ 200.000đ").
- Khách chọn tối đa một chiến dịch. Giỏ hiện tạm tính, dòng giảm và tổng phải trả.

**Đơn:**
- Lưu giá gốc từng dòng, phần giảm của từng dòng, chiến dịch đã áp (id và tên chụp lại) và `discount_total`.
- `total` là tiền khách trả, nên VietQR, doanh thu báo cáo, và hoa hồng quán và sale tự tính trên tiền sau giảm.
- Thẻ đơn người bán, trang đơn khách và tin Zalo có dòng "Ưu đãi <tên>: −25.000đ" trước dòng Tổng.

### Ràng buộc

- **Server là nguồn tính giá duy nhất.** Giỏ gọi một endpoint báo giá công khai theo token bàn: gửi giỏ lên, nhận về mọi chiến dịch đang chạy kèm trạng thái đủ hoặc chưa đủ, số tiền giảm và câu gợi ý. Giỏ gom lần gọi khoảng 300 ms sau khi đổi, không chép logic sang TypeScript.
- **Đặt đơn** gửi kèm `campaign_id`, và server tính lại trong transaction tạo đơn. Nếu chiến dịch đã tắt, hết hạn, hết lượt, hoặc đơn không còn đủ điều kiện, server trả 409 `CAMPAIGN_UNAVAILABLE`. Giỏ bỏ chọn và báo cho khách; server không âm thầm đổi tổng tiền.
- **Đếm lượt** trên các đơn đã gắn chiến dịch, trừ đơn bị từ chối, huỷ hoặc lỗi. "Mỗi ngày" tính theo giờ Asia/Saigon. Đếm và tạo đơn nằm trong cùng transaction, có khoá dòng chiến dịch, để hai đơn đồng thời không vượt giới hạn.
- **Lưu trữ:**
  - Bảng `campaigns`: các cột chung, `kind`, và `rules jsonb`. Go kiểm chặt khi ghi, giống `open_hours`.
  - Bảng `campaign_partners`.
  - Thêm vào `orders`: `campaign_id` và `campaign_name`.
  - Dòng đơn có thêm `discount`.
  - Migration chỉ thêm bảng và cột; đơn cũ có `discount_total = 0` và không đổi. Sao lưu DB tiendouong trước khi deploy.
- Món hoặc danh mục mà nhóm tham chiếu nhưng không còn tồn tại thì bị bỏ qua khi tính. Nhóm rỗng thì chiến dịch không bao giờ đủ điều kiện.
- Giữ ngân sách 120 KB JS cho route khách (`make size`) và đích chạm 44 px; copy bằng tiếng Việt; không nhắc plan hay phase trong code.

### Ngoài phạm vi

- Tích điểm hoặc cộng dồn qua nhiều đơn.
- Mã ưu đãi.
- Nhiều ưu đãi trong một đơn.
- Giới hạn lượt theo từng khách.
- Tặng món không có trong giỏ (khách vẫn phải tự thêm món được tặng vào giỏ).
- Ưu đãi theo loại nóng/lạnh hoặc dung tích riêng.
- Xem thử chiến dịch với giỏ mẫu.
- Báo cáo doanh thu và chi phí theo từng chiến dịch (danh sách chỉ hiện số lượt đã dùng).
- Nhân bản chiến dịch.

### Nghiệm thu

1. Người bán tạo được ba ưu đãi ban đầu bằng kiểu 1, giờ vàng bằng kiểu 2, "đơn từ 200k giảm 10% tối đa 30k" bằng kiểu 3, và "1 cơm + 1 nước = 45k" bằng kiểu 4, mỗi chiến dịch gán cho quán đã chọn. Quán không được gán không thấy chiến dịch.
2. Mua 2 tặng 1 với 3 trà sữa giá khác nhau: ly rẻ nhất về 0đ. Với 6 ly thì tặng 2 nếu bật lặp, tặng 1 nếu tắt lặp.
3. "Thêm 20k được nước" với 1 cơm và 1 nước 30.000đ: nước còn 20.000đ. Giỏ chỉ có nước thì chiến dịch mờ, kèm câu thiếu món.
4. Kiểu 2 giảm 20% nước chỉ hiện và chỉ áp trong khung giờ đã đặt. Ngoài khung giờ, API từ chối với 409.
5. Kiểu 3: tạm tính 190.000đ thì chưa đủ; 400.000đ thì giảm 30.000đ (chạm mức tối đa).
6. Kiểu 4: 1 cơm 35.000đ và 1 nước 25.000đ thì tổng 45.000đ, phần giảm 15.000đ chia vào hai dòng. Nếu tổng giá hai món đã thấp hơn giá combo thì combo không áp.
7. Chiến dịch giới hạn 1 lượt mỗi ngày: đơn thứ hai trong ngày nhận 409; đơn thứ nhất bị huỷ thì lượt được trả lại. Hai đơn gửi đồng thời không cùng lấy được lượt cuối.
8. Đơn đã áp chiến dịch: thẻ người bán, trang đơn và tin Zalo có dòng giảm. VietQR dùng tổng sau giảm. Khi đơn chuyển sang đã thu tiền, hoa hồng quán và sale tính trên tổng sau giảm. Đơn cũ hiện như trước.
9. Người bán tắt chiến dịch trong lúc khách đang mở giỏ: menu cập nhật qua `menu.updated`; khách gửi đơn thì nhận 409, giỏ bỏ chọn và báo cho khách.
10. Test đơn vị phủ từng kiểu quy tắc, kể cả lặp, món rẻ nhất, mức giảm tối đa, đồng giá không tăng giá, và tổng giảm không vượt tạm tính. `make test`, `make lint`, `make build`, `make size` và `make e2e` đều qua.

## Trade-offs

**Cách lưu và tính quy tắc**

| Cách | Giả định chịu lực nhất | Hỏng trước khi |
|---|---|---|
| **A. Một bảng `campaigns` có `kind` và `rules jsonb`, Go kiểm khi ghi; một bộ ghép món dùng chung cho kiểu 1, 2, 4 và một hàm cho kiểu 3 (chọn)** | Bốn kiểu dùng chung khái niệm "nhóm món" và "cách giảm", và người bán không cần ghép quy tắc tuỳ ý | Người bán muốn nối nhiều điều kiện bằng và/hoặc; khi đó phải làm một bộ dựng quy tắc thật |
| B. Mỗi kiểu một bảng chuẩn hoá (nhóm, ô combo, cách giảm thành các dòng có khoá ngoại) | Toàn vẹn tham chiếu tới món và danh mục quan trọng hơn tốc độ thêm kiểu | Thêm kiểu thứ năm phải viết migration, repository và form riêng; bốn kiểu đã cần khoảng 6–8 bảng |
| C. Bộ dựng quy tắc tổng quát (dòng điều kiện × dòng hành động, kết hợp và/hoặc) | Người bán sẵn sàng tự ghép logic | Người bán bán nước một mình khó cấu hình đúng; kiểm thử bùng nổ tổ hợp; vượt xa nhu cầu bốn kiểu đã chốt |

**Thử với một kiểu thứ năm có thật:** "đơn từ 150k tặng 1 bánh". Với A, chỉ cần thêm một `kind` dùng lại nhóm món và cách giảm "miễn phí", không cần migration. Với B, phải thêm bảng và migration. Với C, chỉ cần cấu hình, nhưng mọi chiến dịch đều mang độ phức tạp đó.

**Cái giá của A:** `rules jsonb` không có khoá ngoại tới món và danh mục. Bù lại bằng kiểm tra khi ghi và bỏ qua id không còn tồn tại khi tính. Hiện người bán không xoá được món, nên rủi ro chỉ nằm ở danh mục bị xoá.

**Cách giỏ biết số tiền giảm:** endpoint báo giá thêm một lượt gọi mạng mỗi khi giỏ đổi, đổi lại giỏ và đơn luôn cùng một con số. Nếu chép logic sang TypeScript thì giỏ không cần gọi mạng, nhưng với bốn kiểu quy tắc, rủi ro hai bản tính lệch nhau và tăng kích thước bundle của route khách là quá lớn.

Better approaches: none. Hướng chọn là bốn kiểu người dùng đã chốt, dựng trên hai thành phần dùng chung (nhóm món và cách giảm). Bằng chứng: cả bảy ví dụ trong nghiệm thu đều diễn đạt được mà không cần thêm khái niệm nào khác.

## Mặc định chọn khi brainstorm

Người dùng có thể đổi các điểm này khi duyệt.

- Khi có nhiều cách ghép, món rẻ nhất là món được ưu đãi, áp như nhau cho mọi kiểu.
- Combo chia phần giảm vào các dòng theo tỷ lệ giá.
- Tên chiến dịch là chữ hiện cho khách. Câu gợi ý "thiếu gì" do hệ thống tạo từ tên danh mục hoặc tên món của nhóm.
- Danh sách người bán hiện số lượt đã dùng; không có báo cáo riêng theo chiến dịch.

## Rủi ro

- Payload trang khách đổi. Khách đang mở trang lúc deploy phải tải lại; deploy vào giờ vắng.
- Doanh thu báo cáo đổi nghĩa thành tiền sau giảm (quyết định 2); ghi rõ trong tài liệu báo cáo.
- Endpoint báo giá công khai làm tăng số request vào API. Nó dùng chung cổng chặn và giới hạn tốc độ với trang khách hiện có; cần kiểm lúc lập plan.
- Form bốn kiểu là phần giao diện người bán lớn nhất từ trước tới nay. Nên tách phase riêng và kiểm trên điện thoại.
- Effort ước khoảng 5–6 ngày, gấp khoảng hai lần bản chỉ có một quy tắc.

## Bước tiếp

Lập plan bằng skill plan, rồi `/ak-cook`.
