---
title: Lập plan thanh bước đúng nhịp và bắt buộc SĐT
date: 2026-12-14
summary: Plan 4 phase sửa thanh tiến độ chậm một bước và bắt buộc SĐT ở web và API; chưa triển khai.
---

# Lập plan thanh bước đúng nhịp và bắt buộc SĐT

## What happened
Khách phản hồi hai việc. Thứ nhất, thanh 4 bước trên trang đơn chậm một nhịp: gửi đơn xong "Đã gửi" chưa tích, quán nhận xong "Quán nhận" vẫn nhấp nháy. Nguyên nhân nằm ở `apps/web/src/features/customer-order/components/status-steps.tsx:16`: `done = i < current` chỉ tích các bước trước trạng thái hiện tại. Thứ hai, khách muốn ô SĐT bắt buộc để người giao gọi được.

## Decision
- Thanh bước: `done = i <= current`, `active = i === current + 1`; `paid` tích cả bốn.
- SĐT bắt buộc ở cả web (khoá nút) và API (`422 VALIDATION`, field `phone`). Việc này đảo quyết định "không bắt buộc" của `prd.md` P0-11.
- Không migration: `orders.customer_phone` vẫn nullable vì `ClearCustomerPhone` xoá số sau 90 ngày, nên các nhánh xử lý đơn không số vẫn giữ.

## Next steps
Plan ở `plans/261214-1312-customer-order-steps-and-required-phone/`. Phase 1 (thanh bước), phase 2 (API) và phase 3 (web) độc lập nhau; phase 4 làm e2e và tài liệu. Rủi ro chính là khoảng 15 lần đặt đơn không kèm số trong `customer-menu/page.test.tsx` cùng helper `campaignOrder`; cách xử lý là thêm số mặc định, không nới điều kiện.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
