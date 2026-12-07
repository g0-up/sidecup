---
title: "Kế hoạch mẫu C: món một, hai loại lạnh/nóng"
date: 2026-12-05
summary: "Lập plan 261206-0124 cho product_variants, Bảng giá và trang khách lọc danh mục + stepper"
---

# Kế hoạch mẫu C: món một, hai loại lạnh/nóng

## What happened
- Người dùng chốt mẫu C (mockups/drink-c-category-steppers.html) sau khi xem 3 mockup A/B/C.
- Chốt thêm: giá theo menu riêng từng loại, gộp tự động các cặp group_id, Bảng giá thay danh sách món.
- Lập plan `plans/261206-0124-drink-variants-category-steppers/` (5 phase), `ak plan validate` OK.

## Decision
- Bảng `product_variants(product_id, temperature, volume_ml, price, available, has_ice)`, PK (product_id, temperature); products chỉ giữ tên, ảnh, has_sweet, sort.
- Migration 000010 gộp cặp vào món lạnh (ảnh lấy món lạnh, thiếu thì món nóng), hợp danh mục và menu; `menu_items.price` tách thành `cold_price`/`hot_price`; xoá món nóng đã gộp; đơn cũ giữ id cũ (không có FK từ JSON).
- Menu chứa món (không chứa từng loại) để thêm loại mới trên Bảng giá là khách thấy ngay.
- Order line thêm `temperature`; vắng mà món chỉ có 1 loại thì dùng loại đó (client cũ).
- Mặc định tự chọn, chờ người dùng xác nhận: món mới từ "+ Món mới" vào mọi menu; giữ enum đá none/less/normal thay vì Ít/Vừa/Nhiều của mockup; "Bỏ loại" có bước xác nhận.

## Next steps
- `/ak:cook plans/261206-0124-drink-variants-category-steppers`.
- Trước deploy tiendouong: pg_dump, diễn tập migration trên bản restore, so số món/cặp trước và sau.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
