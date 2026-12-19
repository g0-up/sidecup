---
title: "Giỏ khách chỉ ghi độ ngọt, đá, không cho đổi"
date: 2026-12-19
summary: Bỏ nhóm chọn Độ ngọt/Đá và nút Tách 1 món khỏi giỏ; ngọt/đá chỉ chọn ở bảng chọn khi bấm +
---

# Giỏ khách chỉ ghi độ ngọt, đá, không cho đổi

## What happened
Bảng chọn khi bấm + đã cho khách chọn độ ngọt và đá, nhưng giỏ (`apps/web/src/features/customer-menu/components/cart-sheet.tsx`) vẫn hiện lại hai nhóm nút Độ ngọt / Đá cho từng dòng, kèm link "Tách 1 món để chọn khác". Khách phải chọn hai lần cho cùng một việc.

## Decision
- Giỏ chỉ ghi lại lựa chọn bằng chữ nhạt qua `optionsLabel` (vd. "Ít ngọt · Không đá"; ly nóng chỉ ghi độ ngọt; đồ ăn không ghi). Muốn đổi thì bỏ dòng và thêm lại.
- Dòng mô tả giỏ luôn là "Kiểm tra món rồi bấm {Đặt nước|Đặt món}".
- Bỏ action `setOptions`, `split` và hàm `withOptions` khỏi `cart.ts` vì không còn nơi gọi. Giữ cách đánh số key và chia phần giảm cho hai dòng giống hệt, vì giỏ lưu từ bản cũ vẫn có thể có hai dòng như vậy.
- Cập nhật `docs/design.md` và `docs/acceptance-p0.md` cho đúng hành vi mới.

## Verification
- `vitest run src/features/customer-menu`: 147/147 pass; `tsc --noEmit` và eslint sạch.
- `e2e/variants.spec.ts` đã viết lại (chọn Ít ngọt ở bảng chọn, giỏ chỉ ghi chữ) nhưng chưa chạy được: postgres của stack e2e container (`docker compose -f infra/docker-compose.yml --profile full`) đứng ở health "starting", không in log nào. Stack đã được tắt lại.

## Next steps
- Chạy `make e2e` khi postgres của stack e2e lên được.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
