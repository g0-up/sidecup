---
phase: 3
title: "Web người bán: Bảng giá, Chi tiết, menu, thẻ đơn"
status: completed
priority: P1
effort: "0.75d"
dependencies: [2]
---

# Phase 3: Web người bán

## Mục tiêu

Người bán tạo, định giá, bật/tắt và đặt giá theo menu cho đồ ăn; thẻ đơn hiện giá từng dòng.

## File

- Sửa: `apps/web/src/shared/lib/product-badge.ts` (thêm `export type VariantKey = Temperature | "none"` và `isTemperature(k)`; `badgeText` nhận `VariantKey` và bỏ qua `none`)
- Sửa: `apps/web/src/features/admin-products/api.ts` (`Product.kind`, `ProductInput.kind?`, `Variant.temperature: VariantKey`, `VariantInput.volume_ml` tuỳ chọn, các hàm loại nhận `VariantKey`)
- Sửa: `apps/web/src/features/admin-products/components/{new-product-row.tsx,price-row.tsx,variant-cell.tsx,variant-sheet.tsx,product-form.tsx}`
- Sửa: `apps/web/src/features/admin-products/page.tsx`, `hooks/use-variant-availability.ts` nếu kiểu yêu cầu
- Sửa: `apps/web/src/features/admin-menus/{api.ts,pages/detail.tsx}`
- Sửa: `apps/web/src/features/seller-orders/components/order-card.tsx`
- Sửa: `apps/web/src/mocks/{db.ts,admin-handlers.ts,seller-handlers.ts}` (phần người bán)
- Sửa test: `apps/web/src/features/admin-products/page.test.tsx`, `apps/web/src/features/admin-menus/pages/detail.test.tsx`, `apps/web/src/features/seller-orders/pages/board.test.tsx`

## Các bước

- [x] **"+ Món mới"** (`new-product-row.tsx`): thêm lựa chọn hai nút Đồ uống/Đồ ăn (mặc định Đồ uống, đích chạm ≥ 44 px, kiểu chọn navy như ô Độ ngọt theo `docs/design.md`). Gửi `kind` khi tạo. Toast: đồ uống giữ "Chạm ô ❄️ hoặc 🔥 để thêm loại.", đồ ăn "Chạm ô giá để nhập giá.".
- [x] **Dòng Bảng giá** (`price-row.tsx`): `product.kind === "food"` thì một ô `VariantCell` loại `none` chiếm cả hàng thay cho lưới ❄️/🔥. Món vừa tạo focus vào ô đầu tiên (đổi tên prop `focusCold` thành `focusFirst`). Gợi ý khi chưa có loại: đồ ăn "Chưa có giá nên khách chưa thấy món này.".
- [x] **Ô giá** (`variant-cell.tsx`): loại `none` dùng tông trung tính (viền `border-border`, nền `bg-background`, chữ `text-foreground`), không biểu tượng, không ml; ô trống ghi "+ Thêm giá"; nhãn đọc màn hình "Sửa giá Bánh mì", "Bánh mì: đang bán". Đồ uống không đổi.
- [x] **Sheet** (`variant-sheet.tsx`): loại `none` chỉ có Giá, Lưu và "Bỏ giá" (xác nhận trong sheet như "Bỏ loại"); không gửi `volume_ml`, `has_ice`. Tiêu đề "Giá Bánh mì".
- [x] **Chi tiết** (`product-form.tsx`): thêm chọn Đồ uống/Đồ ăn, bị khoá khi món có loại, kèm dòng giải thích "Bỏ hết loại trên Bảng giá để đổi."; hiện lỗi `fields.kind` từ API. Ẩn Độ ngọt khi chọn Đồ ăn và gửi `has_sweet: false`.
- [x] **Menu** (`admin-menus`): `MenuItemInput.price`; `PRICE_FIELD` thêm `none: "price"`; dòng đồ ăn hiện một ô "Giá riêng" thay hai ô lạnh/nóng; món mới thêm vào menu gửi `{cold_price: null, hot_price: null, price: null}`.
- [x] **Thẻ đơn** (`order-card.tsx`): mỗi dòng hiện "1 × Bánh mì" bên trái và `formatVND(it.line_total)` canh phải (`tabular-nums`), giữ phần tuỳ chọn "— Lạnh · 500ml · Ít ngọt" như cũ.
- [x] **Mock MSW**: món mẫu có `kind`; handler người bán nhận `kind`, loại `none`, luật khớp kind và trường `price` của menu, để `VITE_USE_MOCK=1` chạy được.
- [x] **Test vitest**:
  - Bảng giá: tạo "Bánh mì" kiểu Đồ ăn gửi `kind: "food"`; dòng đồ ăn có một ô; nhập giá gửi `PUT .../variants/none` không có `volume_ml`; công tắc gửi `PATCH .../none/availability`.
  - Chi tiết: chọn Đồ ăn bị khoá khi có loại; Độ ngọt ẩn với đồ ăn.
  - Menu: dòng đồ ăn gửi `price`.
  - Thẻ đơn: hiện giá từng dòng.

## Kiểm chứng

- `cd apps/web && pnpm vitest run src/features/admin-products src/features/admin-menus src/features/seller-orders`
- `make lint`
- Xem tay `/seller/products` với `VITE_USE_MOCK=1` ở 360 px và màn rộng.

## Rủi ro

- `TEMP_COLOR`, `TEMP_ICON`, `CELL_TONE` đang tra theo `Temperature`: mọi chỗ nhận `VariantKey` phải rẽ nhánh `none` trước khi tra, để TypeScript bắt chỗ sót (`isTemperature`).
