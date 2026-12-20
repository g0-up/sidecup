---
phase: 6
title: "E2E và tài liệu"
status: completed
priority: P1
effort: "0.5d"
dependencies: [3, 4, 5]
---

# Phase 6: E2E và tài liệu

## Mục tiêu

Chứng minh luồng từ đầu đến cuối bằng Playwright và cập nhật các tài liệu là nguồn chuẩn cho API và giao diện.

## File

- Tạo `apps/web/e2e/menu-discount.spec.ts`, theo mẫu `campaigns.spec.ts` và `fixtures.ts`
- Sửa `docs/api.md`: route người bán, các trường mới của menu, quote, order và report, ý nghĩa `expected_total`
- Sửa `docs/design.md`: mẫu giá gạch ngang, banner, các dòng tiền trên giỏ
- Đọc `docs/README.md` và `docs/acceptance-p0.md`; chỉ sửa nếu hai file này liệt kê tính năng hoặc tiêu chí nghiệm thu

## Các bước

- [x] E2E `menu-discount.spec.ts`:
  1. Người bán tạo đợt "Khai trương" −5% cho quán A, đang chạy ngay.
  2. Khách quét QR của quán A: thấy banner, thấy 25.000đ gạch ngang cạnh 24.000đ.
  3. Khách thêm món, chọn voucher: giỏ hiện Giá gốc, Khai trương −5%, Ưu đãi, Tổng.
  4. Khách đặt đơn: trang đơn có dòng giảm; thẻ đơn của người bán cũng có.
  5. Tạo đợt thứ hai trùng giờ cho quán A thì thấy lỗi trùng trong form.
  6. Người bán tắt đợt giảm trong lúc giỏ của khách đang mở: menu nhận `menu.updated`, giá trở về giá gốc, tổng trên giỏ được tính lại.
- [x] `docs/api.md`:
  - `/api/seller/menu-discounts` (body, view, 422, 404);
  - GET `/api/t/{token}` thêm `menu_discount`, `variants[].list_price`, `price_changes_at`;
  - `menu.updated` mang hai trường này;
  - quote thêm `menu_discount` và `list_subtotal`;
  - order views thêm `items[].list_price` và `menu_discount`;
  - `expected_total` được so mỗi khi gửi;
  - báo cáo thêm `menu_discount_total` và `menu_discount_count`;
  - ghi rõ: mức tối thiểu 10k chỉ áp khi đơn có voucher, và giá bán làm tròn lên 500đ.
- [x] `docs/design.md`: thêm mẫu "Giá giảm" (gạch ngang muted cạnh giá bán, tag −p%), banner đợt giảm và thứ tự các dòng tiền trên giỏ.

## Kiểm chứng

- `cd apps/web && ak host gate -- pnpm playwright test e2e/menu-discount.spec.ts e2e/campaigns.spec.ts e2e/happy-path.spec.ts`
- Toàn bộ test: `cd apps/api && ak host gate -- go test ./...` và `cd apps/web && ak host gate -- pnpm test`
- So từng trường trong docs với DTO Go (`menudiscounts/dto.go`, `orders/dto.go`, `menu/service.go`, `reports/dto.go`).
- Đối chiếu đủ 8 tiêu chí nghiệm thu trong [plan.md](./plan.md#tiêu-chí-nghiệm-thu).

## Rủi ro và rollback

- E2E phụ thuộc giờ thật: tạo đợt với `starts_at` là "bây giờ trừ 1 phút" để tránh lệch đồng hồ giữa trình duyệt và API.
- Rollback: chỉ có docs và test, không ảnh hưởng runtime.
