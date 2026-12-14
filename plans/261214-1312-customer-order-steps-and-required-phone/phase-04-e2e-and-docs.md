---
phase: 4
title: "E2E và tài liệu"
status: pending
priority: P1
effort: "1.5h"
dependencies: [1, 2, 3]
---

# Phase 4: E2E và tài liệu

## Mục tiêu

E2E chứng minh cả hai thay đổi trên trình duyệt thật, và tài liệu mô tả đúng hành vi mới.

## Bối cảnh

- `apps/web/e2e/order-without-phone.spec.ts` đang kiểm "bỏ trống SĐT vẫn đặt được".
- Các spec khác đặt đơn qua `placeOrder` hoặc `openCartAndFillPhone` trong `e2e/fixtures.ts`, vốn đã nhập `0901234567`, nên không bị ảnh hưởng.
- `e2e/happy-path.spec.ts` đi trọn luồng `sent → accepted → delivering → paid` nên là nơi tự nhiên để kiểm thanh bước.
- Tài liệu đang ghi "không bắt buộc" ở: `prd.md:199` (P0-11), `docs/api.md:87`, `docs/design.md:76`, `docs/acceptance-p0.md:118`.

## File

- Đổi tên và sửa: `apps/web/e2e/order-without-phone.spec.ts` → `apps/web/e2e/order-requires-phone.spec.ts`
- Sửa: `apps/web/e2e/happy-path.spec.ts`
- Sửa: `prd.md`, `docs/api.md`, `docs/design.md`, `docs/acceptance-p0.md`

## Các bước

1. `order-requires-phone.spec.ts`: mở bàn, thêm món, mở giỏ, kiểm ô "Số điện thoại" trống và nút "Đặt nước" bị khoá kèm "Nhập số điện thoại để đặt". Nhập `0901234567`, bấm "Đặt nước", chờ trang `/o/…`, kiểm người bán thấy đơn và có link `tel:`.
2. `happy-path.spec.ts`: sau mỗi bước chuyển trạng thái phía người bán, kiểm trên trang khách rằng `aria-current="step"` nằm ở đúng bước kế tiếp (`sent` → "Quán nhận", `accepted` → "Mang ra", `delivering` → "Đã nhận nước"). Dùng `getByRole("list", { name: "Tiến độ đơn" })`.
3. `prd.md` P0-11: ô SĐT bắt buộc, sai hoặc trống thì báo lỗi dưới ô và không cho đặt; số dùng để quán gọi khi giao và gửi tin trạng thái qua Zalo. Ghi ngày đổi quyết định 2026-12-14 và lý do.
4. `docs/api.md:87`: `phone` bắt buộc; vắng, rỗng hoặc chỉ khoảng trắng → `422 VALIDATION` với `fields.phone`. Giữ câu về chuẩn hoá. Ghi rõ đơn cũ có thể có `customer_phone = null` sau khi bị xoá số sau 90 ngày.
5. `docs/design.md:76`: cập nhật dòng lời giỏ hàng sang nhãn "Số điện thoại" và gợi ý mới ở phase 3.
6. `docs/acceptance-p0.md` P0-11: dòng "Ô SĐT không bắt buộc" đổi thành "Ô SĐT bắt buộc", trỏ đến `TestCreateOrderRequiresPhone`, các test `page.test.tsx` mới và `e2e/order-requires-phone.spec.ts`. Thêm một dòng cho thanh bước, trỏ đến `status-steps.test.tsx` và `happy-path.spec.ts`.
7. Rà lại link trong các file docs đã sửa và tên test có trong mã nguồn.

## Kiểm tra

- `ak host gate -- make e2e`
- `ak host gate -- make test`
- `make lint`
- `grep -rn "không bắt buộc\|Bỏ trống nếu không cần\|order-without-phone\|WithoutPhoneSendsNoCustomerMessages" prd.md docs apps` không còn kết quả, trừ ghi chú lịch sử có chủ ý trong `prd.md`.

## Tiêu chí xong

- `make e2e` xanh trên Chromium và WebKit.
- Các tài liệu khớp với hành vi mới; mọi tên test được nhắc tới đều tồn tại.

## Rủi ro và quay lui

Chỉ có test và tài liệu. Quay lui bằng cách revert commit.
