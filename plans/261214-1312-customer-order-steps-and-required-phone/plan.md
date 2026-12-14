---
title: "Thanh tiến độ đơn đúng nhịp và bắt buộc số điện thoại"
description: "Bước đã tới thì tích xanh ngay; đơn mới phải có SĐT hợp lệ ở cả web và API."
status: in-progress
priority: P1
effort: "4-6h"
branch: master
tags: [customer-order, orders, api, web, phone]
blockedBy: []
blocks: []
created: 2026-12-14
---

# Thanh tiến độ đơn đúng nhịp và bắt buộc số điện thoại

## Tổng quan

Khách phản hồi hai việc sau khi dùng thử:

1. **Thanh 4 bước chậm một nhịp.** Khi khách vừa gửi đơn, bước "Đã gửi" chưa có tích xanh. Khi quán nhận đơn, bước "Quán nhận" vẫn chỉ là vòng tròn nhấp nháy. Nguyên nhân đã kiểm trong `apps/web/src/features/customer-order/components/status-steps.tsx:16`: điều kiện `done = i < current` chỉ tích các bước *trước* trạng thái hiện tại, còn bước của chính trạng thái hiện tại thì bị vẽ thành "đang chờ".
2. **Bắt buộc nhập số điện thoại.** Người giao cần số để gọi khách khi mang nước tới. Quyết định cũ ở `prd.md` P0-11 là "không bắt buộc"; plan này đảo lại quyết định đó theo yêu cầu khách.

Nguồn: phản hồi của khách và bản brainstorm ngày 2026-12-14 trong phiên làm việc này.

## Quyết định đã chốt (2026-12-14)

1. **Ngữ nghĩa thanh bước.** Bước nào trạng thái đơn đã đạt tới thì tích xanh. Bước kế tiếp là bước "đang chờ" (vòng nhấp nháy, `aria-current="step"`). Đơn `paid` thì tích cả bốn bước, không còn bước đang chờ.
2. **Chặn SĐT ở cả web và API.** Web khoá nút "Đặt nước" khi ô trống. API trả `422 VALIDATION` với field `phone` khi thiếu số, rỗng hoặc chỉ có khoảng trắng. Theo mã nguồn, chỉ web của mình gọi `POST /api/t/{token}/orders`.
3. **Không migration.** Cột `orders.customer_phone` vẫn cho phép NULL, vì `ClearCustomerPhone` xoá SĐT của đơn cũ sau 90 ngày. Mọi chỗ đang xử lý đơn không có số (màn người bán không có link `tel:`, `notify_zalo=false`, không gửi tin khách) giữ nguyên.
4. **Quy tắc định dạng giữ nguyên.** 10 chữ số, bắt đầu bằng 0, bỏ khoảng trắng, dấu chấm, gạch; `+84`/`84` đổi thành `0`.

## Phases

| # | Phase | Status |
|---|-------|--------|
| 1 | [Thanh bước tích đúng nhịp](./phase-01-status-steps.md) | Done |
| 2 | [API bắt buộc SĐT](./phase-02-api-required-phone.md) | Done |
| 3 | [Web bắt buộc SĐT](./phase-03-web-required-phone.md) | Done |
| 4 | [E2E và tài liệu](./phase-04-e2e-and-docs.md) | In progress |

Phase 1 độc lập với các phase còn lại. Phase 2 và 3 sửa hai app khác nhau nên làm song song được. Phase 4 chạy sau cùng, khi cả 1, 2 và 3 đã xong.

## Không làm

- Không đổi nhãn bốn bước, tiêu đề trạng thái (`status-copy.ts`) hay luồng của người bán.
- Không kiểm số có tài khoản Zalo hay không.
- Không điền bù SĐT cho đơn cũ, không đổi lịch xoá SĐT sau 90 ngày.
- Không đổi cách hiển thị đơn không có số ở màn người bán (đơn cũ đã bị xoá số vẫn tồn tại).

## Tiêu chí nghiệm thu

- [ ] Thanh bước hiển thị đúng bảng ở phase 1 cho cả bốn trạng thái `sent`, `accepted`, `delivering`, `paid`, có test component riêng.
- [ ] `POST /api/t/{token}/orders` không có `phone`, hoặc `phone` rỗng hay chỉ khoảng trắng, trả `422` với `details.fields.phone`; không tạo đơn, không ghi outbox.
- [ ] Giỏ khách: ô ghi "Số điện thoại", không còn "(không bắt buộc)"; ô trống thì nút "Đặt nước" bị khoá và hiện lý do; rời ô khi còn trống thì báo lỗi dưới ô.
- [ ] SĐT đã lưu trong `localStorage.sc_phone` vẫn tự điền.
- [ ] `make test`, `make lint` và `make e2e` đều xanh.
- [ ] `prd.md` P0-11, `docs/api.md`, `docs/design.md`, `docs/acceptance-p0.md` mô tả đúng hành vi mới.

## Rủi ro

- **Nhiều test đang đặt đơn không kèm số.** Có khoảng 15 lần bấm "Đặt nước" trong `customer-menu/page.test.tsx` và helper `campaignOrder` trong `campaigns_integration_test.go`. Cách xử lý được ghi trong phase 2 và phase 3: thêm số mặc định vào helper và `beforeEach`, không nới điều kiện.
- **Tab cũ còn mở với bản web cũ.** Khách có tab mở từ trước khi deploy, bỏ trống số rồi bấm đặt, sẽ nhận lỗi `422` hiện dưới ô SĐT. Lỗi này tự giải thích; khách nhập số và đặt lại được.
