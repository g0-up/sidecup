---
phase: 2
title: "API bắt buộc SĐT"
status: completed
priority: P1
effort: "1.5h"
dependencies: []
---

# Phase 2: API bắt buộc SĐT

## Mục tiêu

`POST /api/t/{token}/orders` từ chối đơn không có số điện thoại hợp lệ với `422 VALIDATION`, field `phone`.

## Bối cảnh

- `apps/api/internal/features/orders/dto.go:136-137`: `Phone string` với tag `omitempty,max=20` và comment "Phone không bắt buộc".
- `apps/api/internal/features/orders/service.go:83-90`: `Create` chỉ kiểm định dạng khi `strings.TrimSpace(req.Phone) != ""`; rỗng thì `phone = nil`.
- Cột `orders.customer_phone` vẫn nullable và giữ nguyên (xem quyết định 3 trong `plan.md`).

## File

- Sửa: `apps/api/internal/features/orders/service.go`
- Sửa: `apps/api/internal/features/orders/dto.go` (chỉ comment)
- Sửa: `apps/api/internal/app/zalo_integration_test.go`
- Sửa: `apps/api/internal/app/campaigns_integration_test.go`
- Sửa nếu cần: các test tích hợp khác đặt đơn không kèm số (tìm bằng lệnh ở bước 4)

## Các bước

1. Trong `Service.Create`, thay khối kiểm SĐT:
   ```go
   if strings.TrimSpace(req.Phone) == "" {
       return PublicView{}, false, apperr.Field("phone", "Nhập số điện thoại để quán gọi khi mang nước tới")
   }
   p, ok := NormalizePhone(req.Phone)
   if !ok {
       return PublicView{}, false, apperr.Field("phone", "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0")
   }
   phone := &p
   ```
   Giữ kiểu `*string` cho `CustomerPhone` vì model và `ClearCustomerPhone` vẫn cần NULL. Kiểm SĐT vẫn đứng đầu `Create`, trước kiểm `expected_total`.
2. Trong `dto.go`, đổi comment trên `Phone` thành: SĐT bắt buộc, để quán gọi khách khi giao và gửi tin trạng thái qua Zalo. Giữ tag `omitempty,max=20`, vì trường hợp rỗng và chỉ khoảng trắng do service xử lý với thông báo riêng.
3. Sửa test tích hợp:
   - `TestCreateOrderWithoutPhoneSendsNoCustomerMessages` → đổi tên thành `TestCreateOrderRequiresPhone`. Với mỗi giá trị `nil` (không gửi field), `""`, `"   "`: kiểm `422`, body chứa `"phone"`, và bảng `orders` không có thêm dòng nào. Giữ case `"123"` trả `422`.
   - Hành vi "đơn không có số thì không gửi tin khách" vẫn đúng với đơn cũ đã bị xoá số. Giữ độ phủ đó trong cùng test hoặc test mới: đặt đơn có số, chạy `UPDATE orders SET customer_phone = NULL WHERE id = ?`, chuyển `sent → accepted`, kiểm outbox không có tin `customer_status`.
   - `TestPublicOrderPromisesZaloOnlyWithPhoneAndLiveLink` (khoảng dòng 183): đơn `noPhone` đặt bằng `orderBody(line(f.Tea, 1))` rồi xoá số bằng `UPDATE` như trên, để vẫn kiểm `notify_zalo=false` khi đơn không còn số.
   - `campaignOrder` trong `campaigns_integration_test.go:239`: thêm `"phone": "0901234567"` vào `body`.
4. Tìm các chỗ khác còn đặt đơn không kèm số:
   ```sh
   cd apps/api && grep -rn '"/orders"\|placeOrder(\|/orders", ' internal/app/*_test.go | grep -v 'orderBody\|"phone"'
   ```
   Chỗ nào gửi body tự dựng mà không có `phone` thì thêm số. Không sửa `orderBody`, vì nó đã có `"phone": "0901 234 567"`.
5. Đảm bảo `TestCreateOrderRejections` vẫn có case `422 phone` và thêm một case thiếu số nếu nó chưa có.

## Kiểm tra

- `cd apps/api && ak host gate -- go test -race -count=1 ./internal/features/orders/...`
- `cd apps/api && ak host gate -- make test-integration` (cần `TEST_DATABASE_URL`)
- `cd apps/api && make lint`

## Tiêu chí xong

- Đơn thiếu số, rỗng hoặc chỉ khoảng trắng nhận `422` với `details.fields.phone`; không tạo dòng `orders`, không ghi outbox.
- Đơn có số hợp lệ chạy như cũ, kể cả đơn kèm ưu đãi.
- Đơn đã bị xoá số vẫn không gửi tin khách và có `notify_zalo=false`.
- Toàn bộ test tích hợp xanh.

## Rủi ro và quay lui

Đây là thay đổi hợp đồng công khai của endpoint đặt đơn. Bản web cũ còn mở trên tab của khách sẽ nhận `422` khi bỏ trống số; lỗi hiện dưới ô SĐT nên khách tự sửa được. Quay lui bằng cách revert commit; không có thay đổi dữ liệu.
