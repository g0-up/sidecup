---
title: "Giảm giá toàn menu"
description: "Người bán tự cấu hình đợt giảm % toàn menu theo quán và khung thời gian (ví dụ Khai trương −5%). Khách thấy banner, giá gạch ngang và một dòng giảm riêng trên giỏ, đơn, tin Zalo và báo cáo chủ quán; vẫn dùng được một voucher tính trên giá đã giảm."
status: completed
priority: P1
effort: "4.5d"
branch: "feat/menu-discount"
tags: [feature, backend, frontend, database, api]
blockedBy: []
blocks: []
created: "2026-12-20T15:23:00.000Z"
---

# Giảm giá toàn menu

Nguồn thiết kế: [brainstorm-261220-menu-discount.md](../reports/brainstorm-261220-menu-discount.md) (hướng B'). Mockup tương tác: https://claude.ai/artifact/DjrZXEEepsiNFcZViTfUzL

## Hợp đồng

**Kết quả**

- Trên trang "Ưu đãi", người bán tạo, sửa, bật/tắt và xoá các đợt "Giảm giá toàn menu". Mỗi đợt có tên, phần trăm, giờ bắt đầu, giờ kết thúc và các quán áp dụng.
- Trong thời gian một đợt đang chạy ở quán, khách thấy:
  - banner "{tên} −p%";
  - giá gốc gạch ngang bên cạnh giá bán;
  - trên giỏ các dòng Giá gốc / {tên} −p% / Ưu đãi / Tổng / "Bạn tiết kiệm".
- Khách vẫn chọn được một voucher. Voucher tính trên giá đã giảm.
- Trang đơn của khách, thẻ đơn của người bán, tin Zalo về đơn và báo cáo hoa hồng gửi chủ quán đều có dòng giảm toàn menu riêng.

**Quyết định của người dùng** (2026-12-20)

1. Giá bán được làm tròn **lên** bội số 500đ và không bao giờ cao hơn giá gốc: `min(gốc, ceil(gốc × (100 − p) / 100 / 500) × 500)`. Ví dụ 25.000đ −5% thành 24.000đ. Nhãn vẫn hiện phần trăm đã cấu hình.
2. Không có cờ "tắt voucher trong đợt giảm".
3. Người bán tự nhập phần trăm từ 1 đến 99, có sẵn các chip 5/10/15/20. Các mốc khác giữ như mockup.
4. Hoa hồng vẫn tính trên `orders.total`, tức số tiền khách thực trả.
5. Báo cáo cho chủ quán có dòng "Giảm giá toàn menu" riêng.

**Ràng buộc**

- Không đổi `promo` engine và schema `campaigns`.
- Không dùng trigger. Đơn chỉ được ghi qua `orders.Writer`.
- Các CHECK hiện có của `orders` vẫn giữ.
- API của khách chỉ được thêm trường, không đổi trường cũ.
- Tiền topping không được giảm.
- Giao diện theo `docs/design.md`.

**Không làm**

- Giảm theo danh mục, theo khung giờ hay theo đơn tối thiểu (hướng D).
- Hai đợt trùng thời gian ở cùng một quán.
- Cờ chặn voucher.
- Tách riêng phần giảm toàn menu trong báo cáo hoa hồng sale.

**Mặc định chọn khi lập plan** (suy ra từ code, không chặn việc làm)

- 409 khi giá đổi giữa lúc xem và lúc đặt dùng lại mã `CAMPAIGN_UNAVAILABLE` với `reason: total_changed`. `customer-menu/page.tsx:200` đã xử lý mã này: giữ voucher đang chọn và tính lại giỏ. Nhờ vậy web không cần thêm nhánh lỗi mới.
- `expected_total` vẫn chỉ bắt buộc khi đơn có voucher, để tab web cũ còn mở không bị từ chối. Khi có gửi thì server luôn so.
- Phần giảm của dòng bằng 0, khi giá rẻ và làm tròn lên trả lại đúng giá gốc, thì dòng đó không ghi `list_price`. Nếu cả đơn không giảm được đồng nào thì đơn không ghi snapshot, đúng với `orders_menu_discount_check`.
- Mã Go nằm ở package mới `internal/features/menudiscounts`. Package này không import `menu`: thông báo cho menu đi qua interface `MenuBroadcaster` giống `campaigns`.

## Kiến trúc

```
Người bán ──CRUD──▶ menudiscounts.Service ──tx: khoá partners FOR UPDATE, chặn trùng──▶ menu_discounts / menu_discount_partners
                               │
                               └── BroadcastPartner(các quán cũ ∪ mới) ──▶ menu.updated

menudiscounts.ActiveForPartner(tx, partner, now) ─┬─▶ menu: variants[].price = giá bán, list_price, menu_discount, price_changes_at
                                                  └─▶ orders.catalogOf: Priced.Price = giá bán, ListPrice
                                                        ├─ Quote: subtotal (giá bán), list_subtotal, menu_discount{amount}, voucher tính trên giá bán
                                                        └─ Create: so expected_total ▶ Writer ghi items[].list_price, menu_discount_total, menu_discount_snapshot
orders.menu_discount_total ──▶ reports (cùng tập đơn đã thu với doanh thu) ──▶ ExportText "Giảm giá toàn menu: −X (n đơn)"
```

Extension trace: tranh luận trong brainstorm có một biến thể đáng tin là giảm theo danh mục (hướng D). Hợp đồng ổn định là `ActiveForPartner` trả về hàm tính giá bán cho một loại món. Nếu làm D, chỉ cần đổi bảng (thêm cột phạm vi) và hàm chọn món. Menu, báo giá, Writer và báo cáo giữ nguyên vì chúng chỉ đọc `list_price` và `menu_discount_total`. Bằng chứng là các test pricing ở phase 2 chỉ đi qua `SoldPrice` và `catalogOf`. Plan này không làm thêm lớp trừu tượng nào cho D.

## Các phase

| # | Phase | Trạng thái | Effort | Phụ thuộc |
|---|-------|------------|--------|-----------|
| 1 | [Migration và API người bán](./phase-01-db-seller-api.md) | Completed | 1d | — |
| 2 | [Giá bán trên menu, báo giá và đơn](./phase-02-pricing-orders.md) | Completed | 1.25d | 1 |
| 3 | [Báo cáo chủ quán](./phase-03-reports.md) | Completed | 0.25d | 2 |
| 4 | [Web người bán](./phase-04-web-seller.md) | Completed | 0.75d | 1 |
| 5 | [Web khách và hiển thị đơn](./phase-05-web-customer.md) | Completed | 0.75d | 2 |
| 6 | [E2E và tài liệu](./phase-06-e2e-docs.md) | Completed | 0.5d | 3, 4, 5 |

Phase 4 có thể chạy song song với 2 và 3 vì chỉ dùng API của phase 1 và chỉ sửa file trong `apps/web`.

## Tiêu chí nghiệm thu

1. CRUD hoạt động. Trả 422 khi phần trăm ngoài 1–99, khi giờ kết thúc không sau giờ bắt đầu, khi không chọn quán nào và khi trùng đợt khác.
2. Banner, giá gạch ngang và nhãn −% chỉ hiện ở quán được gán, trong đúng khung thời gian.
3. Giỏ hiện 4 dòng tiền. Voucher tính trên giá bán. Đơn có voucher vẫn có tổng từ 10.000đ trở lên.
4. Đơn lưu `items[].list_price`, `menu_discount_total` và snapshot. Đơn cũ không đổi.
5. Nếu đợt giảm bắt đầu hoặc kết thúc giữa lúc khách xem và lúc đặt, đơn bị trả 409 `total_changed` và giỏ được tính lại.
6. Topping không được giảm. Giá bán làm tròn lên 500đ và không vượt giá gốc.
7. Báo cáo quán và bản xuất Zalo có dòng "Giảm giá toàn menu" riêng. Công thức doanh thu và hoa hồng không đổi.
8. Các test campaigns, orders và reports hiện có vẫn qua. Có thêm test Go cho pricing, chặn trùng và snapshot, và một Playwright e2e đi từ cấu hình của người bán đến đơn của khách.

## Rủi ro

| Rủi ro | Giảm thiểu |
|--------|------------|
| Hai request song song cùng tạo đợt trùng giờ cho cùng một quán | Trong transaction, khoá các dòng `partners` liên quan bằng `FOR UPDATE`, sắp theo id để tránh deadlock, rồi mới kiểm trùng. Có test integration chạy hai goroutine (phase 1). |
| Menu đang mở giữ giá cũ khi đợt giảm bắt đầu hoặc kết thúc, vì server không phát sự kiện tại mốc giờ | Trả `price_changes_at` để web tự tải lại đúng lúc. `expected_total` là lưới an toàn cuối với 409 (phase 2, 5). |
| Web và API làm tròn khác nhau | Web không tự tính giá bán mà luôn dùng `price` và `list_price` từ server. Chỉ phần xem trước trong form người bán tính lại, và phần đó có test soi gương với bảng ví dụ của `SoldPrice` (phase 2, 4). |
| Đơn có phần trăm giảm cao mà không có voucher có tổng dưới 10.000đ | Đã chấp nhận trong brainstorm: mức tối thiểu 10k chỉ áp khi đơn dùng voucher. Ghi rõ trong docs/api.md (phase 6). |
| Writer ghi lệch giữa các dòng và tổng | `checkMoney` kiểm `menu_discount_total = Σ (list_price − unit_price) × qty`, `list_price > unit_price` khi có, và snapshot phải đi cùng tổng (phase 2). |

## Chưa kiểm chứng

- Khách có thực sự nhận ra mình đang được giảm không. Cách kiểm rẻ nhất: cho 3–5 khách xem bản chạy thật sau phase 5 và hỏi "đơn này được giảm bao nhiêu".

## Câu hỏi còn mở

Không còn.
