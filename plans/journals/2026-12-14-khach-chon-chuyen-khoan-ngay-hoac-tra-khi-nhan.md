---
title: Khách chọn chuyển khoản ngay hoặc trả khi nhận
date: 2026-12-14
summary: "Làm đủ 4 phase của tính năng chọn cách trả; test web và Go qua, test tích hợp và e2e chưa chạy được vì AppArmor chặn Postgres"
---

# Khách chọn chuyển khoản ngay hoặc trả khi nhận

## Đã làm
- API: cột `orders.payment_preference` (migration 000014), `POST /api/orders/{id}/payment-preference` (chọn một lần, chỉ máy đặt đơn, đơn còn mở), `GET /api/orders/{id}/vietqr` (chỉ khi đã chọn chuyển khoản và đơn accepted/delivering). Lỗi `BANK_NOT_CONFIGURED` chuyển sang gói `settings` để tránh vòng import payments ↔ orders.
- Web khách: khối chọn cách trả có nút Xác nhận, thông tin chuyển khoản kèm QR, nút chép và lưu ảnh mã (share file hoặc tải về).
- Web người bán: nhãn "Khách chọn chuyển khoản" trên thẻ, "Chuyển khoản" là nút chính ở bước mang ra, mô tả hộp thoại VietQR riêng.
- E2E `payment-choice.spec.ts`, tài liệu api/runbook/prd/acceptance, mockup đã sửa theo quyết định cuối.

## Review tìm ra
- Một lần chọn và một lần chuyển trạng thái giờ có thể cùng ghi một đơn; `updated_at = now()` là giờ bắt đầu transaction nên có thể lùi, làm bảng đơn bỏ qua bản mới. Sửa bằng `GREATEST(now(), updated_at + 1µs)` cho mọi lần ghi qua Writer.
- Phản hồi POST về muộn đè tin realtime "quán đã nhận", QR không hiện. Thêm chặn theo `updated_at` cho `replace`; test chứng minh thất bại khi bỏ chặn.
- Link "Xem đơn" trong tin Zalo mở trên trình duyệt khác máy đặt sẽ gặp 403; giờ bỏ nhóm chọn và nhắc trả khi nhận.

## Còn mở
- Test tích hợp Go và e2e đã viết, biên dịch được nhưng chưa chạy: AppArmor của máy chặn tín hiệu tới Postgres trong Docker (ảnh hưởng cả container production).
- Volume dev `sidecup_pgdata` cần phục hồi.
- Chưa kiểm tay: quét mã bằng app ngân hàng thật, lưu ảnh trên Zalo webview/iOS.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
