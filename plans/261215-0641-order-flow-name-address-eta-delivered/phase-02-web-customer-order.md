---
phase: 2
title: "Web khách: giỏ hàng và trang đơn"
status: completed
priority: P1
effort: "4h"
dependencies: [1]
---

# Phase 2: Web khách

## Goal

Khách nhập được tên và địa chỉ khi đặt, thấy số phút còn lại tự giảm, thấy lời báo mới khi quán từ chối, và chỉ được hỏi cách trả sau khi quán nhận đơn.

## Files to Create / Modify

- Modify: `apps/web/src/features/customer-menu/components/cart-sheet.tsx`
- Modify: `apps/web/src/features/customer-menu/page.tsx`
- Modify: `apps/web/src/features/customer-menu/api.ts`
- Modify: `apps/web/src/features/customer-order/payment-view.ts`
- Modify: `apps/web/src/features/customer-order/components/payment-section.tsx`
- Modify: `apps/web/src/features/customer-order/status-copy.ts`
- Modify: `apps/web/src/features/customer-order/page.tsx`
- Modify: `apps/web/src/features/customer-order/components/closed-notice.tsx`
- Modify: `apps/web/src/shared/lib/order-status.ts`
- Modify: `apps/web/src/mocks/customer-handlers.ts`, `apps/web/src/mocks/db.ts`
- Modify tests cạnh các file trên (`*.test.ts`, `*.test.tsx`)

## Tasks & Steps

1. **Giỏ hàng.** Trong `cart-sheet.tsx`, thêm hai ô ngay trên ô Số điện thoại, theo thứ tự:
   - "Tên": `id="name"`, `autoComplete="name"`, `maxLength={60}`, không `required`.
   - "Địa chỉ": `id="address"`, `autoComplete="street-address"`, `maxLength={200}`, placeholder `Toà 21 Bv 108, Số 11 Hàn Thuyên...`, không `required`.
   - Cả hai dùng `Input` cao `h-11` như ô số điện thoại. Props thêm `name`, `onName`, `address`, `onAddress`.
2. **Gửi đơn.** `page.tsx` giữ state `name` và `address`, nhớ lại bằng `useLocalStorage` (`sc_name`, `sc_address`) giống `sc_phone`. Body tạo đơn trong `api.ts` thêm `name` và `address`; chuỗi rỗng sau khi `trim()` thì không gửi.
3. **Chọn cách trả sau khi nhận.** Trong `payment-view.ts`:
   - Đơn `sent` trả một view mới `pending` cho mọi trường hợp; `PaymentSection` không vẽ gì cho view này.
   - Bỏ `transfer-wait` khỏi kiểu `PaymentView` và khỏi `payment-section.tsx`.
   - Đơn còn mở từ `accepted` trở đi giữ logic cũ: `cod`, `transfer`, `choose`, `cod-only`.
   - Sửa chú thích đầu file và chú thích của `PaymentSection` cho khớp.
4. **Số phút còn lại.** Trong `status-copy.ts`, nhánh `accepted` đổi thành:
   - Còn giờ: `Quán đang pha, còn khoảng N phút`, với `N = ceil((accepted_at + eta_minutes·60s − giờ server) / 60s)`.
   - Hết giờ: giữ `Quán đang pha, sắp xong`.
   - `page.tsx` của trang đơn cần một bộ đếm 30 giây (`setInterval`) chỉ chạy khi đơn `accepted`, để câu trên tự vẽ lại. Trước khi thêm, kiểm tra trang đã có bộ đếm nào cho `shouldPromptUnconfirmed`; có thì dùng chung.
5. **Lời báo từ chối.** Trong `closed-notice.tsx`, mục `rejected` đổi thành tiêu đề `Xin lỗi quý khách, món đang tạm hết` và nội dung `Tiện xin phép liên hệ trực tiếp với quý khách trong 5 phút để đổi món`. Trong `order-status.ts`, nhãn ngắn `rejected` của khách (`CUSTOMER_STATUS_LABEL`) đổi thành `Món đang tạm hết`; nhãn của người bán giữ nguyên.
6. **Mock.** Handler tạo đơn nhận `name`/`address`; handler chọn cách trả trả 409 khi đơn `sent`; đơn mock có `eta_minutes` riêng.

## Verification

- `cd apps/web && ak host gate -- pnpm test` (Vitest), gồm các ca:
  - `paymentView`: `sent` luôn ra `pending`; `accepted` chưa chọn ra `choose`; đã chọn `transfer` ra `transfer`.
  - `statusHeadline`: còn 15 phút, còn 1 phút, đã quá giờ.
  - `CartSheet`: thứ tự ba ô và placeholder của ô Địa chỉ; gửi được khi để trống tên và địa chỉ.
- `cd apps/web && ak host gate -- pnpm lint && ak host gate -- pnpm typecheck` (theo script có trong `package.json`).

## Risk

- Đơn bị từ chối mà khách đã chọn chuyển khoản vẫn hiện dòng "người bán sẽ liên hệ để hoàn tiền" như cũ. Trường hợp này giờ không xảy ra với đơn `rejected` vì khách chưa được chọn khi đơn còn `sent`; logic `refund-note` giữ nguyên cho đơn `failed`.
