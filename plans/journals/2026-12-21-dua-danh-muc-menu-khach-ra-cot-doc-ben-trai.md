---
title: Đưa danh mục menu khách ra cột dọc bên trái
date: 2026-12-21
summary: Thay nút Danh mục + bottom sheet bằng cột danh mục dính bên trái; thẻ món gọn cho cột hẹp
---

# Đưa danh mục menu khách ra cột dọc bên trái

## What happened
Menu khách trước đây chọn danh mục qua nút xổ xuống "Danh mục: {mục}" trong hàng dính, mở bottom sheet. Người dùng muốn cột danh mục dọc bên trái như ảnh mẫu của một app gọi món tại bàn.

## Key changes
- `apps/web/src/features/customer-menu/components/category-sidebar.tsx` (mới) thay `category-picker.tsx` (đã xoá): `nav` "Danh mục" rộng 84px, `sticky top-15`, cuộn riêng; mục đang xem có `aria-current`, nền trắng, vạch màu chính bên phải; cột tự cuộn để mục đang xem nằm trong khung; chạm mục thì cuộn tiêu đề mục và đưa focus như trước.
- Hàng dính chỉ còn ô tìm, cao cố định 60px (`h-15`) để cột canh `top-15`.
- Thẻ món gọn (`compact`) trong cột phải: ảnh 64px cạnh tên, dòng loại chiếm cả bề ngang; dòng loại gọn đặt loại + dung tích ở trên, giá ở dưới. Lý do: ở 360px khi hiện "− 1 +" thì chữ "Lạnh" dính vào giá (thấy qua ảnh chụp).
- Chiều cao cột = `100dvh − 9.75rem − safe-area` (trừ hàng tìm và đệm 6rem cho thanh giỏ). Với `100dvh − 3.75rem` cột bị đẩy lên 36px khi cuộn tới cuối menu vì phần đệm đáy nằm ngoài khung chứa sticky.
- Cập nhật `page.test.tsx`, `e2e/categories.spec.ts`, `docs/design.md`, `docs/acceptance-p0.md`.

## Verification
- Vitest web 479/479, eslint, `tsc -b` đạt; ngân sách JS route khách 119,5/120 KB gzip (build ra thư mục tạm).
- Ảnh chụp Playwright 360px trên dev server MSW tạm (cổng 5199, đã tắt): không tràn ngang, cột dính đúng 60px, chọn mục đánh dấu đúng, tìm kiếm ẩn cột.

## Blockers seen
- `pnpm build` vào `apps/web/dist` lỗi EACCES trên `dist/.vite` (quyền thư mục có sẵn).
- `public/mockServiceWorker.js` không có trong repo nên dev server 5173 (mock) kẹt "Đang tải…"; đã dùng public dir tạm.
- E2E chưa chạy: container `sidecup-postgres-1` của compose dev treo ở health "starting", không ra log; đã gỡ stack.

## Next steps
- Chạy `make e2e` khi Docker ổn để xác nhận `e2e/categories.spec.ts`.
- Ngân sách JS route khách còn 0,5 KB: thay đổi kế tiếp trên route khách cần để ý.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
