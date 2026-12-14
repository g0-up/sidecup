---
phase: 2
title: "Web khách: chọn cách trả và thông tin chuyển khoản"
status: completed
priority: P1
effort: "1d"
dependencies: [1]
---

# Phase 2: Web khách: chọn cách trả và thông tin chuyển khoản

## Mục tiêu

Trang đơn của khách thay dòng "Trả tiền khi nhận nước…" bằng khối thanh toán. Khách chọn một lần, chờ quán nhận đơn, rồi thấy mã VietQR cùng các thông tin chép được.

## File

- Sửa: `apps/web/src/shared/api/orders.ts` (`payment_preference` trong `OrderBase`, `transfer_available` trong `PublicOrder`)
- Tạo: `apps/web/src/shared/api/vietqr.ts` (chuyển kiểu `VietQR` từ `features/seller-orders/api.ts` sang đây)
- Tạo: `apps/web/src/shared/lib/banks.ts` (chuyển danh sách từ `features/admin-settings/banks.ts`; sửa import ở `admin-settings`)
- Sửa: `apps/web/src/features/customer-order/api.ts` (`choosePayment`, `getOrderVietQR`)
- Tạo: `apps/web/src/features/customer-order/payment-view.ts` và `payment-view.test.ts`
- Tạo: `apps/web/src/features/customer-order/components/payment-section.tsx`
- Tạo: `apps/web/src/features/customer-order/components/transfer-details.tsx`
- Sửa: `apps/web/src/features/customer-order/page.tsx`, `page.test.tsx`
- Sửa: `apps/web/src/mocks/db.ts`, `apps/web/src/mocks/customer-handlers.ts`

## Các bước

1. **Kiểu và API.**
   - Thêm các trường theo hợp đồng trong `plan.md`.
   - `choosePayment(id, preference)` gọi `POST /api/orders/{id}/payment-preference` và trả `OrderResponse`.
   - `getOrderVietQR(id)` trả `VietQR`.
   - Khi chuyển kiểu `VietQR` và danh sách ngân hàng sang `shared`, sửa import ở `seller-orders` và `admin-settings`.
2. **`paymentView(order)`.** Trả một trong các giá trị sau:
   - `paid`: `status === "paid"`. Hiện "Đã thanh toán · Tiền mặt" hoặc "Đã thanh toán · Chuyển khoản" theo `payment_method`.
   - `refund-note`: đơn đã đóng nhưng không phải `paid`, `payment_preference === "transfer"` và `accepted_at` có giá trị, tức khách có thể đã thấy mã.
   - `none`: mọi trường hợp đơn đã đóng còn lại.
   - `cod-only`: đơn mở, chưa chọn và `!transfer_available`. Giữ đúng câu hiện nay.
   - `choose`: đơn mở, chưa chọn và `transfer_available`.
   - `cod`: đã chọn `cod`.
   - `transfer-wait`: đã chọn `transfer` và `status === "sent"`.
   - `transfer`: đã chọn `transfer` và đơn ở `accepted` hoặc `delivering`.

   Viết test dạng bảng phủ đủ các nhánh.
3. **`PaymentSection`.**
   - `choose`:
     - tiêu đề "Bạn muốn trả tiền thế nào?";
     - nhóm radio hai thẻ như mockup ("Chuyển khoản ngay" / "Trả khi nhận nước"), không chọn sẵn;
     - nút "Xác nhận" chỉ bật khi đã chọn, kèm dòng nhỏ "Chọn xong không đổi được";
     - bấm xác nhận thì gọi `choosePayment` rồi `replace(order, server_time)` như luồng huỷ;
     - gặp 409 thì `reload()`, lỗi khác hiện trong `role="alert"`.
   - `cod`: dòng "Bạn trả khi nhận nước: tiền mặt hoặc chuyển khoản".
   - `transfer-wait`: hộp thông tin "Mã chuyển khoản sẽ hiện ngay khi quán nhận đơn".
   - `transfer`: `<TransferDetails>`.
   - `refund-note`: "Nếu bạn đã chuyển khoản cho đơn này, người bán sẽ liên hệ để hoàn tiền."

   Dùng `Button`, token màu trong `shared/ui` và vùng chạm tối thiểu 44px. Nhóm radio có `role="radiogroup"` và nhãn.
4. **`TransferDetails`.**
   - `useQuery(["order", id, "vietqr", total])` gọi `getOrderVietQR`, chỉ chạy khi khối này hiện. Khi realtime đổi trạng thái sang `accepted`, khối tự xuất hiện.
   - Hiện số tiền cỡ lớn và `QRCodeSVG` từ `qrcode.react` (đã có trong dependency).
   - Các dòng: Ngân hàng, Số tài khoản, Chủ tài khoản, Số tiền, Nội dung. Tên ngân hàng tra theo `bank_bin` trong `shared/lib/banks.ts`.
   - Số tài khoản, số tiền và nội dung có nút "Chép" dùng `navigator.clipboard.writeText`. Nút đổi thành "Đã chép" khoảng 1,5 giây.
   - Nút "Lưu ảnh mã QR":
     - vẽ `QRCodeCanvas` ẩn, `toBlob` thành PNG;
     - nếu `navigator.canShare?.({ files })` thì gọi `navigator.share`;
     - nếu không thì tải file `chuyen-khoan-{code}.png`.
   - Thêm ba bước hướng dẫn ngắn như mockup.
   - Gặp `BANK_NOT_CONFIGURED` hoặc `VIETQR_NOT_READY` thì hiện "Chưa lấy được mã, vui lòng trả khi nhận nước" thay cho lỗi kỹ thuật.
5. **`page.tsx`.**
   - Xoá đoạn `<p>Trả tiền khi nhận nước…</p>` trong khối `open`.
   - Đặt `<PaymentSection order={order} onChange={replace} onConflict={reload} />` ngay dưới `<OrderItems>`. Component tự xử lý cả trường hợp đơn đã đóng.
6. **Mock.**
   - `db.ts` thêm `payment_preference: null` và `transfer_available: true`.
   - Hai handler mới trả đúng mã lỗi theo hợp đồng, để chạy dev bằng MSW giống server thật.
7. **Test trang** (`page.test.tsx`):
   - chọn chuyển khoản rồi xác nhận gửi đúng body;
   - sau khi chọn, nút chọn biến mất;
   - đơn `accepted` + `transfer` hiện số tài khoản và nút chép;
   - `transfer_available=false` thì không có nhóm radio.

## Kiểm tra

- `ak host gate -- make test-web`
- `ak host gate -- make lint` và `ak host gate -- pnpm -C apps/web typecheck`
- Chạy `make dev`, đặt một đơn, chọn chuyển khoản, nhận đơn trên bảng người bán và xem mã hiện ra mà không tải lại.

## Rủi ro

Chuyển kiểu `VietQR` và danh sách ngân hàng sang `shared` làm đổi import ở `seller-orders` và `admin-settings`. Typecheck và test của hai feature này phải qua.
