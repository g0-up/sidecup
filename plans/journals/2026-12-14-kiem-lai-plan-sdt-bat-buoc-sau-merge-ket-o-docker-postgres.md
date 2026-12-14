---
title: "Kiểm lại plan SĐT bắt buộc sau merge, kẹt ở Docker Postgres"
date: 2026-12-14
summary: "Phase 4 đã có trên master; unit, web, lint xanh; integration và e2e không chạy được vì Postgres trong Docker không gửi được signal"
---

# Kiểm lại plan SĐT bắt buộc sau merge, kẹt ở Docker Postgres

## Chuyện đã xảy ra
- Chạy `/ak-cook --auto` cho plan `261214-1312-customer-order-steps-and-required-phone`. Plan đã merge qua PR #1 (`94ab4a5`). Đối chiếu với code thì cả 6 bước của phase 4 đều đã có: spec `order-requires-phone`, phần kiểm thanh bước trong `happy-path`, cùng các tài liệu `prd.md`, `api.md`, `design.md`, `acceptance-p0.md`. Mọi tên test mà tài liệu nhắc tới đều tồn tại.
- Kết quả kiểm: Go unit xanh, vitest xanh (304 test), `make lint` và typecheck xanh.
- Postgres dev (`postgres:16-alpine`) bị treo ở `gosu`, chiếm 99% CPU và không in log. Override `nofile` không giúp gì. Chạy bằng uid 70 thì khởi động được, nhưng `DROP DATABASE … WITH (FORCE)` báo `could not signal for checkpoint: Permission denied`, làm hỏng cả 91 test integration. Lúc tắt, Postgres không làm được checkpoint nên bị kill, và volume `sidecup_pgdata` kẹt ở recovery.

## Kết luận
Đây là lỗi môi trường Docker trên máy này (tiến trình trong container không gửi được signal), không phải lỗi code. Stack production `sidecup-tiendouong-*` không bị đụng tới.

## Bước tiếp theo
- Sửa Docker hoặc AppArmor trên máy, rồi chạy lại `make test` có `TEST_DATABASE_URL` và `make e2e`. Postgres dev sẽ tự replay WAL khi chạy lại được bình thường.
- Đánh dấu phase 4 completed sau khi e2e xanh.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
