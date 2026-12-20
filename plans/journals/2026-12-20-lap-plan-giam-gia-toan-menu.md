---
title: Lập plan giảm giá toàn menu
date: 2026-12-20
summary: "Plan 6 phase cho đợt giảm % toàn menu theo quán và khung giờ, voucher vẫn dùng được trên giá đã giảm"
---

# Lập plan giảm giá toàn menu

## Chuyện gì đã xảy ra

Plan `plans/261220-1523-menu-discount/` được lập từ `plans/reports/brainstorm-261220-menu-discount.md` (hướng B'). Plan có 6 phase:

1. Migration 000018 và API người bán (`menudiscounts`).
2. Giá bán trên menu, báo giá và đơn.
3. Báo cáo chủ quán.
4. Web người bán.
5. Web khách và phần hiển thị đơn.
6. E2E và tài liệu.

`ak plan validate` báo hợp lệ. Plan chưa được triển khai.

## Quyết định khi lập plan

- **409 khi giá đổi:** giá đổi mà đơn không có voucher thì dùng lại `CAMPAIGN_UNAVAILABLE` với `reason: total_changed`. `customer-menu/page.tsx:200` đã tính lại giỏ cho mã này, nên web không cần thêm nhánh lỗi mới.
- **`expected_total`:** vẫn chỉ bắt buộc khi đơn có voucher, để tab web cũ đang mở không bị từ chối. Server so giá trị này mỗi khi request có gửi, và web mới luôn gửi.
- **Package `menudiscounts`:** không import `menu`. Menu sẽ import package này giống như đang làm với `campaigns`, nên package báo cho menu qua interface `MenuBroadcaster` để tránh vòng import.
- **Chặn đợt trùng giờ:** làm trong một transaction. Khoá các dòng `partners` liên quan bằng `FOR UPDATE`, sắp theo id để tránh deadlock, rồi mới kiểm trùng.
- **Làm tròn giá bán:** tính bằng số nguyên, `((list*(100-p)+49999)/50000)*500`, và không vượt giá gốc. Dòng nào không giảm được đồng nào thì không ghi `list_price`. Cả đơn không giảm được gì thì không ghi snapshot, khớp với CHECK `orders_menu_discount_check`.
- **Giá trên web:** web không tự tính giá bán. Riêng phần xem trước trong form người bán có tính lại, và được test theo cùng bảng ví dụ với test Go.

## Bước tiếp theo

Người dùng chọn một trong: triển khai bằng `/ak-cook`, validate, red-team, hoặc sửa plan. Phase 4 có thể chạy song song với phase 2 và 3.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
