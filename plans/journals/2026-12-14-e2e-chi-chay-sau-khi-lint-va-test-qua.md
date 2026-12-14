---
title: E2E chỉ chạy sau khi lint và test qua
date: 2026-12-14
summary: "Gộp job e2e vào workflow CI với needs: [api, web]"
---

# E2E chỉ chạy sau khi lint và test qua

## What happened
- Job `e2e` chuyển từ `.github/workflows/e2e.yml` (đã xoá) sang `.github/workflows/ci.yml` với `needs: [api, web]`.
- Trước đây E2E là workflow riêng, chạy song song và không phụ thuộc lint hay test.

## Decision
- Dùng `needs` trong cùng workflow thay vì `workflow_run`: trạng thái vẫn hiện ngay trên PR và giữ tên check `e2e`.
- `master` không bật branch protection nên không có required check nào phải đổi tên.

## Next steps
- Chưa commit, chưa đẩy; hành vi mới chỉ kiểm được khi workflow chạy trên GitHub.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
