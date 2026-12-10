---
phase: 4
title: "Web khách: dòng đồ ăn, giỏ, \"món\", tối đa 50 món, \"Đặt món\""
status: completed
priority: P1
effort: "0.75d"
dependencies: [2, 3]
---

# Phase 4: Web khách

## Mục tiêu

Khách thấy và đặt đồ ăn cùng đồ uống, trang khách đếm theo "món", giỏ chặn ở 50 món mỗi đơn và ghi "Đặt món" khi có đồ ăn.

## File

- Sửa: `apps/web/src/features/customer-menu/api.ts` (`MenuVariant.temperature: VariantKey`)
- Sửa: `apps/web/src/features/customer-menu/components/{variant-row.tsx,product-card.tsx,cart-sheet.tsx,cart-bar.tsx,qty-stepper.tsx}`
- Sửa: `apps/web/src/features/customer-menu/{cart.ts,page.tsx,search.ts,submit.ts}`
- Sửa: `apps/web/src/features/customer-order/page.tsx` (`ReorderLink`) và test cạnh nó
- Sửa: `apps/web/src/shared/api/orders.ts` nếu `itemOptions` cần nhận dòng đồ ăn (dòng đơn vẫn `temperature?: Temperature | null`)
- Sửa: `apps/web/src/mocks/customer-handlers.ts`, phần khách của `apps/web/src/mocks/db.ts`
- Sửa test: `apps/web/src/features/customer-menu/{page.test.tsx,cart.test.ts,search.test.ts,submit.test.ts}`
- Sửa: `docs/design.md` (màu dòng đồ ăn, chữ "món" trong lời báo)

## Các bước

- [x] **Dòng đồ ăn** (`variant-row.tsx`): loại `none` dùng tông trung tính (nền `bg-secondary`, chữ `text-primary`, nút + nền `bg-primary` chữ trắng, nút − viền `border-primary`), không biểu tượng, không nhãn Lạnh/Nóng; giá đứng bên trái, stepper bên phải. Nhãn đọc màn hình "Thêm 1 Bánh mì", "Bớt 1 Bánh mì". Kiểm tương phản ≥ 4.5:1. Trạng thái Hết giữ như đồ uống (gạch chữ, "Hết", không nút +).
- [x] **Tối đa 50 món mỗi đơn** (`cart.ts`, `qty-stepper.tsx`, `cart-sheet.tsx`, `page.tsx`, `product-card.tsx`, `variant-row.tsx`):
  - Đổi `MAX_QTY = 20` (mỗi dòng) thành `MAX_ITEMS_PER_ORDER = 50` (tổng giỏ), cùng số với API.
  - `canAdd(cart)`: tổng `qty` < 50. `maxQtyAt(cart, i)` = `50 − (tổng − qty dòng i)`, nên stepper và ô số của một dòng không đẩy tổng vượt 50.
  - Gộp dòng khi đổi ngọt/đá không làm tổng đổi, nên không cần chặn thêm; bỏ phần chặn 20 khi gộp.
  - Tổng đạt 50: mọi nút + trên thẻ món và trong giỏ bị khoá; giỏ hiện một dòng "Tối đa 50 món mỗi đơn. Đặt đơn này rồi gọi thêm." (`role="status"`).
  - Sửa chú thích nhắc "20 ly".
- [x] **"ly" → "món"** trên trang khách: thanh giỏ "Xem giỏ · 3 món", stepper "Thêm một món"/"Bớt một món", "Số món …", "Tách 1 món để chọn khác", lời báo "giỏ có N món".
- [x] **"Đặt món" khi có đồ ăn:**
  - Thêm một hàm nhỏ trong `cart.ts`, ví dụ `orderVerb(cart)`: giỏ có dòng `temperature === "none"` thì "Đặt món", không thì "Đặt nước".
  - Dùng cho nút gửi và mô tả giỏ ("Kiểm tra món rồi bấm Đặt món") trong `cart-sheet.tsx`, và câu báo mất kết nối trong `page.tsx` ("Bấm Đặt món lần nữa…").
  - `customer-order/page.tsx` `ReorderLink`: đơn có dòng không có `temperature` thì "Gọi thêm món", không thì "Gọi thêm nước".
- [x] **Toast và lời báo** (`page.tsx`): `detail(v)` trả chuỗi rỗng khi `badgeText` rỗng, để đồ ăn ra "Đã thêm 1 Bánh mì".
- [x] **Giỏ** (`cart-sheet.tsx`): dòng đồ ăn không có dòng loại màu (rẽ nhánh `isTemperature` trước `TEMP_COLOR`/`TEMP_ICON`), không ô ngọt/đá, không nút Tách. `hasOptions` vẫn đúng vì dòng đồ ăn không có `sweet`/`ice`.
- [x] **Tìm kiếm** (`search.ts`): loại `none` chỉ góp tên món, không góp chữ loại hay dung tích; "lạnh"/"nóng" không khớp đồ ăn.
- [x] **Gửi đơn** (`submit.ts`): gửi `temperature` như hiện tại (đồ ăn gửi `"none"`); xử lý `409 PRODUCT_UNAVAILABLE` theo `product_id` + `temperature` như cũ.
- [x] **Mock MSW** phía khách: trả món đồ ăn, nhận dòng `none`, không chặn số lượng.
- [x] **Test vitest**:
  - Thẻ đồ ăn có một dòng không ❄️/🔥, bấm + ra toast "Đã thêm 1 Bánh mì" và thanh giỏ "Xem giỏ · 1 món".
  - Đồ ăn hết không có nút +.
  - Một dòng 25 món được nhận. Tổng giỏ 50 (ví dụ 30 Bánh mì và 20 Cà phê) thì nút + bị khoá, ô số không vượt 50, có dòng "Tối đa 50 món mỗi đơn".
  - Giỏ chỉ đồ uống ghi "Đặt nước"; thêm một Bánh mì thì nút đổi thành "Đặt món".
  - Trang đơn có đồ ăn ghi "Gọi thêm món".
  - Tìm "nóng" không ra đồ ăn.
  - Gửi đơn có dòng `temperature: "none"`.
  - Cập nhật các test đang kiểm "ly" và giới hạn 20.
- [x] `docs/design.md`: thêm tông trung tính cho đồ ăn cạnh đoạn hai màu Lạnh/Nóng (dòng 20); sửa lời báo "giỏ có N món" và ví dụ toast đồ ăn (dòng 39); dòng 48 đổi "(tối đa 20 ly)" thành tối đa 50 món mỗi đơn, đổi "Số ly" và "Tách 1 ly" thành "Số món" và "Tách 1 món"; dòng 17 ghi ví dụ CTA "Đặt món" khi giỏ có đồ ăn.

## Kiểm chứng

- `cd apps/web && pnpm vitest run src/features/customer-menu src/shared`
- `make lint` và `make size` (route khách ≤ 120 KB gzip JS).
- Rà theo `docs/review.md` cho trang khách ở 360 px: dòng đồ ăn không gãy chữ cạnh ảnh 96 px, đích chạm 44 px.

## Rủi ro

- `canAdd` và `maxQtyAt` đổi nghĩa từ theo dòng sang theo cả giỏ: sửa luôn mọi nơi gọi và test trong cùng phase.
