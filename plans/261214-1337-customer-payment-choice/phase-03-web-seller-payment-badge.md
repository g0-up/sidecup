---
phase: 3
title: "Web người bán: nhãn lựa chọn và thứ tự nút thu tiền"
status: completed
priority: P2
effort: "0.5d"
dependencies: [1]
---

# Phase 3: Web người bán: nhãn lựa chọn và thứ tự nút thu tiền

## Mục tiêu

- Người bán thấy ngay khách đã chọn chuyển khoản và được nhắc đối chiếu tiền về.
- Ở bước mang ra, nút "Chuyển khoản" đứng đầu.

## File

- Sửa: `apps/web/src/features/seller-orders/store.ts` (`actionsFor(status, preference)`)
- Sửa: `apps/web/src/features/seller-orders/store.test.ts`
- Sửa: `apps/web/src/features/seller-orders/components/order-card.tsx` (nhãn và dòng nhắc)
- Sửa: `apps/web/src/features/seller-orders/components/order-actions.tsx` (truyền `payment_preference`)
- Sửa: `apps/web/src/features/seller-orders/components/vietqr-dialog.tsx` (mô tả khi khách đã chọn chuyển khoản)
- Sửa: `apps/web/src/features/seller-orders/pages/order-detail.tsx`, nếu trang chi tiết tự dựng nút
- Sửa: `apps/web/src/features/seller-orders/pages/board.test.tsx`, nếu cần kiểm nhãn

## Các bước

1. **`actionsFor`.**
   - Thêm tham số `preference`.
   - Ở `delivering` với `preference === "transfer"`: "Chuyển khoản" đứng đầu với `variant: "default"`, "Thu tiền mặt" chuyển thành `outline`.
   - Các trạng thái khác giữ nguyên.
   - Cập nhật mọi nơi gọi và test bảng trong `store.test.ts`.
2. **Thẻ đơn.** Khi đơn còn mở:
   - `transfer`: nhãn "Khách chọn chuyển khoản" (biểu tượng ngân hàng từ `lucide-react`, màu thông tin), kèm dòng nhỏ "Đối chiếu {tổng} nội dung {mã} trong app ngân hàng trước khi bấm đã nhận tiền".
   - `cod`: nhãn trung tính "Trả khi nhận".
   - `null`: không hiện gì.

   Đơn đã đóng vẫn hiển thị `payment_method` như hiện nay.
3. **Hộp thoại VietQR.** Khi `order.payment_preference === "transfer"`, đổi mô tả thành "Khách đã chọn chuyển khoản trước, có thể đã chuyển rồi. Kiểm tra app ngân hàng; nếu chưa thấy tiền thì đưa khách quét mã này."
4. **Realtime.**
   - Bảng đơn đã gộp `order_updated` theo `updated_at`.
   - Kiểm tra thẻ đổi nhãn khi khách xác nhận, không cần thêm code.
   - Nếu store bỏ qua bản cập nhật không đổi trạng thái thì sửa để nó nhận.

## Kiểm tra

- `ak host gate -- make test-web`
- `ak host gate -- make lint` và `ak host gate -- pnpm -C apps/web typecheck`
- Chạy `make dev`: đơn khách chọn chuyển khoản có nhãn trên bảng; ở bước mang ra, "Chuyển khoản" là nút chính.
