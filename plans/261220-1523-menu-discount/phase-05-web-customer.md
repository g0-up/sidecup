---
phase: 5
title: "Web khách và hiển thị đơn"
status: completed
priority: P1
effort: "0.75d"
dependencies: [2]
---

# Phase 5: Web khách và hiển thị đơn

## Mục tiêu

Khách thấy rõ mình đang được giảm: banner, giá gạch ngang và các dòng tiền trên giỏ. Menu tự cập nhật đúng lúc đợt bắt đầu hoặc kết thúc. Trang đơn của khách và thẻ đơn của người bán có dòng giảm riêng.

## File

- Sửa `apps/web/src/features/customer-menu/`:
  - `api.ts`: `MenuView.menu_discount`, `price_changes_at`, `variants[].list_price`, payload `menu.updated`, `QuoteView.menu_discount` và `list_subtotal`
  - `hooks/use-menu.ts`: hẹn giờ tải lại
  - `components/menu-header.tsx` hoặc file mới `components/menu-discount-banner.tsx`
  - `components/variant-row.tsx` hoặc `product-card.tsx`: giá gạch ngang và −%
  - `components/cart-sheet.tsx`: các dòng tiền
  - các test liên quan: `page.test.tsx`, `cart.test.ts`
- Sửa `apps/web/src/features/customer-order/components/order-items.tsx` (dòng 38–42)
- Sửa `apps/web/src/features/seller-orders/components/order-card.tsx` (dòng 108–111) và kiểu đơn của người bán
- Sửa `apps/web/src/mocks/customer-handlers.ts` nếu MSW đang dựng dữ liệu cho các trang này

## Các bước

- [x] Banner nằm dưới header menu: "{tên} −p% toàn menu · đến HH:mm dd/MM". Dùng màu nhấn của design, không phải gradient, vì gradient dành cho CTA.
- [x] Giá món: khi có `list_price`, hiện giá gốc gạch ngang màu muted cạnh giá bán và tag nhỏ "−p%". Không có thì hiển thị như cũ.
- [x] Giỏ đã đồng bộ `unitPrice` theo menu (`cart.ts:240`), nên không cần đổi logic giỏ.
- [x] Phần tổng của giỏ khi có `quote.menu_discount`:
  - Giá gốc `list_subtotal`;
  - "{tên} −p%" `−amount`;
  - Ưu đãi `−discount` (khi có chọn voucher);
  - Tổng;
  - "Bạn tiết kiệm X" bằng `text-success`.
  
  Không có đợt giảm thì giữ đúng như hiện tại.
- [x] Hẹn giờ: khi `price_changes_at` khác null, đặt `setTimeout` để refetch menu (và quote nếu giỏ có món) tại `price_changes_at − server_time + now_local`. Giới hạn một lần chờ tối đa 24 giờ. Huỷ khi unmount hoặc khi nhận dữ liệu mới. `menu.updated` cũng mang `price_changes_at` nên khi nhận thì đặt lại hẹn giờ.
- [x] Đặt đơn luôn gửi `expected_total` (tổng đang hiện), kể cả khi không có voucher. Nhánh 409 `CAMPAIGN_UNAVAILABLE` / `total_changed` ở `page.tsx:200` đã tính lại giỏ. Chỉ cần kiểm câu báo "Giá vừa thay đổi…" vẫn hiện khi không có voucher.
- [x] Trang đơn của khách (`order-items.tsx`) và thẻ đơn của người bán (`order-card.tsx`): dòng có `list_price` hiện giá gốc gạch ngang. Phần tổng thêm dòng "{tên} −p%: −amount" trước dòng Ưu đãi, chỉ khi `menu_discount` khác null.
- [x] Giữ chunk của trang khách dưới ngân sách: không thêm thư viện mới. Chạy `make size`.

## Kiểm chứng

- `cd apps/web && ak host gate -- pnpm vitest run src/features/customer-menu src/features/customer-order src/features/seller-orders` gồm:
  - banner chỉ hiện khi có `menu_discount`;
  - giá gạch ngang;
  - giỏ hiện 4 dòng và đúng số "Bạn tiết kiệm";
  - hẹn giờ gọi refetch đúng lúc (fake timers);
  - đơn cũ không có dòng giảm.
- Trong `apps/web`, `ak host gate -- pnpm typecheck` và `pnpm lint` đều qua. Ở thư mục gốc repo, `ak host gate -- make size` cũng qua.

## Rủi ro và rollback

- Đồng hồ máy khách lệch: tính độ trễ theo `server_time` của menu. Nếu vẫn lệch thì 409 ở bước đặt đơn là lưới an toàn cuối.
- Rollback: revert commit. API vẫn trả trường mới, và web cũ bỏ qua chúng.
