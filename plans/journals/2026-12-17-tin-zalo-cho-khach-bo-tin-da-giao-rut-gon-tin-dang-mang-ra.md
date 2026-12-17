---
title: "Tin Zalo cho khách: bỏ tin đã giao, rút gọn tin đang mang ra"
date: 2026-12-17
summary: "Khách nhận tối đa hai tin cho đơn thường: tin quán nhận đơn đầy đủ và tin mang ra ba dòng"
---

# Tin Zalo cho khách: bỏ tin đã giao, rút gọn tin đang mang ra

## What happened
Người dùng thử thực tế thấy khách nhận ba tin Zalo cho một đơn: quán nhận, đang mang ra, đã giao. Tin đang mang ra nhắc lại toàn bộ món và tổng, chỉ khác dòng trạng thái.

## Decision
- `orders.notifiesCustomer` bỏ `StatusPaid`: bấm "Đã giao" không xếp tin vào outbox nữa.
- `notifications.RenderCustomerStatus` với `delivering` chỉ in mã đơn, "Trạng thái: Đang mang ra" và link xem đơn (người dùng chọn giữ link để khách mở mã chuyển khoản hoặc xem chi tiết).
- Tin quán nhận, quán từ chối và đơn tự huỷ giữ nguyên dạng đầy đủ. Nhãn `paid` vẫn giữ trong bản đồ nhãn để tin đã xếp trước lúc triển khai vẫn in đúng.
- Nội dung dựng lúc gửi nên tin mang ra đang chờ lúc triển khai cũng ra bản ngắn. Payload outbox không đổi.

## Verification
`go test -race ./...` của API qua; `go vet -tags integration ./internal/app/` qua. Test tích hợp (`TestSellerFlowToPaidStoresCommissionAndIsImmutable` nay chờ outbox `accepted, delivering`) chưa chạy ở máy vì không có `TEST_DATABASE_URL`; CI sẽ chạy.

## Next steps
Commit, mở PR, triển khai `tiendouong` khi người dùng yêu cầu; kiểm tay trên tài khoản Zalo phụ.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
