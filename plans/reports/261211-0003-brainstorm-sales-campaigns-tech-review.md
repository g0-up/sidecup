# Đánh giá kỹ thuật: chiến dịch ưu đãi

Ngày: 2026-12-11 · Đánh giá cho: `brainstorm-261210-2347-sales-campaigns.md` · Phản biện độc lập: kongming

## Kết luận

Đi tiếp, nhưng phải sửa trước khi lập plan. Hướng A (bảng `campaigns`, `rules jsonb`, Go kiểm khi ghi) vẫn đúng. Có ba chỗ phải đổi:

1. **Bỏ `kind` khỏi engine.** Engine chỉ đọc một dạng quy tắc chuẩn. Bốn kiểu chỉ còn là preset của form người bán.
2. **Thêm bất biến tiền ở DB và ở Writer.** Lưu bản chụp quy tắc vào đơn. Quyết định cách xử lý đơn 0đ.
3. **Chốt thứ tự các bước khi đặt đơn và luật ghép món tất định**, rồi viết test cho các nghịch lý.

## Mục tiêu 1: thêm chiến dịch mới mà không sửa code

**"Không sửa code" chỉ đạt được trong một từ vựng đóng.** Chiến dịch ghép từ các thành phần đã có thì không cần code. Thành phần mới thì vẫn cần code, ví dụ điều kiện theo khách, đơn đầu tiên trong ngày, hoặc cộng dồn ưu đãi. Muốn không bao giờ sửa code thì phải làm hướng C (bộ dựng quy tắc hoặc DSL), và hướng đó vẫn bị loại vì các lý do đã nêu trong brainstorm. Nên viết lại mục tiêu thành: "tổ hợp mới của các thành phần có sẵn thì không cần code".

**Hướng A như đang viết chưa đạt cả mục tiêu đã viết lại.** `kind` là một `switch` ở server, nên kiểu thứ năm vẫn phải thêm nhánh Go. Ví dụ kiểu thứ năm trong brainstorm cũng chọn sai: "đơn từ 150k tặng 1 bánh" đã làm được bằng kiểu 2 (nhóm bánh, miễn phí, tối đa 1 món) cộng điều kiện đơn ở phần chung. Các ví dụ dưới đây mới là thứ bốn kiểu cố định không diễn đạt được:

- Mua 2 cơm thì giảm 10.000đ trên tổng đơn. Điều kiện nằm ở món, phần giảm nằm ở đơn.
- Combo 1 cơm + 2 nước giảm 20%. Combo giảm theo %, không phải giá cố định.

**Dạng quy tắc chuẩn đề xuất** (lưu trong `rules jsonb`, có `version`):

- `slots[]`: danh sách ô, mỗi ô là `{group, qty}`. Có thể rỗng.
- `benefit.scope`: một trong bốn phạm vi:
  - `slot i`: món trong ô thứ i;
  - `cheapest m of set`: m món rẻ nhất trong bộ;
  - `set`: cả bộ;
  - `order`: cả đơn.
- `benefit.adjustment`: miễn phí, giảm %, giảm số tiền, đồng giá, hoặc giá trọn bộ.
- `benefit.cap`: số món tối đa được giảm hoặc số tiền giảm tối đa. Tuỳ chọn.
- `repeat`: áp lặp lại trong đơn, có hoặc không.

Cách ánh xạ bốn kiểu:

| Kiểu | `slots` | `scope` | `adjustment` |
|---|---|---|---|
| 1, A = B | `[{A, N+M}]` | `cheapest M of set` | theo cấu hình |
| 1, A ≠ B | `[{A, N}, {B, M}]` | `slot 1` | theo cấu hình |
| 2 | `[{B, 1}]`, lặp, có `cap` | `slot 0` | theo cấu hình |
| 3 | `[]` | `order` | % kèm `cap`, hoặc số tiền |
| 4 | các ô của combo | `set` | giá trọn bộ |

Không có tổ hợp nào bị cấm theo kiểu: Go kiểm một ma trận hợp lệ `scope × adjustment`, ví dụ giá trọn bộ chỉ đi với `set`. Thêm một ô vào ma trận này là sửa code, nhưng nhỏ và có test. Cột `preset` chỉ để form sửa mở đúng giao diện; engine không đọc cột này.

Cái giá: form người bán vẫn là bốn preset như brainstorm, nên UX không đổi. Muốn mở thêm tổ hợp mới cho người bán thì chỉ cần thêm preset ở frontend, hoặc làm một chế độ "tuỳ chỉnh" sau này.

## Luật ghép món phải tất định

Luật "món rẻ nhất đủ điều kiện được ưu đãi" trong brainstorm sinh ra nghịch lý: thêm món vào giỏ làm tổng tăng nhiều hơn giá món đó.

- Mua 2 tặng 1, giỏ có ba món 30k: tặng một món 30k, trả 60k. Thêm một món 10k: theo luật hiện tại món 10k được tặng, khách trả 90k. Tổng tăng 30k cho một món 10k.
- Combo "lấy món rẻ nhất" có thể trượt điều kiện "chỉ áp khi giá trọn bộ rẻ hơn tổng giá các món", trong khi một bộ đắt hơn thì đạt.

Đề xuất:

- Xếp các đơn vị món theo giá giảm dần; giá bằng nhau thì theo thứ tự dòng.
- Lấp các ô theo thứ tự khai báo. Mỗi đơn vị món chỉ vào tối đa một ô.
- Món được ưu đãi là món rẻ nhất trong **từng bộ**, không phải rẻ nhất trong cả giỏ.
- Khi `repeat` bật, giảm số bộ dần cho tới khi ghép được.
- Bảo đảm ghi trong tài liệu: "có thể áp thiếu, không bao giờ áp thừa".

Một món nằm trong nhiều danh mục sẽ khiến nhóm chồng nhau, và khi đó tìm cách ghép tối ưu trở thành bài toán gán. Luật tham lam ở trên tránh được bài toán đó.

**Luật này đổi một mặc định của người dùng.** Với kiểu 1 khi A ≠ B, ly nước đắt nhất sẽ được đồng giá 20k, thay vì ly rẻ nhất. Cần người dùng xác nhận.

## Mục tiêu 2: nhất quán dữ liệu

Các điểm đã kiểm trong code:

- `writer.go` là đường ghi duy nhất vào `orders`. `total` và `items` không đổi sau khi tạo. `Insert` đang ghi cứng `discount_total = 0`.
- `orders` có CHECK `total >= 0`. Bảng không có cột `subtotal`, và `discount_total` không có CHECK.
- Dòng đơn nằm trong `orders.items jsonb`, có sẵn `unit_price` và `line_total`.
- Máy trạng thái không có đường ra khỏi `rejected`, `cancelled` và `failed`. Vì vậy một lượt đã trả lại thì không bị tiêu lần nữa bởi đơn sống lại.
- `db.WithTx` dùng mức cô lập mặc định của PostgreSQL là READ COMMITTED.
- `payments/service.go` truyền thẳng `o.Total` vào `vietqr.Payload` và chưa xử lý riêng trường hợp 0đ.

| # | Việc | Lý do |
|---|---|---|
| 1 | Thêm cột `subtotal` (backfill `subtotal = total`). Thêm CHECK `0 <= discount_total <= subtotal` và `total = subtotal - discount_total`. | DB tự chặn mọi đơn lệch tiền, kể cả khi Go có lỗi. |
| 2 | `Writer.Insert` nhận `discount_total` và kiểm `Σ line.discount + order_discount = discount_total` trước khi ghi. | Phần giảm theo dòng nằm trong jsonb, nên DB không CHECK được. Writer là chỗ duy nhất kiểm được. |
| 3 | Lưu bản chụp quy tắc đã áp (`campaign_snapshot jsonb`), không chỉ id và tên. | Người bán sửa chiến dịch sau đó thì đơn cũ vẫn giải thích được. Cách này thay cho bảng phiên bản chiến dịch. |
| 4 | Thứ tự trong transaction đặt đơn: `SELECT … FOR UPDATE` dòng chiến dịch, tra lại `idempotency_key`, đếm lượt, tính giá, rồi insert. | Đúng dưới READ COMMITTED. Khoá này cũng chặn việc tắt hoặc sửa chiến dịch giữa chừng. Nếu không tra lại `idempotency_key` sau khi khoá, hai request trùng key gửi song song có thể khiến request thứ hai nhận 409 khi chiến dịch vừa hết lượt, thay vì nhận lại đơn đã tạo. Mỗi đơn chỉ khoá một dòng chiến dịch, nên không có deadlock. |
| 5 | Đếm lượt bằng `COUNT` trên `orders`, không dùng bảng đếm. Thêm partial index `(campaign_id, created_at)`. | Số đếm suy ra từ đơn nên không bao giờ lệch; huỷ đơn thì lượt tự được trả lại. |
| 6 | Khi có `campaign_id`, client gửi `expected_total`. Server lệch thì trả 409. | Phủ được cả trường hợp đổi giá món, đổi danh mục hoặc sửa quy tắc giữa lúc báo giá và lúc đặt. Hiện tại server âm thầm lấy giá mới, nên áp cho mọi đơn sẽ đổi hành vi đặt đơn đang có. |
| 7 | Báo giá và tạo đơn cùng gọi một hàm thuần `Evaluate(giỏ, quy tắc, now)`. | Giỏ và đơn luôn ra cùng một con số. Truyền `now` vào để test được khung giờ. |
| 8 | Giảm % làm tròn xuống đồng. Phần giảm combo chia theo tỷ lệ giá; phần dư dồn vào dòng cuối, theo thứ tự tất định. | Tổng các dòng luôn khớp đúng từng đồng. |
| 9 | Đơn 0đ: chọn cho phép (không hiện VietQR, thu tiền mặt 0đ) hoặc chặn bằng mức phải trả tối thiểu. | Kiểu 2 miễn phí hoặc kiểu 3 giảm số tiền có thể đưa `total` về 0. Cần người dùng quyết. |
| 10 | Không xoá cứng chiến dịch đã có đơn: chỉ tắt, hoặc xoá mềm. | `orders.campaign_id` luôn trỏ tới một chiến dịch còn tồn tại. |

Những thứ không cần ở quy mô này: bảng lịch sử phiên bản chiến dịch, mức cô lập SERIALIZABLE, và phân bổ phần dư kiểu largest-remainder.

`menu.updated` chỉ là gợi ý cho giỏ. Độ đúng đến từ 409 lúc đặt đơn. Lúc khung giờ bắt đầu hay kết thúc không có event nào, nên giỏ dựa vào kết quả báo giá chứ không tự suy.

## Trade-offs

| Cách | Giả định chịu lực nhất | Hỏng trước khi |
|---|---|---|
| A gốc: bốn `kind` cố định | Người bán không cần tổ hợp nào ngoài bốn kiểu | Có ưu đãi lai đầu tiên, ví dụ "mua 2 cơm giảm 10k trên đơn": phải thêm nhánh Go |
| **A sửa: một dạng quy tắc chuẩn kèm preset (chọn)** | Ưu đãi tương lai ghép được từ ô, phạm vi và cách giảm | Có điều kiện ngoài giỏ hàng (theo khách, theo lịch sử đơn) hoặc cần cộng dồn ưu đãi |
| C: DSL hoặc bộ dựng quy tắc | Người bán tự ghép logic đúng | Người bán nhỏ cấu hình sai; số tổ hợp phải test bùng nổ |

Better approaches: A sửa tốt hơn A gốc. Bằng chứng: hai ví dụ lai ở trên chạy được mà không sửa code, và engine chỉ còn một đường tính giá thay vì bốn. Chi phí chuyển: gần như bằng 0, vì chưa có dòng code nào; schema vẫn là `rules jsonb`, chỉ đổi cấu trúc bên trong.

## Câu hỏi còn mở

1. Đổi luật ghép thành "xếp giá giảm dần, món rẻ nhất trong từng bộ" không? Hệ quả: với kiểu 1 khi A ≠ B, ly đắt nhất được đồng giá.
2. Đơn 0đ: cho phép hay chặn bằng mức phải trả tối thiểu?
3. `expected_total` chỉ áp cho đơn có ưu đãi, hay cho mọi đơn? Áp cho mọi đơn sẽ đổi hành vi đặt đơn hiện tại.
4. Có chấp nhận viết lại mục tiêu 1 thành "tổ hợp mới của các thành phần có sẵn thì không cần code" không?
