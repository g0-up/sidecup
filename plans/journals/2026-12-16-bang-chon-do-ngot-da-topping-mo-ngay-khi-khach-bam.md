---
title: "Bảng chọn độ ngọt, đá, topping mở ngay khi khách bấm +"
date: 2026-12-16
summary: "Bấm + ở món có độ ngọt, đá hoặc topping mở bảng chọn với ô tích; e2e chưa chạy được vì AppArmor trên máy chặn tín hiệu trong container"
---

# Bảng chọn độ ngọt, đá, topping mở ngay khi khách bấm +

## Việc đã làm

Trang khách `/t/:token`: bấm + ở món có độ ngọt, loại có đá hoặc món có topping thì mở bảng chọn trước khi vào giỏ. Độ ngọt và đá là hai hàng ô tích (mỗi nhóm một ô, tích sẵn Vừa / Đá bình thường), topping nằm ngay dưới khi món có. Món không có gì để chọn (nước suối, đồ ăn không topping) vẫn vào giỏ ngay.

- `components/topping-sheet.tsx` đổi tên thành `components/options-sheet.tsx`, thêm `components/tick-choice.tsx` (fieldset + radio gốc, hình ô tích).
- `cart.ts`: `lineFor(product, variant, choice)` nhận `LineChoice { sweet, ice, toppings }`.
- `page.tsx`: bảng chọn nạp riêng ngay khi menu về (trước đây chỉ nạp khi menu có topping).
- Tài liệu: `docs/design.md`, `docs/api.md`, `docs/acceptance-p0.md`.

## Quyết định

- "Dạng checkbox" được hiểu là ô tích chọn một trong nhóm, vì API chỉ nhận một độ ngọt và một mức đá cho mỗi dòng đơn.
- Phần sửa độ ngọt/đá trong giỏ giữ nguyên.
- Bảng chọn vẫn là chunk nạp riêng và chỉ import kiểu từ module của trang, để khoá `src/features/customer-menu/page.tsx` còn trong manifest cho `scripts/check-size.mjs`.

## Kết quả kiểm

- `pnpm test`: 45 tệp, 438 ca đạt. `pnpm lint`, `pnpm typecheck` sạch.
- Kích thước `/t/:token`: 122.606 B gzip (119,7 KB, còn 274 B dưới ngân sách 120 KB); chunk bảng chọn 1.977 B. Bước `check-size` trong lúc build image web cũng đạt.
- Xem trên Chrome với dữ liệu giả: ô tích, bàn phím, bề ngang 320 px, focus trở về nút + sau khi đóng.

## Việc còn dở

- `make e2e` không chạy được: container Postgres không khởi động. Nhật ký kernel ghi `apparmor="DENIED" operation="signal" profile="docker-default"`; `gosu postgres` treo 99% CPU, còn chạy bằng user postgres thì `pg_ctl: could not send stop signal: Permission denied`. `e2e/fixtures.ts` và `e2e/toppings.spec.ts` đã sửa theo luồng mới nhưng chưa chạy.
- `apps/web/dist` thuộc root nên `pnpm build` / `pnpm size` tại chỗ báo EACCES; số đo lấy từ bản build ra thư mục tạm.
- `scripts/capture-customer-audit.mjs` bấm nút tên "Cà phê sữa đá" không còn trong dữ liệu giả, hỏng từ trước thay đổi này.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
