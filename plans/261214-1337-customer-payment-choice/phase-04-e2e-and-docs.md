---
phase: 4
title: "E2E, tài liệu, mockup"
status: in-progress
priority: P2
effort: "0.5d"
dependencies: [2, 3]
---

# Phase 4: E2E, tài liệu, mockup

## Mục tiêu

- Một spec Playwright chứng minh luồng chạy đầu-cuối.
- Tài liệu mô tả đúng hành vi mới.
- Mockup khớp quyết định cuối.

## File

- Tạo: `apps/web/e2e/payment-choice.spec.ts`
- Sửa: `apps/web/e2e/fixtures.ts` nếu cần helper đặt hoặc xoá tài khoản ngân hàng qua `PUT /api/seller/settings`
- Sửa: `docs/api.md`:
  - mục khách: hai endpoint mới, trường `payment_preference` và `transfer_available`;
  - mục người bán: trường mới trong view;
  - mục WebSocket, nếu mục này liệt kê nguồn phát `order_updated`.
- Sửa: `docs/runbook.md`, mục cập nhật phiên bản: `000014_payment_preference` chỉ thêm một cột NULL, nhưng vẫn sao lưu trước như mọi migration.
- Sửa: `prd.md`:
  - dòng "Thanh toán online trước khi giao" ở mục ngoài phạm vi: ghi rõ vẫn không có cổng thanh toán, nhưng khách có thể tự chuyển khoản qua VietQR sau khi quán nhận đơn, và người bán xác nhận tay;
  - mục P0-7 "Trang trạng thái cho khách": thêm một ô tiêu chí cho lựa chọn cách trả, viết cùng giọng với các ô đã có, kèm ngày đổi 2026-12-14 như P0-11.
- Sửa: `docs/acceptance-p0.md`: bảng này ánh xạ từng tiêu chí sang test. Thêm một dòng cho ô mới, trỏ tới `e2e/payment-choice.spec.ts`, các test `app/` của phase 1 và `web/customer-order/payment-view.test.ts`.
- Sửa: `plans/261214-1337-customer-payment-choice/mockups/payment-choice-b.html`: bỏ công tắc "Ngay khi đặt", khoá lựa chọn sau khi xác nhận, thêm nút "Xác nhận".

## Các bước

1. **Spec chính.** Theo mẫu `happy-path.spec.ts`, dùng các fixture `customerPage`, `sellerPage`, `seller`, `table`:
   1. Cài tài khoản ngân hàng.
   2. Khách đặt đơn bằng `placeOrder` (hàm này tự điền số điện thoại bắt buộc), chọn "Chuyển khoản ngay", xác nhận và thấy dòng chờ.
   3. Thẻ của người bán hiện "Khách chọn chuyển khoản".
   4. Người bán nhận đơn. Trang khách hiện số tài khoản và nội dung đúng mã đơn mà không cần tải lại.
   5. Tải lại trang khách, nhóm chọn vẫn không còn.
   6. Người bán bấm "Mang ra bàn". Nút đầu tiên là "Chuyển khoản". Bấm nút đó rồi bấm "Đã nhận tiền".
   7. Trang khách hiện "Đã thanh toán · Chuyển khoản".
2. **Spec phụ.** Xoá tài khoản ngân hàng: trang khách không có nhóm chọn và vẫn hiện câu trả khi nhận.
3. **Tài liệu.** Viết theo giọng và cấu trúc sẵn có. Chỉ liệt kê endpoint, body và mã lỗi; không chép lại chi tiết đã có trong code.
4. **Mockup.** Sửa ba điểm nêu ở mục File để mockup là tài liệu thiết kế đúng cho lần sau.

## Kiểm tra

- `ak host gate -- pnpm -C apps/web e2e e2e/payment-choice.spec.ts`
- `ak host gate -- make test`
- Đối chiếu `docs/api.md` với handler và mã lỗi thật.
