---
phase: 4
title: "E2E và tài liệu"
status: completed
priority: P2
effort: "3h"
dependencies: [1, 2, 3]
---

# Phase 4: E2E và tài liệu

## Goal

Bộ e2e chạy xanh trên luồng mới và tài liệu mô tả đúng hành vi mới.

## Files to Create / Modify

- Modify: `apps/web/e2e/fixtures.ts`
- Modify: `apps/web/e2e/payment-choice.spec.ts`
- Modify: `apps/web/e2e/happy-path.spec.ts`
- Modify: `apps/web/e2e/reject.spec.ts`
- Modify: các spec khác có bấm "Nhận đơn", "Thu tiền mặt" hoặc "Chuyển khoản" (`order-history.spec.ts`, `sales.spec.ts`, `campaigns.spec.ts`, `realtime-fallback.spec.ts`…); tìm bằng `grep -rn "Nhận đơn\|Thu tiền mặt\|Đã nhận tiền" apps/web/e2e`
- Modify: `docs/api.md`, `docs/acceptance-p0.md`
- Modify: `docs/design.md` nếu file này có mô tả nút của bảng đơn hoặc form giỏ hàng

## Tasks & Steps

1. **Helper e2e.** Trong `fixtures.ts`, gom thao tác nhận đơn (bấm "Nhận đơn", xác nhận popup, tuỳ chọn số phút) và thao tác giao đơn (bấm "Đã giao") thành helper, rồi cho các spec dùng lại thay vì lặp lại từng bước.
2. **`happy-path.spec.ts`.** Đặt đơn có tên và địa chỉ; người bán thấy hai giá trị này trên thẻ đơn; nhận đơn với 15 phút; trang khách hiện "còn khoảng 15 phút"; "Mang ra bàn" rồi "Đã giao"; trang khách hiện đã thanh toán.
3. **`payment-choice.spec.ts`.** Khi đơn `sent` không có nhóm chọn cách trả; sau khi quán nhận thì có; chọn chuyển khoản là thấy mã VietQR ngay. Bỏ các bước kiểm tra dòng "Mã chuyển khoản sẽ hiện ngay khi quán nhận đơn". Thêm ca: khách chọn chuyển khoản, người bán bấm "Đã giao", lịch sử đơn ghi "Chuyển khoản".
4. **`reject.spec.ts`.** Kiểm tra tiêu đề và nội dung mới trên trang khách.
5. **Thêm một ca** cho nút "Xem mã QR": mở được mã và đơn vẫn ở `delivering`.
6. **Tài liệu.** Đọc từng file trước khi sửa.
   - `docs/api.md`: `POST` tạo đơn thêm `name`, `address`; lệnh chuyển trạng thái thêm `eta_minutes` khi `to=accepted` và không còn cần `payment_method` khi `to=paid`; view của người bán thêm hai trường; chọn cách trả trả 409 khi đơn `sent`; `eta_minutes` trong view công khai là số phút của đơn.
   - `docs/acceptance-p0.md`: sửa các tiêu chí về bước thu tiền (P0-8), thời gian dự kiến và lời báo từ chối cho khớp.
7. **Journal.** Ghi một mục trong `plans/journals/` theo cách các mục gần đây đang làm.

## Verification

- `cd apps/web && ak host gate -- pnpm e2e` (hoặc script Playwright trong `package.json`); toàn bộ spec xanh.
- `cd apps/api && ak host gate -- make test` và `cd apps/web && ak host gate -- pnpm test` chạy lại lần cuối.
- Đối chiếu từng tiêu chí trong `plan.md` với một ca test cụ thể.

## Risk

- Ca kiểm tra số phút giảm dần không nên chờ thật một phút. Kiểm tra bằng Vitest với đồng hồ giả ở phase 2; e2e chỉ kiểm tra giá trị ban đầu.
