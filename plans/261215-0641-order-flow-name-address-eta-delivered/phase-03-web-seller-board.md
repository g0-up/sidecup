---
phase: 3
title: "Web người bán: bảng đơn"
status: completed
priority: P1
effort: "4h"
dependencies: [1, 2]
---

# Phase 3: Web người bán

## Goal

Người bán nhập số phút khi nhận đơn, thấy tên và địa chỉ khách, và đóng đơn bằng hai nút "Đã giao" hoặc "Không gặp khách".

## Files to Create / Modify

- Create: `apps/web/src/features/seller-orders/components/accept-dialog.tsx`
- Modify: `apps/web/src/features/seller-orders/store.ts`
- Modify: `apps/web/src/features/seller-orders/components/order-actions.tsx`
- Modify: `apps/web/src/features/seller-orders/components/vietqr-dialog.tsx`
- Modify: `apps/web/src/features/seller-orders/components/order-card.tsx`
- Modify: `apps/web/src/features/seller-orders/pages/order-detail.tsx`
- Modify: `apps/web/src/features/seller-orders/api.ts`
- Modify: `apps/web/src/shared/api/orders.ts`
- Modify: `apps/web/src/mocks/seller-handlers.ts`
- Modify tests cạnh các file trên

## Tasks & Steps

1. **Kiểu dữ liệu.** `SellerOrder` thêm `customer_name` và `customer_address` (`string | null`). `TransitionBody` thêm `eta_minutes?: number`.
2. **`actionsFor` trong `store.ts`.**
   - `sent`: nút "Nhận đơn" có cờ mới `eta: true`; nút "Từ chối" đổi câu xác nhận thành `Từ chối đơn này? Khách sẽ thấy lời báo món đang tạm hết và quán sẽ liên hệ để đổi món.`
   - `delivering`: trả ba mục theo thứ tự `Đã giao` (`to: "paid"`, `variant: "default"`, không `payment`), `Không gặp khách` (giữ nguyên), `Xem mã QR` (`vietqr: true`, `variant: "outline"`, không có `to` chuyển trạng thái).
   - Bỏ `payActions`, trường `payment` của `ActionSpec` và tham số `preference` nếu không còn nơi nào dùng. `to` của `ActionSpec` thành tuỳ chọn, hoặc tách mục xem QR ra khỏi mảng hành động; chọn cách nào ít đổi `OrderActions` hơn.
3. **Popup số phút (`accept-dialog.tsx`).** Dùng `Dialog` sẵn có.
   - Tiêu đề `Nhận đơn · #<mã>`, một ô số `inputMode="numeric"` nhãn "Bao nhiêu phút nữa có nước?", giới hạn 1 tới 60.
   - Điền sẵn `eta_minutes` của cài đặt chung. Lấy từ query cài đặt mà trang `admin-settings` đang dùng; không đọc được thì điền 10.
   - Thêm hàng nút chọn nhanh 5, 10, 15, 20 để người bán không phải gõ.
   - Nút "Nhận đơn" gọi `runTransition(order, { to: "accepted", eta_minutes })`; nút "Quay lại" đóng popup.
4. **`order-actions.tsx`.** Hành động có `eta` thì mở popup thay vì chạy ngay. Nút xem QR mở `VietQrDialog`. Lời gọi `runTransition` bỏ `payment_method`. Hai nút chính chiếm cả hàng; nút "Xem mã QR" nằm hàng dưới, nhỏ hơn, để không bị bấm nhầm.
5. **`vietqr-dialog.tsx`.** Bỏ prop `onPaid` và nút "Đã nhận tiền"; chỉ còn nút đóng. Câu mô tả giữ hai biến thể theo `payment_preference`, bỏ phần nói bấm xác nhận nhận tiền.
6. **Thẻ đơn và trang chi tiết.** `order-card.tsx` hiện tên khách và địa chỉ ngay trên dòng số điện thoại khi có giá trị; địa chỉ cho xuống dòng, không cắt. `order-detail.tsx` hiện tương tự. Dòng tổng kết đơn đã đóng ("Tiền mặt" / "Chuyển khoản") giữ nguyên vì `payment_method` vẫn được server ghi.
7. **Mock.** Handler chuyển trạng thái nhận `eta_minutes` khi nhận đơn và tự suy `payment_method` khi sang `paid`, giống server.

## Verification

- `cd apps/web && ak host gate -- pnpm test`, gồm các ca:
  - `actionsFor("delivering")` trả đúng ba mục, không mục nào có `payment`.
  - `OrderActions`: bấm "Nhận đơn" mở popup; xác nhận 15 phút thì `runTransition` nhận `{ to: "accepted", eta_minutes: 15 }`; bấm "Xem mã QR" không gọi `runTransition`.
  - `OrderCard` hiện tên và địa chỉ khi có, không hiện dòng trống khi không có.
- `cd apps/web && ak host gate -- pnpm lint && ak host gate -- pnpm typecheck`.

## Risk

- "Nhận đơn" từ một chạm thành hai chạm. Giá trị điền sẵn và hàng nút chọn nhanh giữ thao tác ở mức bấm "Nhận đơn" hai lần liên tiếp.
