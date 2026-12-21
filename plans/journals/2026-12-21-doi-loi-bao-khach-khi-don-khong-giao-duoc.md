---
title: "Đổi lời báo khách khi đơn không giao được"
date: 2026-12-21
summary: Trang theo dõi đơn của khách, trạng thái "Không giao được", đổi dòng giải thích sang lời báo shipper không liên lạc được và quán đã nhắn Zalo.
---

# Đổi lời báo khách khi đơn không giao được

## Chuyện gì đã xảy ra

Người bán muốn đổi dòng giải thích dưới tiêu đề "Không giao được" trên trang theo dõi đơn của khách. Câu cũ "Người bán không tìm thấy bạn tại bàn. Bạn chưa phải trả tiền." không còn đúng với cách giao bằng shipper.

## Thay đổi

- `apps/web/src/features/customer-order/components/closed-notice.tsx`: nội dung mục `failed` đổi thành "Shipper không liên lạc được với Quý khách, Quán đã liên hệ với Quý khách qua Zalo, vui lòng kiểm tra tin nhắn." Tiêu đề "Không giao được" giữ nguyên.

Nhãn trạng thái ngắn, lời báo các trạng thái đóng khác (`rejected`, `cancelled`) và phần API không đổi.

## Kiểm tra

- `vitest run src/features/customer-order`: 52/52 test qua.
- `tsc -b` và `eslint` trên file đã sửa không báo lỗi.
- Chưa chạy Playwright e2e và chưa xem trực tiếp trên trình duyệt.

## Điều cần biết

Hệ thống không tự gửi tin Zalo khi đơn chuyển sang `failed`: `notifiesCustomer` trong `apps/api/internal/features/orders/statemachine.go` chỉ báo khách ở `accepted`, `delivering`, `rejected` và đơn tự huỷ. Câu "Quán đã liên hệ với Quý khách qua Zalo" vì vậy chỉ đúng khi người bán tự nhắn khách.

## Bước tiếp theo

Thay đổi nằm trên nhánh `feat/failed-delivery-notice-copy`, chờ gộp vào `master`. Nếu muốn câu "Quán đã liên hệ qua Zalo" luôn đúng thì cần thêm tin Zalo tự động cho trạng thái `failed`.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
