---
phase: 4
title: "Web người bán"
status: completed
priority: P1
effort: "0.75d"
dependencies: [1]
---

# Phase 4: Web người bán

## Mục tiêu

Trang "Ưu đãi" có mục "Giảm giá toàn menu" với danh sách thẻ và form tạo hoặc sửa, theo mockup. Người bán tự cấu hình được mà không cần dev.

## File

- Tạo `apps/web/src/features/admin-menu-discounts/`:
  - `api.ts`: kiểu và các hàm gọi `/api/seller/menu-discounts`
  - `sold-price.ts` và `sold-price.test.ts`: soi gương `SoldPrice`, chỉ dùng cho phần xem trước
  - `components/menu-discount-card.tsx`
  - `components/menu-discount-form.tsx` và `menu-discount-form.test.tsx`
  - `pages/edit.tsx`
  - `routes.ts`
- Sửa `apps/web/src/features/admin-campaigns/pages/list.tsx`: thêm mục ở đầu trang
- Sửa nơi đăng ký route của người bán, cùng chỗ đang nạp `admin-campaigns/routes.ts`

## Các bước

- [x] `api.ts` dùng TanStack Query theo mẫu của `admin-campaigns/api.ts`. Có list, get, create, update, delete và setActive. Mutation xong thì invalidate danh sách.
- [x] Thẻ đợt giảm hiện:
  - tên;
  - "−p%";
  - khoảng thời gian `dd/MM HH:mm – dd/MM HH:mm`;
  - các quán;
  - nhãn trạng thái (Đang chạy, Sắp tới, Đã tắt, Hết hạn);
  - công tắc bật/tắt dùng `PUT …/active`.
  
  Lỗi trùng khi bật lại hiện ngay dưới thẻ.
- [x] Form:
  - tên tối đa 40 ký tự, có xem trước nhãn "{tên} −p%";
  - phần trăm: chip 5/10/15/20 và chip "Khác" mở ô số 1–99 (16px, `inputMode="numeric"`);
  - chip chọn quán;
  - ô bắt đầu và kết thúc kiểu `datetime-local`, đổi sang ISO theo giờ Asia/Saigon;
  - bảng xem trước giá: 3 món đầu của menu, giá gốc → giá bán bằng `sold-price.ts`;
  - nút Lưu dùng gradient (CTA duy nhất của màn) và nút Hoàn tác;
  - xoá có bước xác nhận trong trang, không dùng `window.confirm`.
- [x] Lỗi 422 `fields.*` gắn vào đúng ô. Lỗi trùng hiện dưới mục chọn quán, đúng câu server trả.
- [x] Giao diện theo `docs/design.md`: navy, bo góc 10/14, vùng bấm từ 44px, font Inter Tight, phần giảm dùng `text-success`.

## Kiểm chứng

- `cd apps/web && ak host gate -- pnpm vitest run src/features/admin-menu-discounts src/features/admin-campaigns` gồm:
  - `sold-price.test.ts` dùng cùng bảng ví dụ với test Go;
  - form validate 1–99, giờ kết thúc phải sau giờ bắt đầu, có ít nhất một quán;
  - lỗi 422 gắn vào đúng ô.
- `ak host gate -- pnpm typecheck` và `pnpm lint` đều qua.
- Mở dev server, tạo một đợt và đối chiếu với mockup. Theo `process-management.md`, dừng dev server khi xong.

## Rủi ro và rollback

- `datetime-local` hiển thị khác nhau trên iOS và Android: test thủ công trên một máy thật hoặc trình giả lập trước khi đóng phase.
- Rollback: revert commit. API phase 1 vẫn còn nhưng không ai gọi.
