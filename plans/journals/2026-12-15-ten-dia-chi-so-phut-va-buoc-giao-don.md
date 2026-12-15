---
title: Tên, địa chỉ, số phút hẹn và bước giao đơn gọn hơn
date: 2026-12-15
summary: Giỏ hàng thêm tên và địa chỉ; người bán hẹn số phút khi nhận đơn và chỉ còn Đã giao / Không gặp khách; khách chọn cách trả sau khi quán nhận; lời báo mới khi quán từ chối
---

# Tên, địa chỉ, số phút hẹn và bước giao đơn gọn hơn

## What happened
- Nhánh `feat/order-flow-name-address-eta`, chưa commit. Plan: `plans/261215-0641-order-flow-name-address-eta-delivered/`.
- Migration `000016_order_customer_fields` thêm ba cột NULL `orders.customer_name`, `orders.customer_address`, `orders.eta_minutes` (CHECK 1..60).
- Giỏ hàng có ô Tên và Địa chỉ không bắt buộc, xếp trên ô Số điện thoại. Hai trường này chỉ có trong view người bán và bị xoá cùng SĐT sau 90 ngày.
- "Nhận đơn" mở hộp nhập số phút (điền sẵn cài đặt thời gian pha). Trang đơn ghi "Quán đang pha, còn khoảng N phút" và tự đếm lùi phía trình duyệt.
- Đơn `delivering` chỉ còn "Đã giao" và "Không gặp khách", kèm nút phụ "Xem mã QR" không đổi trạng thái.
- Nhóm chọn cách trả chỉ hiện sau khi quán nhận đơn; `POST /api/orders/{id}/payment-preference` trả `409 ORDER_NOT_ACCEPTED` khi đơn còn `sent`.
- Đơn `rejected` ghi "Xin lỗi quý khách, món đang tạm hết" và lời hẹn liên hệ trong 5 phút; nhãn tin Zalo và câu hỏi lại của người bán đổi theo.
- Tài liệu: `docs/api.md`, `docs/acceptance-p0.md`, `docs/design.md`, `docs/runbook.md`, `docs/review.md`.

## Decision
- "Đã giao" chuyển đơn sang `paid` và server tự ghi `payment_method` theo lựa chọn của khách (chuyển khoản, còn lại là tiền mặt), vì CHECK của DB bắt đơn `paid` có phương thức mà báo cáo và hoa hồng không đọc cột này. `payment_method` do tab người bán bản cũ gửi lên vẫn được nhận nhưng bị bỏ qua.
- `PaidInputs` khoá dòng đơn (`FOR UPDATE OF o`): lượt review chỉ ra khách có thể chọn chuyển khoản đúng lúc người bán bấm "Đã giao", làm đơn ghi tiền mặt.
- Không gửi Zalo theo phút và không cho sửa số phút sau khi nhận đơn, theo yêu cầu.
- Tên và địa chỉ là dữ liệu cá nhân nên dùng chung lịch xoá 90 ngày của SĐT.

## Verification
- Go: `make test-integration` xanh trên Postgres tạm (21 gói), `go vet` và `golangci-lint` sạch.
- Web: 346 test vitest xanh, eslint và tsc sạch.
- E2E trên stack compose dựng từ nhánh này: 24 spec xanh trên Chromium. WebKit không khởi động được trên máy này vì thiếu thư viện hệ thống.
- Postgres của stack thử chạy trên tmpfs qua file override, vì volume dev `sidecup_pgdata` đang ở trạng thái khôi phục dở từ 2026-12-14 và container Postgres cần `apparmor=unconfined` trên máy này.

## Next steps
- Commit khi người dùng yêu cầu.
- Lên bản API trước hoặc cùng lúc với web; sao lưu DB từng khách trước migration 000016 (`docs/runbook.md`).
- Chạy lại e2e trên WebKit ở CI hoặc máy có đủ thư viện.
