---
title: "Chiến dịch ưu đãi mở rộng được (4 loại)"
description: "Engine ưu đãi thuần theo registry, áp một ưu đãi mỗi đơn, khoá dòng chiến dịch khi đặt, báo giá dùng chung, trang người bán và giỏ khách."
status: in_progress
priority: P1
effort: "6-8d"
branch: master
tags: [campaigns, orders, pricing, api, web, migration]
blockedBy: []
blocks: []
created: 2026-12-11
---

# Chiến dịch ưu đãi mở rộng được

## Tổng quan

Người bán tạo ưu đãi thuộc một trong bốn loại: `buy_get`, `item_discount`, `order_discount` và `bundle_price`, rồi gán cho từng quán. Khách tự chọn tối đa một ưu đãi trong giỏ. Server là nơi duy nhất tính giá; báo giá và đặt đơn gọi chung một hàm. Hoa hồng, doanh thu và VietQR tính trên tổng sau giảm.

Plan này viết để giao cho executor yếu hơn chạy theo `--advice`. Mỗi task có file đích, các bước, tiêu chí thành công và lệnh kiểm. Mỗi phase có Failure Protocol riêng.

Nguồn đã chốt:
- [Thiết kế mở rộng](../reports/261211-0028-brainstorm-sales-campaigns-extensible-design.md)
- [Yêu cầu sản phẩm](../reports/brainstorm-261210-2347-sales-campaigns.md)
- [Rà soát kỹ thuật](../reports/261211-0003-brainstorm-sales-campaigns-tech-review.md)

## Quyết định đã chốt (2026-12-11)

1. **Chọn món.** Đơn vị món xếp theo đơn giá giảm dần; giá bằng nhau thì theo thứ tự dòng. Món được giảm là món rẻ nhất trong từng bộ. Khi A ≠ B, ô tặng lấy món B đắt nhất.
2. **Mức tối thiểu.** Đơn có ưu đãi phải trả tối thiểu 10.000đ sau giảm. Phần giảm bị cắt cho vừa; nếu cắt về 0 thì ưu đãi coi là chưa đủ điều kiện. Đơn có subtotal dưới 10.000đ không bao giờ được giảm.
3. **`expected_total`.** Bắt buộc với đơn có `campaign_id`, không gửi với đơn thường.
4. **Báo giá có đếm lượt.** Báo giá đếm lượt bằng COUNT nhưng không khoá; độ đúng đến từ lỗi 409 lúc đặt. Danh sách ưu đãi trên menu không đếm lượt.
5. **`item_discount` với `max_qty`.** Giảm cho các ly đắt nhất.
6. **Cắt về mức 10.000đ.** Không báo riêng cho khách; khách chỉ thấy số tiền giảm thực tế.
7. **Rate limit báo giá.** 60 lần mỗi khách và 600 lần mỗi IP mỗi phút, tách khỏi limiter của POST đơn.
8. **Trạng thái trên danh sách người bán.** Chỉ xét bật/tắt, khoảng ngày và lượt dùng. Ưu đãi đang bật nhưng ngoài khung giờ vẫn hiện "Đang chạy".

## Phases

| # | Phase | Status |
|---|-------|--------|
| 1 | [DB và Writer đơn hàng](./phase-01-db-and-order-writer.md) | Completed |
| 2 | [Khối dựng engine promo](./phase-02-promo-building-blocks.md) | Completed |
| 3 | [Engine Evaluate, điều kiện, giới hạn](./phase-03-promo-engine.md) | Completed |
| 4 | [Bốn loại ưu đãi](./phase-04-four-campaign-kinds.md) | Completed |
| 5 | [Lưu trữ và API người bán](./phase-05-campaigns-store-and-api.md) | Completed |
| 6 | [Danh sách ưu đãi trên menu](./phase-06-menu-campaign-list.md) | Completed |
| 7 | [Đặt đơn kèm ưu đãi](./phase-07-order-create-with-campaign.md) | Completed |
| 8 | [Endpoint báo giá](./phase-08-quote-endpoint.md) | Completed |
| 9 | [Hiển thị đơn và tin Zalo](./phase-09-order-views-and-zalo.md) | Completed |
| 10 | [Ưu đãi trong giỏ khách](./phase-10-customer-cart-offers.md) | Completed |
| 11 | [Trang Ưu đãi của người bán](./phase-11-seller-campaign-pages.md) | Completed |
| 12 | [Gate, e2e, docs, thử loại thứ năm](./phase-12-gates-e2e-and-docs.md) | Completed |

Các phase chạy tuần tự; phase N phụ thuộc phase N−1. Riêng phase 11 chỉ cần phase 5 và có thể chạy ngay sau phase 10.

## Ranh giới gói (không được phá)

- `campaigns/promo` là gói thuần. Nó chỉ import thư viện chuẩn và `github.com/google/uuid`.
- `campaigns` import `promo`, `partners` và `platform/*`. Nó không import `menu` hay `orders`.
- `menu` import `campaigns`. `orders` import `campaigns`, `promo` và `menu`.
- Tên loại ưu đãi (`buy_get|item_discount|order_discount|bundle_price`) không được xuất hiện trong `apps/api/internal/features/orders` hay `apps/web/src/features/customer-menu`.

## Tiêu chí thành công

- [x] Đạt đủ 10 tiêu chí nghiệm thu trong báo cáo yêu cầu; được kiểm bằng test tích hợp ở phase 7–9 và e2e ở phase 12. Xem [acceptance-map](reports/acceptance-map.md).
- [x] Mọi ca trong bảng ca bẫy ở phase 2 và phase 4 đều qua, với số kỳ vọng tính sẵn, không tự suy từ code.
- [x] Thêm loại thứ năm trên nhánh nháp chỉ chạm ba file: một file Go, một test và một form người bán. Không cần migration, không sửa `orders` hay trang khách.
- [x] `make test`, `make lint`, `make build` và `cd apps/api && make test-integration` qua đúng như viết. `make size` và `make e2e` qua bằng lần chạy tương đương: build ra thư mục tạm; compose override, không đặt `E2E_DATABASE_URL`; e2e Chromium 21/21. Chi tiết trong [acceptance-map](reports/acceptance-map.md).
- [ ] e2e WebKit: chưa chạy được trên máy này. Phải qua ở CI (`.github/workflows/e2e.yml`), hoặc chạy ở máy sau khi cài `playwright install-deps`, trước khi deploy tiendouong.
- [ ] Sao lưu DB tiendouong trước khi deploy (làm lúc deploy). Các bước đã ghi trong `docs/runbook.md`, khối `000013_campaigns`.

## Ngoài phạm vi

Không làm các phần sau: loyalty, mã giảm giá, cộng dồn nhiều ưu đãi, giới hạn theo từng khách, quà không có trong giỏ, ưu đãi theo nhiệt độ hoặc size, xem trước, báo cáo riêng theo chiến dịch, nhân bản chiến dịch.

## Câu hỏi còn mở

Không còn. Các câu hỏi ở bước kiểm duyệt đã được chốt ngày 2026-12-11 (quyết định 5–8 ở trên).
