---
phase: 5
title: "E2E, tài liệu, sao lưu và deploy tiendouong"
status: completed
priority: P1
effort: "0.5d"
dependencies: [1, 2, 3, 4]
---

# Phase 5: E2E, tài liệu, sao lưu và deploy

## Mục tiêu

Chứng minh các tiêu chí nghiệm thu bằng E2E, cập nhật tài liệu và đưa lên tiendouong an toàn.

## File

- Tạo: `apps/web/e2e/food.spec.ts`
- Sửa: `apps/web/e2e/fixtures.ts` (regex thanh giỏ `ly` → `món`), các spec dùng helper đó
- Sửa: `docs/acceptance-p0.md` dòng 40 (đổi "1..20 ly mỗi dòng" thành "tối đa 50 món mỗi đơn", đổi tên test `TestMergeLinesQtyLimitAppliesAfterMerge` theo test mới, thêm một dòng cho đồ ăn); `docs/README.md` nếu số món seed đổi
- Ghi: nhật ký deploy trong `plans/261210-2118-food-products/` (theo cách các plan trước ghi deploy tiendouong)

## Các bước

- [x] `food.spec.ts` (Chromium và WebKit):
  - Người bán tạo "Bánh mì E2E" kiểu Đồ ăn từ "+ Món mới", nhập giá 30.000. Trang khách đang mở hiện dòng không ❄️/🔥 mà không tải lại.
  - Khách thêm 1 Bánh mì và 1 Cà phê sữa lạnh; nút giỏ ghi "Đặt món"; đặt. Thẻ đơn người bán hiện "1 × Bánh mì E2E" với 30.000đ và dòng cà phê với "Lạnh · 500ml" và giá; trang đơn khách hiện giá từng dòng; tổng đúng.
  - Giá riêng 28.000 cho đồ ăn ở menu của quán test: khách thấy 28.000; xoá giá riêng thì về 30.000.
  - Chuyển đồ ăn sang Hết: khách thấy gạch chữ, không có nút +.
  - Đặt 25 món một dòng thành công. Giỏ tổng 50 món thì nút + bị khoá và có dòng "Tối đa 50 món mỗi đơn".
- [x] Cập nhật spec cũ kiểm "ly" hoặc giới hạn 20.
- [x] Chạy đủ cổng: `make test`, `make lint`, `make build`, `make size`, `make e2e`.
- [x] **Sao lưu và diễn tập** theo `docs/runbook.md`:
  - Sao lưu DB tiendouong.
  - Khôi phục bản sao, đọc tên CHECK thật của `product_variants.temperature` trong `pg_constraint`, chạy `migrate up` của `000012` trên bản sao, kiểm mọi món là `drink` và số loại, giá không đổi.
- [x] **Deploy tiendouong** (hỏi người dùng xác nhận trước khi chạy): deploy API và web cùng lần, ngoài giờ cao điểm. Sau deploy kiểm `GET /api/t/<token>` và một đơn thử có đồ ăn (nếu bàn thử có SĐT nhận Zalo thì xem tin có từng dòng kèm giá), rồi huỷ đơn thử.
- [x] Ghi nhật ký deploy và cách rollback (image trước, `migrate down 1` từ bản sao lưu) vào thư mục plan.

## Kiểm chứng

- Toàn bộ cổng ở trên qua.
- Tiêu chí 6 trong `plan.md` kiểm trên tiendouong sau deploy: món cũ vẫn là đồ uống, giá không đổi, đơn cũ hiện như trước.

## Rủi ro

- Trang khách mở trước khi deploy phải tải lại để thấy đồ ăn (xem Rủi ro trong `plan.md`).
- Deploy và thao tác trên DB thật là việc ra ngoài: chỉ làm khi người dùng xác nhận.
