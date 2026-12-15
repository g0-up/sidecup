---
phase: 1
title: "API: cột mới, số phút khi nhận, Đã giao, chọn cách trả sau khi nhận"
status: completed
priority: P1
effort: "5h"
dependencies: []
---

# Phase 1: API

## Goal

API lưu tên, địa chỉ và số phút của từng đơn, tự suy ra cách thu khi đơn sang `paid`, và chỉ cho khách chọn cách trả sau khi quán nhận đơn.

## Files to Create / Modify

- Create: `apps/api/migrations/000016_order_customer_fields.up.sql`, `apps/api/migrations/000016_order_customer_fields.down.sql`
- Modify: `apps/api/internal/features/orders/model.go`
- Modify: `apps/api/internal/features/orders/dto.go`
- Modify: `apps/api/internal/features/orders/writer.go`
- Modify: `apps/api/internal/features/orders/statemachine.go`
- Modify: `apps/api/internal/features/orders/service.go`
- Modify: `apps/api/internal/features/orders/handler.go`
- Modify: `apps/api/internal/features/notifications/message.go`
- Modify tests: `orders/dto_test.go`, `orders/statemachine_test.go`, `orders/writer_test.go`, `orders/writer_integration_test.go`, `notifications/message_test.go`, `apps/api/internal/app/orders_integration_test.go`, `apps/api/internal/app/payment_choice_integration_test.go`, và mọi test khác đang gửi `payment_method` khi chuyển sang `paid`

## Tasks & Steps

1. **Migration 000016.** Thêm ba cột nullable vào `orders`: `customer_name text`, `customer_address text`, `eta_minutes integer CHECK (eta_minutes BETWEEN 1 AND 60)`. Không trigger, không function, theo quy ước của `000001`. File down xoá ba cột.
2. **Model.** Thêm `CustomerName *string`, `CustomerAddress *string`, `EtaMinutes *int` vào `Order`.
3. **Tạo đơn.** `CreateReq` thêm `Name *string` (tối đa 60 ký tự) và `Address *string` (tối đa 200 ký tự), đều `omitempty`. Service cắt khoảng trắng hai đầu; chuỗi rỗng lưu NULL. Thêm hai cột vào câu `INSERT INTO orders` trong `writer.go`.
4. **View.** `SellerView` thêm `customer_name` và `customer_address`. `PublicView` không thêm gì. Thêm một ca vào `dto_test.go` khẳng định JSON của `PublicView` không có hai khoá này.
5. **Số phút khi nhận đơn.**
   - `TransitionReq` thêm `EtaMinutes *int` với `omitempty,min=1,max=60`.
   - `TransitionOpts` thêm `EtaMinutes int`. Service trả lỗi field `eta_minutes` nếu có giá trị mà `to` khác `accepted`.
   - Khi `to = accepted` mà không có giá trị, service lấy `settings.EtaMinutes` (đã đọc trong cùng transaction) để máy người bán còn chạy bản web cũ vẫn nhận đơn được.
   - `applyTransition` set `eta_minutes` ở nhánh `StatusAccepted`; thêm `eta_minutes` vào `updatableColumns`.
   - `ToPublic` trả `EtaMinutes` của đơn, đơn nào NULL thì dùng `st.EtaMinutes`. Tên khoá JSON `eta_minutes` giữ nguyên nên web khách không vỡ.
6. **Đã giao.** Trong `transition`, bỏ `errPaymentRequired`. Khi `to = paid`, service đọc `payment_preference` của đơn trong transaction và gán `opts.PaymentMethod`: `transfer` nếu preference là `transfer`, còn lại `cash`. Giá trị `payment_method` client gửi lên bị bỏ qua. Giữ `errPaymentNotAllowed` cho các chuyển khác `paid`.
7. **Chọn cách trả sau khi nhận.** `Writer.ChoosePayment` đổi điều kiện thành `status IN ('accepted', 'delivering')`. `choiceRejection` trả 409 với thông báo rõ khi đơn còn `sent` ("Chờ quán nhận đơn rồi chọn cách trả"). Sửa lại chú thích ở `model.go`, `dto.go` và đầu `writer.go` đang mô tả luồng cũ.
8. **Tin Zalo.** Trong `customerStatusLabels`, đổi nhãn `rejected` thành "Xin lỗi quý khách, món đang tạm hết. Tiện xin phép liên hệ trực tiếp với quý khách trong 5 phút để đổi món". Cập nhật `message_test.go` và chú thích nói nhãn khớp `CUSTOMER_STATUS_LABEL` của web.

## Verification

- `cd apps/api && ak host gate -- go test ./internal/features/orders/... ./internal/features/notifications/...`
- `cd apps/api && ak host gate -- make test-integration` (hoặc target tích hợp tương ứng trong `apps/api/Makefile`)
- Các ca tích hợp phải có:
  - Tạo đơn không có `name`/`address` thành công; có thì `GET` của người bán trả đúng, `GET` công khai không có.
  - Nhận đơn với `eta_minutes: 15` thì `GET` công khai trả 15; không gửi thì trả giá trị cài đặt chung; gửi 0 hoặc 61 thì 422.
  - `delivering → paid` không gửi `payment_method`: preference `transfer` cho `transfer`, preference `cod` hoặc NULL cho `cash`.
  - Chọn cách trả khi đơn `sent` trả 409; khi `accepted` thành công.

## Risk

- Câu `INSERT` trong Writer liệt kê cột bằng tay; thiếu cột thì dữ liệu mất lặng lẽ. Ca tích hợp ở trên bắt lỗi này.
- Rollback: chạy migration down và revert commit. Ba cột đều nullable nên bản API cũ vẫn chạy được với schema mới.
