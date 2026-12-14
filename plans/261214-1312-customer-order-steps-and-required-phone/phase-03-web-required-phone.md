---
phase: 3
title: "Web bắt buộc SĐT"
status: completed
priority: P1
effort: "1.5h"
dependencies: []
---

# Phase 3: Web bắt buộc SĐT

## Mục tiêu

Giỏ khách không cho đặt khi ô SĐT trống hoặc sai, và lời trong ô nói rõ số dùng để gọi khi mang nước tới.

## Bối cảnh

- `apps/web/src/features/customer-menu/components/cart-sheet.tsx`:
  - dòng 75: `phoneValid = p.phone.trim() === "" || isVNMobile(p.phone)`;
  - dòng 81-91: `blockedReason`, có lý do "Sửa số điện thoại hoặc bỏ trống để đặt";
  - dòng 230-251: nhãn "Số điện thoại (không bắt buộc)", gợi ý "Nhận tin Zalo khi nước sắp tới. Bỏ trống nếu không cần.", lỗi dưới ô.
- `apps/web/src/features/customer-menu/page.tsx:125-131`: chỉ gửi `phone` khi có giá trị; sau khi đặt thì lưu `sc_phone`.
- `apps/web/src/mocks/customer-handlers.ts:43`: mock chỉ kiểm định dạng khi có `body.phone`.
- `apps/web/src/features/customer-menu/page.test.tsx`: khoảng 15 lần bấm "Đặt nước", phần lớn không nhập số.

## File

- Sửa: `apps/web/src/features/customer-menu/components/cart-sheet.tsx`
- Sửa: `apps/web/src/features/customer-menu/page.tsx`
- Sửa: `apps/web/src/mocks/customer-handlers.ts`
- Sửa: `apps/web/src/features/customer-menu/page.test.tsx`

## Các bước

1. `cart-sheet.tsx`:
   - `const phoneEmpty = p.phone.trim() === "";` và `const phoneValid = isVNMobile(p.phone);`.
   - Trong `blockedReason`, thay nhánh `!phoneValid` bằng hai nhánh: ô trống → `"Nhập số điện thoại để đặt"`; số sai → `"Sửa số điện thoại để đặt"`.
   - Nhãn: `Số điện thoại`. Thêm `required` và `aria-required="true"` cho `Input`.
   - Gợi ý `#phone-help`: `"Để quán gọi khi mang nước tới và nhắn Zalo báo trạng thái đơn."`
   - Lỗi dưới ô chỉ hiện sau khi khách rời ô (`phoneBlurred`) hoặc khi đã gõ đủ 10 ký tự, như hiện nay. Khi ô trống và đã rời ô: `"Nhập số điện thoại để quán gọi khi mang nước tới"`; khi sai định dạng: giữ `"Số điện thoại gồm 10 chữ số, bắt đầu bằng 0"`. Lỗi server (`serverFields.phone`) vẫn ưu tiên hiển thị.
   - `aria-invalid` đi theo cùng điều kiện hiển thị lỗi.
2. `page.tsx`: luôn gửi `phone: normalizePhone(phone)`; xoá comment "SĐT không bắt buộc". Giữ `savePhone(...)` như cũ.
3. `customer-handlers.ts`: mock trả `422` với `fields.phone = "Nhập số điện thoại để quán gọi khi mang nước tới"` khi `body.phone` vắng hoặc rỗng, giống API ở phase 2. Giữ nhánh sai định dạng.
4. `page.test.tsx`:
   - Trong `beforeEach` của các `describe` có đặt đơn (dòng 49 và 575), thêm `localStorage.setItem("sc_phone", "0901234567")`, để các test không liên quan đến SĐT vẫn đặt được. Kiểm trước xem file setup có xoá `localStorage` giữa các test không; nếu không thì xoá ở `afterEach`.
   - Test đầu tiên ("đặt đơn: … lưu SĐT …") đang tự gõ số: xoá `sc_phone` ở đầu test để giữ ý nghĩa của nó.
   - Thay test "bỏ trống SĐT vẫn đặt được và không gửi field phone" bằng test "bỏ trống SĐT thì không đặt được": xoá `sc_phone`, mở giỏ, kiểm nút "Đặt nước" bị `disabled`, hiện "Nhập số điện thoại để đặt", không có request POST nào; rời ô thì hiện lỗi dưới ô và `aria-invalid="true"`.
   - Test "SĐT đã lưu được điền sẵn …; chỉ xoá khi khách tự xoá ô": giữ phần đơn thứ nhất. Phần thứ hai đổi thành: khách xoá ô thì nút bị khoá, `db.orders` vẫn dài 1.
   - Test "SĐT sai báo lỗi khi rời ô" giữ nguyên.
5. Cập nhật `apps/web/scripts/capture-customer-audit.mjs` chỉ khi script này dựa vào nhãn "(không bắt buộc)"; nếu không thì để nguyên.

## Kiểm tra

- `cd apps/web && ak host gate -- pnpm vitest run src/features/customer-menu`
- `cd apps/web && ak host gate -- pnpm test`
- `cd apps/web && pnpm typecheck && pnpm lint`

## Tiêu chí xong

- Ô trống: nút khoá, lý do hiện dưới nút, không gửi request.
- Rời ô khi trống hoặc sai: lỗi hiện dưới ô, `aria-invalid="true"`.
- Số hợp lệ hoặc số đã lưu: đặt được, body luôn có `phone` đã chuẩn hoá.
- Toàn bộ `pnpm test` xanh.

## Rủi ro và quay lui

Chỉ đổi giao diện giỏ và mock. Quay lui bằng cách revert commit. Nếu phase 2 chưa deploy, web mới vẫn chạy với API cũ vì luôn gửi số hợp lệ.
