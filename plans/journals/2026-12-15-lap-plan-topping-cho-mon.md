---
title: Lập plan topping cho món
date: 2026-12-15
summary: "Plan 5 phase cho topping dùng chung gắn vào từng món; đã qua red-team (14 điểm) và 3 câu hỏi kiểm duyệt, chưa viết code."
---

# Lập plan topping cho món

## What happened

Phiên này chỉ lập plan ở `plans/261215-0934-product-toppings/` (plan.md và 5 file phase); chưa có dòng code nào được viết.

Người bán cần topping cho đồ uống và đồ ăn (14 topping, có cái 0đ), bật/tắt, lưu trữ, có ảnh; khách chọn topping kèm số lượng ngay khi bấm `+` ở món.

Red-team chạy ba người phản biện trên bản nháp, gộp lại còn 14 điểm (0 Critical, 5 High, 9 Medium): nhận 11, nhận một phần 1, người dùng quyết 1, bác 1. Những điểm đổi plan nhiều nhất:

- 409 `TOPPING_UNAVAILABLE` chỉ trả `topping_ids` thì web sẽ bỏ topping ở cả món vẫn bán được nó. Thêm `items[{product_id, temperature, topping_id}]` và bỏ theo cặp.
- Nhãn "×2" không nói là mỗi món hay cả dòng, và dấu phẩy giữa các topping lẫn với dấu phẩy của `Summary()`. Đổi sang `[mỗi món: Trân châu đen ×2 + Nha đam]`.
- `TestMigrateRoundTrip` ghi cứng version 16, và `make migrate-down` lùi toàn bộ migration nên không được chạy trên DB dev.
- Rollback thiếu bước gắn nhãn image đang chạy; lùi code làm đơn đang làm mất dòng topping trên thẻ đơn.
- `checkMoney` của `orders.Writer` chưa chặn trường hợp giảm lấn sang tiền topping.

## Decision

- Thư viện topping dùng chung (bảng `toppings`) và bảng nối `product_toppings`. Bật/tắt và lưu trữ nằm trên topping nên có hiệu lực ở mọi món đang gắn. Người bán tự nhập topping qua giao diện, không seed.
- Ưu đãi chỉ tính trên giá món: `UnitPrice` giữ là giá món, `LineTotal = (UnitPrice + Σ giá topping × số lượng) × Qty`. Engine ưu đãi không đổi.
- Số lượng topping tính cho mỗi món của dòng, tối đa 10 (người dùng chốt).
- Không thêm lời giải thích "ưu đãi chỉ tính trên tiền món" ở giỏ (người dùng chốt, chấp nhận khách có thể hỏi lại quầy).
- Topping bị tắt khi đang nằm trong giỏ: giỏ tự bỏ và báo khách một dòng toast (người dùng chốt).
- Khoá gộp dòng sắp theo mã topping ở cả API và web, không theo thứ tự menu.
- Bác đề xuất dùng một file fixture JSON chung cho test Go và TS: thêm hạ tầng cho một bảng test; thay bằng các ca test soi gương có comment trỏ sang nhau.
- Bác điểm "đổi giá topping không báo giá lại": hành vi có sẵn với giá món, bước đặt đã trả 409 `total_changed` và web báo giá lại.

## Verification

- `ak plan validate plans/261215-0934-product-toppings` trả hợp lệ sau khi sửa xong sáu file.
- Rà chéo sáu file theo các tên và câu cũ (`itemToppings`, `seller-handlers`, "×2, Nha đam", "không hiện thông báo"): không còn chỗ sót.
- Red-team kiểm 142 khẳng định trên code: 126 đúng, 11 sai (đã sửa trong plan), 5 chưa kiểm được vì cần code chạy thật, trong đó có kích thước chunk khách sau khi thêm bảng chọn.
- Chưa chạy test, build hay lint nào vì phiên này không đổi code.

## Next steps

- Người dùng chọn bước tiếp: triển khai bằng `/ak-cook` hoặc sửa thêm plan.
- Ba câu hỏi không chặn việc làm còn trong plan: thứ tự topping theo cột `sort`, mức trả tối thiểu 10.000đ tính trên tiền món, gắn topping cho nhiều món cùng lúc.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
