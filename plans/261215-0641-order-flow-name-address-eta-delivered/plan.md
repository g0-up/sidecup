---
title: "Tên, địa chỉ, số phút pha và bước giao đơn gọn hơn"
description: "Giỏ hàng thêm tên và địa chỉ; người bán nhập số phút khi nhận đơn và chỉ còn Đã giao / Không gặp khách; khách chọn cách trả sau khi quán nhận; đổi lời báo khi quán từ chối."
status: completed
priority: P1
effort: "2d"
branch: feat/order-flow-name-address-eta
tags: [orders, payments, api, web, migration]
blockedBy: []
blocks: []
created: 2026-12-15
---

# Tên, địa chỉ, số phút pha và bước giao đơn gọn hơn

## Tổng quan

Sáu thay đổi trên luồng đặt nước, đã chốt trong buổi brainstorm ngày 2026-12-15. Máy trạng thái đơn, luồng tự huỷ sau 5 phút và cách tính hoa hồng giữ nguyên.

| # | Thay đổi | Phase |
|---|---|---|
| 1 | Giỏ hàng thêm ô Tên khách, không bắt buộc | 1, 2, 3 |
| 2 | Giỏ hàng thêm ô Địa chỉ, không bắt buộc, nằm giữa Tên và Số điện thoại | 1, 2, 3 |
| 3 | Đơn `delivering` chỉ còn hai nút chính "Đã giao" và "Không gặp khách", kèm nút phụ "Xem mã QR" | 1, 3 |
| 4 | "Nhận đơn" mở popup nhập số phút; trang đơn của khách đếm lùi mỗi phút | 1, 2, 3 |
| 5 | Lời báo khi quán từ chối đổi sang "Xin lỗi quý khách, món đang tạm hết" | 1, 2, 3 |
| 6 | Phần chọn cách trả tiền chỉ hiện sau khi quán nhận đơn | 1, 2 |

## Quyết định đã chốt (2026-12-15)

1. Tên và địa chỉ đều không bắt buộc. Cả hai chỉ có trong view của người bán, không có trong API công khai của đơn và không có trong tin Zalo.
2. Số phút chỉ hiện trên trang đơn và tự đếm lùi phía trình duyệt. Không gửi Zalo mỗi phút. Người bán không sửa được số phút sau khi đã nhận đơn.
3. "Đã giao" chuyển đơn sang `paid`. Người bán không chọn cách thu nữa; server tự ghi `payment_method` theo lựa chọn của khách: `transfer` nếu khách chọn chuyển khoản, còn lại là `cash`. Lý do: ràng buộc CHECK trong `000001_init.up.sql` bắt đơn `paid` phải có `payment_method`, và báo cáo cùng hoa hồng không đọc cột này.
4. Nút phụ "Xem mã QR" chỉ mở mã VietQR cho khách quét, không chuyển trạng thái đơn.
5. Lời báo mới chỉ áp cho đơn `rejected`. Đơn tự huỷ và đơn khách tự huỷ giữ lời cũ.

## Phases

| # | Phase | Status |
|---|-------|--------|
| 1 | [API: cột mới, số phút khi nhận, Đã giao, chọn cách trả sau khi nhận](./phase-01-api-order-fields.md) | Completed |
| 2 | [Web khách: giỏ hàng và trang đơn](./phase-02-web-customer-order.md) | Completed |
| 3 | [Web người bán: bảng đơn](./phase-03-web-seller-board.md) | Completed |
| 4 | [E2E và tài liệu](./phase-04-e2e-and-docs.md) | Completed |

Phase 2 và 3 phụ thuộc phase 1 và cùng sửa `apps/web/src/shared/api/orders.ts` cùng thư mục `apps/web/src/mocks`, nên làm tuần tự. Phase 4 chạy sau cùng.

## Ngoài phạm vi

- Sửa số phút sau khi đã nhận đơn.
- Tin Zalo mới hoặc tin nhắc theo phút.
- Đổi lời báo của đơn tự huỷ, đơn khách huỷ, đơn không gặp khách.
- Báo cáo theo tên, địa chỉ hoặc cách thu.

## Tiêu chí hoàn thành

- [ ] Đặt đơn không nhập tên và địa chỉ vẫn thành công; có nhập thì thẻ đơn của người bán hiện đủ, còn `GET` đơn công khai không trả hai trường này.
- [ ] Thứ tự ô trong giỏ: Tên, Địa chỉ, Số điện thoại; ô Địa chỉ có chữ gợi ý "Toà 21 Bv 108, Số 11 Hàn Thuyên...".
- [ ] Đơn `delivering` có hai nút chính và một nút phụ xem mã QR; "Đã giao" đưa đơn sang `paid` với `payment_method` suy ra từ lựa chọn của khách.
- [ ] "Nhận đơn" mở popup số phút; nhập 15 thì trang khách hiện khoảng 15 phút và giảm dần mỗi phút mà không cần tải lại.
- [ ] Đơn `rejected` hiện đúng tiêu đề và nội dung mới.
- [ ] Đơn `sent` không hiện phần chọn cách trả; sang `accepted` thì hiện, chọn chuyển khoản là thấy mã ngay.
- [ ] Test Go, test web và e2e đều xanh.

## Rủi ro

- Phiên bản web cũ còn mở trên máy người bán vẫn gửi `payment_method` khi chuyển sang `paid` và không gửi `eta_minutes` khi nhận đơn. API phải chấp nhận cả hai: `payment_method` gửi lên thì bỏ qua, thiếu `eta_minutes` thì dùng giá trị cài đặt chung.
- Phiên bản web cũ của khách có thể gọi chọn cách trả khi đơn còn `sent` và nhận 409. Trang đã xử lý 409 bằng cách tải lại đơn, nên không cần thêm gì.

<!-- slug: order-flow-name-address-eta-delivered -->
