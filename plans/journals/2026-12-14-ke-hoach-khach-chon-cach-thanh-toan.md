---
title: Kế hoạch khách chọn cách thanh toán
date: 2026-12-14
summary: Lập plan 4 phase cho lựa chọn chuyển khoản ngay hoặc trả khi nhận trên trang đơn của khách
---

# Kế hoạch khách chọn cách thanh toán

## Chuyện đã làm
- Brainstorm ba phương án và chọn B: khách chọn cách trả ngay trên trang đơn, sau khi đã đặt.
- Làm mockup tương tác `plans/261214-1337-customer-payment-choice/mockups/payment-choice-b.html`. Payload VietQR viết bằng JS cho kết quả trùng từng ký tự với `vietqr.Payload` bên Go.
- Tạo worktree `feat/customer-payment-choice` từ `master` và viết plan gồm bốn phase: API kèm migration 000014, web khách, web người bán, e2e kèm tài liệu.

## Quyết định
- Mã QR chỉ hiện khi đơn ở `accepted` hoặc `delivering`, và server chặn bằng lỗi `VIETQR_NOT_READY`.
- Khách chỉ chọn được một lần. Lệnh ghi có điều kiện `payment_preference IS NULL`; gọi lần hai trả 409 `PAYMENT_ALREADY_CHOSEN`.
- Cột `payment_preference` mới tách riêng khỏi `payment_method`. Cột mới ghi ý định của khách, còn `payment_method` vẫn là cách người bán thực thu.

## Bước tiếp theo
- Chạy `/ak-cook` theo plan.
- Rủi ro xung đột với nhánh `feat/order-steps-and-required-phone` ở `customer-order/page.tsx` và `docs/api.md`.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
