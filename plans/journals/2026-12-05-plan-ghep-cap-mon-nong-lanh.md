---
title: "Plan: ghép cặp món nóng/lạnh"
date: 2026-12-05
summary: Plan 4 phase cho ghép một món Lạnh với một món Nóng thành một thẻ có lựa chọn Loại
---

# Plan: ghép cặp món nóng/lạnh

## What happened
- Lập plan `plans/261205-1639-hot-cold-product-pairing/` từ brainstorm `plans/reports/brainstorm-261205-2326-hot-cold-product-pairing.md` và `mockup-hot-cold-choice.html`.
- 4 phase: migration `000009_product_pairs` → API ghép cặp + `group_id` cho khách → web (thẻ, sheet, toast, form ghép) → e2e `pairing.spec.ts` + docs.

## Decision
- Lưu cặp bằng `products.group_id` + unique index một phần `(group_id, temperature)`; không chuyển dữ liệu.
- `paired_product_id` ba trạng thái: vắng = giữ, `null` = bỏ ghép, id = ghép (giống `menu_ids`).
- Người dùng chốt khi validate: có toast hiện; màu nổi bật áp cho cả Loại, Độ ngọt, Đá và theo loại món đang chọn (bỏ non-goal cũ của brainstorm).
- Khoá các dòng liên quan `FOR UPDATE ORDER BY id` đầu transaction để tránh deadlock khi hai tab ghép chéo.

## What validation caught
- 6 khẳng định sai so với code đã sửa: `TestMigrateRoundTrip` khẳng định version 8; `lockMenus` dùng `FOR KEY SHARE` không sắp thứ tự; `autoUpdateTime` không áp cho raw SQL; `dto_test.go` chưa có; `shared/ui/select.tsx` là Radix (dùng `<select>` gốc); fixture `table` tạo mới mỗi test nên không cần dọn.

## Next steps
- `/ak:cook plans/261205-1639-hot-cold-product-pairing/plan.md`. Sao lưu DB từng khách trước khi deploy 000009.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
