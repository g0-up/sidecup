---
title: Xoá dòng chân trang người bán khỏi trang khách
date: 2026-12-14
summary: "Bỏ dòng 'Đồ uống do … pha và giao, không phải của quán' khỏi trang menu và trang đơn của khách"
---

# Xoá dòng chân trang người bán khỏi trang khách

## What happened
Theo yêu cầu, dòng chân trang "Đồ uống do {SELLER_NAME} pha và giao, không phải của quán" đã bị xoá khỏi trang menu và trang đơn của khách.

- Xoá `apps/web/src/shared/layout/customer-footer.tsx` (component chỉ chứa đúng dòng này).
- Bỏ import và chỗ dùng `CustomerFooter` trong `features/customer-menu/page.tsx` và `features/customer-order/page.tsx`.
- Bỏ assertion tương ứng trong `features/customer-menu/page.test.tsx` và đổi tên test.
- Bỏ dòng tiêu chí chân trang trong `docs/acceptance-p0.md` (P0-2); sửa chú thích trong `shared/lib/seller.ts`.

## Decision
Dòng chữ trên thẻ QR in (`cardFooter()` trong `admin-partners/card-text.ts`) là câu khác và được giữ nguyên.

## Verification
Typecheck, lint và 100 test của customer-menu/customer-order đều qua.

## Next steps
Chưa commit.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
