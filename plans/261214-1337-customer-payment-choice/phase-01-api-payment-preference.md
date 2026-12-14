---
phase: 1
title: "API: lưu lựa chọn và VietQR cho khách"
status: completed
priority: P1
effort: "1d"
dependencies: []
---

# Phase 1: API: lưu lựa chọn và VietQR cho khách

## Mục tiêu

- Đơn có cột `payment_preference`, chỉ máy đã đặt đơn ghi được và chỉ ghi được một lần.
- View đơn trả cột này cùng cờ `transfer_available`.
- Khách lấy được VietQR của đơn mình khi quán đã nhận đơn.

## File

- Tạo: `apps/api/migrations/000014_payment_preference.up.sql`, `000014_payment_preference.down.sql`
- Sửa: `apps/api/internal/features/orders/model.go` (cột mới, hằng `PreferenceCOD` và `PreferenceTransfer`)
- Sửa: `apps/api/internal/features/orders/writer.go` (method mới `ChoosePayment`)
- Sửa: `apps/api/internal/features/orders/service.go` (`ChoosePayment`; `publicView` nhận settings)
- Sửa: `apps/api/internal/features/orders/dto.go` (`OrderView.PaymentPreference`, `PublicView.TransferAvailable`, `ChoosePaymentReq`)
- Sửa: `apps/api/internal/features/orders/handler.go` (route `POST /orders/:id/payment-preference`)
- Sửa: `apps/api/internal/features/payments/service.go` (`CustomerVietQR`, `RegisterCustomer`; dời `errBankNotConfigured` ra chỗ dùng chung)
- Sửa: `apps/api/internal/app/router.go` (gắn `paymentsH.RegisterCustomer(customer)`)
- Sửa test: `apps/api/internal/features/orders/writer_integration_test.go`, `dto_test.go`, `apps/api/internal/app/orders_integration_test.go`

## Các bước

1. **Migration.**
   - File up: `ALTER TABLE orders ADD COLUMN payment_preference text CHECK (payment_preference IN ('cod', 'transfer'));`. Không backfill, đơn cũ để NULL.
   - Đầu file ghi chú thích theo kiểu các migration trước: cột này là ý định của khách, không phải cách thu thật. Cách thu thật vẫn nằm ở `payment_method`.
   - File down: `ALTER TABLE orders DROP COLUMN payment_preference;`, kèm cảnh báo mất dữ liệu như 000013.
2. **Model.** Thêm `PaymentPreference *string \`gorm:"column:payment_preference"\`` vào `Order` và thêm hai hằng. Không đưa cột vào `updatableColumns`: chỉ `ChoosePayment` được ghi cột này.
3. **`Writer.ChoosePayment(ctx, tx, id, pref)`.**
   - Chạy `UPDATE orders SET payment_preference = ?, updated_at = now() WHERE id = ? AND status IN ('sent','accepted','delivering') AND payment_preference IS NULL RETURNING *`.
   - Không dòng nào đổi thì trả `ErrNotFound` để service đọc lại đơn và phân loại lỗi.
   - Câu lệnh không đụng tới đơn `paid`, nên đơn đã thu vẫn bất biến.
4. **`Service.ChoosePayment(ctx, id, clientID, pref)`.**
   - Đọc đơn. Không có đơn thì trả `ErrOrderNotFound`. `ClientID` khác thì trả `errNotOwner`, giống `Cancel`.
   - Nếu `pref == transfer` mà `!settings.BankConfigured()` thì trả 409 `BANK_NOT_CONFIGURED`. `payments` đang import `orders`, nên khai báo lỗi này trong `orders` hoặc `settings` để `payments` dùng lại mà không tạo vòng import.
   - Gọi writer trong `db.WithTx`. Nếu nhận `ErrNotFound` thì đọc lại đơn:
     - đã có lựa chọn → 409 `PAYMENT_ALREADY_CHOSEN`;
     - đơn đã đóng → `invalidTransition(o.Status)`.
   - Sau commit, publish `TypeOrderUpdated` lên `TopicSeller` (SellerView) và `TopicOrder(id)` (PublicView), giống `transition`.
5. **View.**
   - Thêm `PaymentPreference *string \`json:"payment_preference"\`` vào `OrderView` và gán trong `toView`.
   - Thêm `TransferAvailable bool \`json:"transfer_available"\`` vào `PublicView`.
   - Đổi `etaMinutes` thành hàm đọc `settings.Settings` một lần. `publicView(ctx, o, st)` lấy cả `EtaMinutes` lẫn `BankConfigured()` từ đó, để response và tin realtime vẫn dựng ở một chỗ.
   - Cập nhật mọi nơi gọi: `Create`, `GetPublic`, `transition`, `Cancel`.
6. **Handler.**
   - `RegisterCustomer` thêm `g.POST("/orders/:id/payment-preference", h.choosePayment)`.
   - Body `ChoosePaymentReq{Preference string \`json:"preference" validate:"required,oneof=cod transfer"\`}`, bind bằng helper mà `transition` đang dùng.
   - Đặt header `Cache-Control: no-store` và trả `publicResp`.
7. **VietQR cho khách.**
   - Trong `payments`, tách phần dựng payload hiện có thành hàm dùng chung.
   - Thêm `CustomerVietQR(ctx, id)`:
     - đơn không tồn tại → `ErrOrderNotFound`;
     - `payment_preference != transfer`, hoặc status không phải `accepted`/`delivering` → 409 `VIETQR_NOT_READY` ("Mã chuyển khoản hiện khi quán nhận đơn");
     - ngân hàng chưa cài → `BANK_NOT_CONFIGURED`.
   - `RegisterCustomer(g)` gắn `GET /orders/:id/vietqr` với header `Cache-Control: no-store`.
   - Router gắn handler này vào nhóm `customer`, nhóm đã có `ClientID()`.
8. **Test.**
   - Writer integration:
     - ghi lần đầu thành công;
     - ghi lần hai không đổi dòng nào;
     - đơn `paid` hoặc `rejected` không đổi dòng nào;
     - DB từ chối giá trị ngoài CHECK.
   - `dto_test.go`: `payment_preference` và `transfer_available` có trong JSON.
   - App integration, theo mẫu `orders_integration_test.go`:
     - chọn `transfer` → 200 và view có `payment_preference`;
     - chọn lại → 409 `PAYMENT_ALREADY_CHOSEN`;
     - `X-Client-Id` khác → lỗi giống khi huỷ;
     - chưa cài ngân hàng → 409 `BANK_NOT_CONFIGURED` và `transfer_available=false`;
     - đơn đã đóng → 409.
   - VietQR cho khách:
     - đơn `sent` → 409 `VIETQR_NOT_READY`;
     - `accepted` + `transfer` → 200, `payload` trùng payload từ endpoint người bán của cùng đơn;
     - `accepted` + `cod` → 409.
   - Realtime: sau khi chọn, hub nhận `order_updated` trên cả hai topic. Kiểm theo cách các test transition đang làm.

## Kiểm tra

- `ak host gate -- make test-api`
- `ak host gate -- make lint`

## Rủi ro và cách lùi

Migration chỉ thêm một cột cho phép NULL nên an toàn với dữ liệu cũ. Muốn lùi bản thì khôi phục bản sao lưu theo runbook. File down chỉ dùng ở dev.
