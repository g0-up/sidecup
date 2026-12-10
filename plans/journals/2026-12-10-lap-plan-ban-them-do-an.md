---
title: Lập plan bán thêm đồ ăn
date: 2026-12-10
summary: "Plan 5 phase cho đồ ăn không phân biệt nóng/lạnh: products.kind, loại none, giá riêng theo menu, bỏ giới hạn số lượng"
---

# Lập plan bán thêm đồ ăn

## Chuyện gì đã xảy ra

Quán cần bán thêm đồ ăn, và đồ ăn không chia nóng/lạnh. Brainstorm đã chốt hợp đồng với người dùng, rồi lập plan tại `plans/261210-2118-food-products/`.

## Quyết định

- Chọn cách A: cột `products.kind` (drink|food, mặc định drink) và một loại `temperature = 'none'` cho đồ ăn, tái dùng `product_variants`, giá theo menu và chụp dòng đơn. Đã loại B (giá nằm trên `products`, phải lặp logic giá, menu và đơn) và C (loại "Thường" dùng chung, khiến Bảng giá rối).
- Giá riêng theo menu cho đồ ăn nằm ở `menu_items.price`; để trống thì dùng giá Bảng giá. Biểu thức COALESCE ở trang khách thêm nhánh cho `none`.
- Bỏ hẳn giới hạn 20 mỗi dòng cho mọi món, cả ở API (`MaxQtyPerLine`, `lte=20`) lẫn giỏ (`MAX_QTY`, `maxQtyAt`, `canAdd`).
- Trang khách đếm theo "món" thay cho "ly". Thẻ đơn người bán hiện giá từng dòng.
- Dòng đơn đồ ăn chụp `temperature` và `volume_ml` là nil, nên JSON `orders.items` và tin Zalo không đổi dạng.
- Migration `000012` chỉ thêm, không động vào dữ liệu cũ. Phải sao lưu DB tiendouong trước khi deploy. Tên CHECK tự sinh thì đọc từ `pg_constraint`, không đoán.

## Các phase

1. Migration, model, seed
2. API
3. Web người bán
4. Web khách
5. E2E, tài liệu, sao lưu và deploy tiendouong

## Câu hỏi còn mở

- Có giữ một mức chặn chỉ để chống tràn int64 khi số lượng không có trần không?
- Có đổi "Đặt nước" thành "Đặt món" không?
- Tin Zalo có cần giá từng dòng không?

## Bước tiếp

`/ak:cook plans/261210-2118-food-products/plan.md`

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.

## Cập nhật sau khi người dùng trả lời

- Tối đa 50 món mỗi đơn, tính cả đồ ăn lẫn đồ uống, kiểm ở cả API và giỏ. Mức này thay cho "không giới hạn" và cũng loại luôn nguy cơ tràn số.
- Giỏ có đồ ăn thì nút ghi "Đặt món"; trang đơn có đồ ăn thì ghi "Gọi thêm món".
- Tin Zalo gửi khách trước đây không liệt kê món nào, giờ ghi từng dòng kèm thành tiền. Thông tin này đi qua trường mới `item_lines`; `items_summary` giữ nguyên.
