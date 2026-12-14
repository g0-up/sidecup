---
title: Xoá món bằng archived_at
date: 2026-12-14
summary: Người bán xoá món ở Chi tiết món; món được lưu trữ bằng products.archived_at và rời mọi menu
---

# Xoá món bằng archived_at

## What happened
- Nhánh `feat/archive-products`, chưa commit.
- Migration `000015_product_archive` thêm cột NULL `products.archived_at`.
- `DELETE /api/seller/products/{id}` → 204: bỏ món khỏi mọi menu rồi ghi `archived_at`; các loại và danh mục giữ nguyên; phát `menu.updated`.
- Món đã lưu trữ bị lọc khỏi danh sách người bán, trang khách, món và số món của menu, số món của danh mục; mọi route của món trả `404 PRODUCT_NOT_FOUND`.
- Web: nút "Xoá món" có bước hỏi lại trong Chi tiết món, kèm mock MSW và test.
- Tài liệu: `docs/api.md`, `docs/acceptance-p0.md`, `docs/runbook.md` (lên bản và cách khôi phục bằng SQL).

## Decision
- Lưu trữ thay vì xoá dòng: `menu_items.product_id` không cascade và ưu đãi giữ id món trong JSON, nên giữ dòng là an toàn nhất.
- Xoá món thì gỡ khỏi mọi menu ngay, nên khôi phục (đặt `archived_at = NULL`) không trả lại menu và giá riêng.
- Không làm nút khôi phục vì chưa được yêu cầu.

## Verification
- Go: toàn bộ bộ integration xanh trên Postgres tạm; `go vet`, `golangci-lint` sạch.
- Web: 334 test vitest xanh, eslint và tsc sạch.
- E2E trên stack compose riêng: 9 spec liên quan xanh trên Chromium; WebKit không khởi động được trên máy này vì thiếu thư viện hệ thống.
- Postgres trong container tạm bị treo ở `gosu` cho tới khi chạy với `--security-opt apparmor=unconfined`.

## Next steps
- Commit khi người dùng yêu cầu.
- Sao lưu DB từng khách trước khi lên bản có migration 000015.
- Form ưu đãi không hiện tên món đã xoá trong nhóm chọn theo món.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
