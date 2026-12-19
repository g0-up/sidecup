---
title: Ẩn ô thời gian giao dự kiến ở trang Cài đặt
date: 2026-12-19
summary: Trang Cài đặt bỏ ô Thời gian giao dự kiến; eta_minutes vẫn giữ ở API và vẫn điền sẵn hộp Nhận đơn
---

# Ẩn ô thời gian giao dự kiến ở trang Cài đặt

## What happened
Người bán thấy ô "Thời gian giao dự kiến (phút)" ở trang Cài đặt là thừa, vì số phút hẹn khách giờ chốt trong hộp "Nhận đơn" của từng đơn. Ô này vẫn ghi giá trị `settings.eta_minutes`, và giá trị đó vẫn được dùng: điền sẵn ô số phút trong hộp Nhận đơn, làm số phút mặc định khi API nhận đơn không kèm `eta_minutes`, và là số phút hiện cho đơn chưa nhận hoặc đơn cũ.

## Decision
- Chỉ bỏ phần hiển thị: `settings-form.tsx` không còn ô, không validate và không gửi `eta_minutes` khi lưu. API cập nhật từng phần nên giá trị đã lưu giữ nguyên.
- API, cột DB và hộp Nhận đơn không đổi (người dùng chọn rõ "không bỏ hẳn").
- Thẻ đổi tên từ "Giao hàng và chuyển khoản" thành "Chuyển khoản" vì không còn gì về giao hàng.

## Verification
- Test mới `settings-form.test.tsx`: không có ô thời gian giao; lưu không gửi `eta_minutes`, giá trị đã lưu giữ nguyên.
- `vitest run src/features/admin-settings src/features/seller-orders`: 73/73 pass; tsc và eslint sạch.

## Next steps
- Muốn đổi số phút điền sẵn thì hiện chỉ đổi được qua `PUT /api/seller/settings` hoặc DB.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
