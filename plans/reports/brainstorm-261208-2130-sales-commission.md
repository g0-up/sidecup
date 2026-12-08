# Brainstorm: đối tượng Sale nhận hoa hồng

*Ngày 08/12/2026. Đầu vào cho bước lập kế hoạch.*

## Kết quả mong muốn

Chủ cửa hàng (tài khoản người bán đang đăng nhập) quản lý được danh sách sale. Mỗi sale có tên và kỳ trả (tuần hoặc tháng). Mỗi quán được gán cho tối đa một sale; một sale phụ trách một hoặc nhiều quán. Tỷ lệ hoa hồng của sale đặt riêng cho từng quán mà sale phụ trách, độc lập với tỷ lệ của quán. Khi đơn của quán chuyển sang `paid`, hệ thống chốt hoa hồng của sale trên đơn đó, độc lập và cộng thêm với hoa hồng của quán. Chủ cửa hàng xem báo cáo hoa hồng theo sale (kèm chi tiết từng quán của sale đó) và ghi điều chỉnh cộng/trừ cho sale như đang làm với quán. Sale không có tài khoản và không đăng nhập vào hệ thống.

## Quyết định đã chốt với người dùng

| Câu hỏi | Quyết định |
|---|---|
| Quan hệ tỷ lệ sale và quán | Hai tỷ lệ độc lập, chủ cửa hàng tự đặt từng tỷ lệ |
| Cách tính | Cộng thêm: hoa hồng sale = tỷ lệ sale × tổng tiền đơn đã thu, không trừ vào phần của quán |
| Kỳ báo cáo | Sale có kỳ trả tuần/tháng riêng, lọc được "kỳ này / kỳ trước" hoặc khoảng ngày |
| Điều chỉnh | Cần: ghi điều chỉnh cho sale, hiện trong báo cáo sale |
| Tỷ lệ sale đặt ở đâu | Riêng cho từng cặp sale–quán, chủ cửa hàng tự đặt. Vì mỗi quán có tối đa một sale, tỷ lệ này lưu trên quán (`partners.sale_commission_rate`) |
| Bật/tắt | Quán đang gán cho một sale còn hoạt động thì không tắt được. Phải tắt sale trước (hoặc gỡ sale khỏi quán), rồi mới tắt quán |

## Hiện trạng (bằng chứng)

- `partners.commission_rate numeric(5,4)` và `payout_period`; validate 0–1, tối đa 4 chữ số thập phân (`apps/api/internal/features/partners/service.go:127`).
- Lúc `paid`, `PaidInputs` đọc `p.commission_rate` trong cùng transaction rồi ghi cứng `orders.commission_rate` và `commission_amount` (`orders/repository.go:105`, `orders/statemachine.go:50`).
- Báo cáo chỉ SUM cột đã ghi cứng, không tính lại từ tỷ lệ (`reports/repository.go:12`). Kỳ "current/previous" phân giải theo `payout_period` của từng quán (`reports/service.go`).
- `adjustments (partner_id NOT NULL, order_id NULL, amount, reason, created_by)`; hiện trong báo cáo và có form ghi điều chỉnh ở trang Báo cáo.
- Migration gần nhất là `000010_product_variants`; migration mới sẽ là `000011`.

## Hướng làm đề xuất

**Dữ liệu (migration `000011_sales`)**

- Bảng `sales (id, name, payout_period week|month, active, created_at)`, tên duy nhất không phân biệt hoa thường để dễ nhận biết.
- `partners.sale_id uuid NULL REFERENCES sales` và `partners.sale_commission_rate numeric(5,4) NULL`, có `CHECK ((sale_id IS NULL) = (sale_commission_rate IS NULL))`: gán sale thì bắt buộc có tỷ lệ.
- `orders.sale_id`, `orders.sale_commission_rate`, `orders.sale_commission_amount` (NULL khi quán không có sale hoặc sale đang tắt), ghi cứng lúc `paid` cùng chỗ với hoa hồng quán.
- `adjustments.sale_id uuid NULL`; `partner_id` thành nullable, thêm `CHECK (num_nonnulls(partner_id, sale_id) = 1)`. Mỗi bản ghi điều chỉnh thuộc đúng một quán hoặc một sale.

**API**

- `/admin/sales`: liệt kê (kèm các quán đang gán và tỷ lệ của từng quán), tạo, sửa (tên, kỳ trả, bật/tắt). Không xoá cứng, giống quán. Tắt sale luôn được phép.
- Tạo/sửa quán nhận thêm `sale_id` và `sale_commission_rate` (cùng bỏ trống hoặc cùng có). Chỉ gán được sale đang hoạt động. Tỷ lệ dùng cùng luật validate với tỷ lệ quán.
- Tắt quán (`active=false`) bị từ chối khi quán còn gán một sale đang hoạt động, kèm thông báo tiếng Việt chỉ rõ tên sale.
- `PaidInputs` đọc thêm `p.sale_id` và `p.sale_commission_rate`, chỉ khi sale đang hoạt động; `applyTransition` ghi ba cột sale.
- `GET /reports/sale-commission?sale_id&period|from,to`: mỗi sale một dòng (số đơn thu tiền, doanh thu, hoa hồng, điều chỉnh, phải trả) kèm chi tiết theo quán. Kỳ phân giải theo `payout_period` của sale.
- Điều chỉnh: `POST /adjustments` nhận `partner_id` hoặc `sale_id`; nếu có mã đơn thì đơn phải thuộc sale đó (theo `orders.sale_id`).

**Web**

- Mục điều hướng mới "Sale": danh sách và hộp thoại tạo/sửa.
- Form quán: thêm ô chọn sale và ô "% cho sale" (hiện khi đã chọn sale). Công tắc tắt quán báo lý do khi bị chặn.
- Trang Báo cáo, tab Hoa hồng: chọn xem "Theo quán" hoặc "Theo sale". Bảng sale mở ra chi tiết từng quán. Form điều chỉnh chọn được đối tượng là quán hoặc sale.

## Trade-offs

| Cách | Giả định chính | Hỏng đầu tiên khi |
|---|---|---|
| **Chốt trên đơn lúc `paid` (đề xuất)** | Đổi tỷ lệ hoặc gán lại quán chỉ có hiệu lực cho đơn thu tiền về sau | Cần tính lại hoa hồng sale cho đơn cũ: phải làm bằng điều chỉnh, không có nút "tính lại" |
| Tính lúc xem báo cáo qua `partners.sale_id` hiện tại | Không bao giờ đổi tỷ lệ hay chuyển quán sang sale khác | Ngay lần đầu chuyển quán sang sale khác hoặc đổi %: số kỳ cũ thay đổi, trái nguyên tắc PRD "đơn lưu tỷ lệ tại thời điểm thu tiền" |

Với điều chỉnh: thêm `sale_id` vào bảng `adjustments` tái dùng được form, danh sách và luật mã đơn sẵn có. Tách bảng `sale_adjustments` riêng thì không phải đổi `partner_id` thành nullable, nhưng phải nhân đôi repository, handler và UI. Đề xuất mở rộng bảng có sẵn; truy vấn `listAdjustments` đổi `JOIN partners` thành `LEFT JOIN` và thêm `LEFT JOIN sales`.

Better approaches: không có. Hướng đề xuất chính là hướng người dùng yêu cầu, và nó khớp nguyên tắc chốt số liệu lúc `paid` đã có trong `orders/statemachine.go`.

## Ràng buộc

- Không sửa hoa hồng quán hay số liệu đơn `paid` đã có. Đơn đã thu tiền trước khi có tính năng này không có hoa hồng sale; nếu cần thì ghi điều chỉnh.
- Sao lưu cơ sở dữ liệu trước khi chạy migration ở homelab.
- Sale không có tài khoản, không có route đăng nhập, không thấy được dữ liệu nào.
- Tỷ lệ sale dùng cùng ràng buộc với quán: 0–1, tối đa 4 chữ số thập phân.

## Ngoài phạm vi

- Tài khoản, cổng xem hoặc thông báo Zalo cho sale.
- Bản text xuất báo cáo gửi cho sale (có thể làm sau, tương tự xuất cho quán).
- Tính lại hoặc gán ngược hoa hồng sale cho đơn đã `paid` trước đó.
- Thanh toán, đánh dấu đã trả tiền cho sale.
- Nhiều sale cùng chia một quán.

## Tiêu chí nghiệm thu

1. Chủ cửa hàng tạo, sửa, tắt được sale (tên, kỳ trả); tên trùng (không phân biệt hoa thường) bị từ chối với thông báo tiếng Việt.
2. Gán và bỏ gán sale cho quán trong form quán, kèm % riêng cho sale ở quán đó; cùng một sale có thể có % khác nhau ở các quán khác nhau.
3. Tắt quán đang gán cho sale còn hoạt động bị từ chối; sau khi tắt sale (hoặc gỡ sale khỏi quán) thì tắt quán được.
4. Đơn của quán có sale đang hoạt động chuyển sang `paid` thì có `sale_id`, `sale_commission_rate`, `sale_commission_amount` (làm tròn như hoa hồng quán); quán không có sale hoặc sale đã tắt thì ba cột NULL. Hoa hồng quán không đổi.
5. Đổi % cho sale ở quán hoặc chuyển quán sang sale khác không làm thay đổi số liệu của đơn đã `paid` (có test tích hợp).
6. Báo cáo theo sale đúng theo kỳ tuần/tháng của sale và theo khoảng ngày, có chi tiết từng quán (kèm % tại quán); tổng khớp tổng `sale_commission_amount` cộng điều chỉnh.
7. Ghi điều chỉnh cho sale; mã đơn không thuộc sale đó bị từ chối; điều chỉnh của quán vẫn chạy như cũ.
8. `make test`, lint, typecheck, build và e2e hiện có đều qua; có test mới cho các điểm trên.

## Giả định cần người dùng biết

- Sale đã tắt không nhận hoa hồng cho đơn thu tiền sau thời điểm tắt; quán vẫn giữ liên kết với sale để hiển thị lịch sử cho tới khi chủ cửa hàng gỡ.
