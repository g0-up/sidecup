---
title: "Bán thêm đồ ăn: triển khai mã, chờ Postgres để kiểm tích hợp"
date: 2026-12-10
summary: Đồ ăn dùng loại none; trần 50 món mỗi đơn; review bắt lỗi down migration và race đổi kind
---

# Bán thêm đồ ăn: triển khai mã, chờ Postgres để kiểm tích hợp

## Đã làm

Phase 1 đến 4 của plan `261210-2118-food-products` xong về mã, phase 5 đã viết e2e `food.spec.ts` và cập nhật tài liệu. Đồ ăn là món `kind = 'food'` có đúng một loại `none` (giá và đang bán, không ml, không đá); giá riêng theo menu nằm ở `menu_items.price`. Trang khách đếm "món", trần 50 món mỗi đơn ở cả API lẫn giỏ, nút gửi ghi "Đặt món" khi giỏ có đồ ăn. Tin Zalo có `item_lines` từng dòng kèm thành tiền.

## Bài học

- Down migration xoá món phải xoá `menu_items` trước: khoá ngoại của `000007_menus` không cascade, khác `product_variants` và `product_categories`. Review mới bắt được vì test tích hợp chưa chạy.
- Quy tắc "đổi kind chỉ khi chưa có loại" cần khoá dòng món; đếm loại trong READ COMMITTED không đủ khi thêm loại chạy song song.
- Đổi trần từ 20 mỗi dòng sang 50 mỗi đơn để lại giỏ cũ trong sessionStorage có thể quá 50 món: giỏ phải chặn đặt và cho bớt từng món, không kẹp số lượng xuống khi bấm.

## Còn mở

Postgres dev không khởi động được trên máy này (AppArmor), nên test tích hợp Go, `make e2e` và diễn tập migration 000012 trên bản sao chưa chạy. Chưa deploy tiendouong.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
