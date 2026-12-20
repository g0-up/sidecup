---
phase: 2
title: "Giá bán trên menu, báo giá và đơn"
status: completed
priority: P1
effort: "1.25d"
dependencies: [1]
---

# Phase 2: Giá bán trên menu, báo giá và đơn

## Mục tiêu

Áp đợt giảm đang chạy vào giá ở một chỗ duy nhất cho mỗi đường đi (menu, `catalogOf`). Báo giá và đặt đơn tính voucher trên giá bán. Đơn ghi lại giá gốc, tổng giảm toàn menu và snapshot. Các view đơn và tin Zalo có dòng giảm riêng.

## File

- Sửa `apps/api/internal/features/menu/service.go`: `View`, `UpdatePayload`, `catalogViews`, `Get`
- Sửa `apps/api/internal/features/menu/broadcaster.go`
- Sửa `apps/api/internal/features/products`: thêm `ListPrice` vào `VariantView` (omitempty), hoặc tạo view riêng cho menu nếu `VariantView` còn dùng ở trang người bán
- Sửa `apps/api/internal/features/orders/`:
  - `pricing.go`: `Priced.ListPrice`, `MergeLines` gán `OrderItem.ListPrice`
  - `model.go`: `OrderItem.ListPrice`, các cột `Order.MenuDiscountTotal` và `MenuDiscountSnapshot`, hàm `MenuDiscountOf(items)`
  - `service.go`: `catalogOf(table, md)`, `Create`
  - `campaign.go`: `Quote`
  - `dto.go`: `QuoteView`, `PublicView`, `SellerView`
  - `writer.go`: cột INSERT và `checkMoney`
  - test `pricing_test.go`, `writer_test.go`, `writer_integration_test.go`, `dto_test.go`
- Sửa `apps/api/internal/features/notifications/message.go` (dòng 48–49) và payload, cùng chỗ dựng payload tại `orders/service.go:528`

## Các bước

### Menu

- [x] `Get` và `broadcast` gọi `menudiscounts.ActiveForPartner` và `NextChange` với cùng `now`. Truyền `*Active` vào `catalogViews`. Mỗi loại món có `price` là giá bán; `list_price` chỉ có khi lớn hơn `price`.
- [x] `View` và `UpdatePayload` thêm:
  - `menu_discount: {name, percent, ends_at} | null`;
  - `price_changes_at: time | null`.
- [x] Topping giữ nguyên giá.

### Bảng giá chung

- [x] `catalogOf(table menu.Table, md *menudiscounts.Active)`: `Priced.Price` là giá bán; `Priced.ListPrice` là giá gốc khi lớn hơn giá bán, ngược lại bằng 0.
- [x] `MergeLines` gán `OrderItem.ListPrice` (`json:"list_price,omitempty"`). Công thức `UnitPrice` và `LineTotal` giữ nguyên, nên voucher và mức tối thiểu 10k tự động tính trên giá bán.
- [x] `MenuDiscountOf(items) int64` trả `Σ (ListPrice − UnitPrice) × Qty` của các dòng có `ListPrice`.

### Báo giá

- [x] `Quote` lấy `ActiveForPartner` theo `now`, sau đó gọi `catalogOf(table, md)`. `QuoteView` thêm:
  - `list_subtotal` bằng `subtotal + menuDiscount`;
  - `menu_discount: {name, percent, amount} | null`, chỉ có khi `amount > 0`.
- [x] `subtotal` vẫn là tổng theo giá bán, nên web cũ vẫn đúng.

### Đặt đơn

- [x] Trong transaction của `Create`, gọi `ActiveForPartner(ctx, tx, partnerID, now)` sau `OrderingGate` rồi dùng `catalogOf(table, md)`.
- [x] Ghi `o.MenuDiscountTotal = MenuDiscountOf(items)`. Khi tổng lớn hơn 0, ghi `o.MenuDiscountSnapshot = {id, name, percent}`.
- [x] So `expected_total` mỗi khi request có gửi, kể cả khi không có voucher. Nếu lệch, trả `errCampaignUnavailable(ReasonTotalChanged, "Giá vừa thay đổi, vui lòng xem lại giỏ hàng")`. Đơn không có voucher so với `total`; đơn có voucher giữ phép so đang có.
- [x] Không đổi luật "có voucher thì bắt buộc expected_total".
- [x] Writer:
  - thêm `menu_discount_total` và `menu_discount_snapshot` vào INSERT;
  - `checkMoney` chặn dòng có `ListPrice != 0 && ListPrice <= UnitPrice`;
  - chặn `MenuDiscountTotal != MenuDiscountOf(Items)`;
  - chặn trường hợp snapshot và tổng không cùng có hoặc cùng không;
  - `subtotal` và `total` giữ công thức hiện tại.

### View đơn và Zalo

- [x] `PublicView` và `SellerView` thêm `menu_discount: {name, percent, amount} | null`, dựng từ snapshot và tổng. `items[].list_price` đi theo JSON của `OrderItem`. Đơn cũ trả `null` và không có `list_price`.
- [x] Payload thông báo thêm `MenuDiscountName`, `MenuDiscountPercent` và `MenuDiscountTotal`. `message.go` in dòng `"{name} −{p}%: −{amount}"` trước dòng "Ưu đãi …", chỉ khi `MenuDiscountTotal > 0`.

## Kiểm chứng

- `cd apps/api && ak host gate -- go test ./internal/features/orders/... ./internal/features/menu/... ./internal/features/notifications/...` gồm:
  - `catalogOf` có và không có đợt giảm;
  - topping không giảm;
  - gộp dòng giữ đúng `ListPrice`;
  - báo giá với voucher % và voucher đơn tối thiểu tính trên giá bán; tổng có voucher không dưới 10k;
  - `Create` dùng đồng hồ giả: đợt bắt đầu giữa lúc báo giá và lúc đặt thì trả 409 `total_changed`, đợt kết thúc cũng vậy;
  - `expected_total` đúng thì đơn ghi `list_price`, tổng và snapshot;
  - `checkMoney` từ chối từng kiểu lệch;
  - đơn cũ đọc ra `menu_discount: null`;
  - tin Zalo có và không có dòng giảm;
  - `menu.updated` có `menu_discount` và `price_changes_at`.
- Toàn bộ test hiện có của campaigns, orders và menu vẫn qua mà không sửa kỳ vọng cũ. Nếu test nào phải đổi, chỉ được đổi vì có thêm trường mới.

## Rủi ro và rollback

- `VariantView` được dùng chung với trang người bán: nếu thêm `list_price` vào đó làm lệch trang người bán, hãy tạo kiểu view riêng cho menu khách.
- Rollback: revert commit của phase. Cột DB đã có mặc định nên đơn đã ghi trong lúc chạy vẫn hợp lệ.
