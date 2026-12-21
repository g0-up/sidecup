---
title: "Đổi mốc chọn nhanh số phút khi nhận đơn thành 10, 20, 30, 40"
date: 2026-12-21
summary: Bốn nút chọn nhanh trong hộp thoại Nhận đơn của người bán đổi từ 5/10/15/20 sang 10/20/30/40 phút.
---

# Đổi mốc chọn nhanh số phút khi nhận đơn thành 10, 20, 30, 40

## Chuyện gì đã xảy ra

Người bán muốn các nút chọn nhanh số phút trong hộp thoại "Nhận đơn" là 10, 20, 30 và 40 phút thay cho 5, 10, 15 và 20 phút.

## Thay đổi

- `apps/web/src/features/seller-orders/components/accept-dialog.tsx`: `QUICK_PICKS` đổi thành `[10, 20, 30, 40]`.
- `apps/web/src/features/seller-orders/pages/board.test.tsx`: test nhận đơn bấm nút "30 phút" thay cho "15 phút" (nút cũ không còn), và chờ `eta_minutes: 30`.
- `docs/acceptance-p0.md`: dòng nghiệm thu ghi "chọn nhanh 10/20/30/40".

Giới hạn 1 tới 60 phút, số điền sẵn theo cài đặt chung và phần API không đổi. Mốc 40 vẫn nằm trong giới hạn 60.

## Kiểm tra

- `vitest run src/features/seller-orders`: 64/64 test qua.
- `tsc -b` và `eslint src/features/seller-orders` không báo lỗi.
- Chưa chạy Playwright e2e; `e2e/fixtures.ts` gõ số phút vào ô nhập chứ không bấm nút chọn nhanh nên không bị ảnh hưởng.

## Bước tiếp theo

Thay đổi chưa commit, đang nằm trên `master` cùng vài file sửa dở có từ trước.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
