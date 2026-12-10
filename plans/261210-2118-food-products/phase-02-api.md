---
phase: 2
title: "API: món, loại, menu, trang khách, đơn, tin Zalo"
status: completed
priority: P1
effort: "0.75d"
dependencies: [1]
---

# Phase 2: API

## Mục tiêu

API nhận và trả đồ ăn đúng hợp đồng trong `plan.md`, áp giá riêng theo menu cho loại `none`, chụp dòng đơn đồ ăn không có nhiệt độ, đổi giới hạn số lượng thành tối đa 50 món mỗi đơn và ghi từng dòng kèm giá vào tin Zalo gửi khách.

## File

- Sửa: `apps/api/internal/features/products/{dto.go,service.go,repository.go,handler.go}`
- Sửa: `apps/api/internal/features/menus/{dto.go,service.go,repository.go}`
- Sửa: `apps/api/internal/features/menu/repository.go` (giá theo menu), và DTO khách trong `apps/api/internal/features/menu/service.go` nếu nó tự dựng view
- Sửa: `apps/api/internal/features/orders/{pricing.go,pricing_test.go,dto.go,service.go}`
- Sửa: `apps/api/internal/features/notifications/{enqueuer.go,message.go,message_test.go}`
- Sửa: `docs/api.md`

## Các bước

### Món và loại (`products`)

- [ ] `View` thêm `Kind string \`json:"kind"\``; `ToView` điền từ `Product.Kind`.
- [ ] `UpsertReq` thêm `Kind *string \`json:"kind" validate:"omitempty,oneof=drink food"\``.
  - `Create`: thiếu thì `drink`.
  - `Update`: thiếu thì giữ. Đổi sang giá trị khác khi món đã có loại → `apperr.Field("kind", "Bỏ hết loại trước khi đổi Đồ uống/Đồ ăn")`. Đếm loại trong cùng transaction.
  - `apply`: `kind == food` thì `HasSweet = false`. Thêm `"kind"` vào map `Updates`.
- [ ] `checkTemperature` nhận `cold`, `hot`, `none`; giá trị lạ vẫn `404 VARIANT_NOT_FOUND` như cũ.
- [ ] `PutVariant`:
  - Đọc món trước, rồi kiểm loại khớp kind: đồ ăn chỉ `none`, đồ uống chỉ `cold`/`hot`; sai → `apperr.Field("temperature", "Đồ ăn chỉ có một giá")` hoặc `"Đồ uống chỉ có loại lạnh hoặc nóng"`.
  - Loại `none`: bỏ yêu cầu `volume_ml`, ép `VolumeML = nil`, `HasIce = false`. Loại `cold`/`hot` giữ kiểm `volume_ml` 1..5000 như cũ.
- [ ] `clearMenuPrices`: ánh xạ cột theo loại (`cold` → `cold_price`, `hot` → `hot_price`, `none` → `price`). Gom ánh xạ này vào một hàm nhỏ để menus và products không lặp `CASE`.

### Menu (`menus`)

- [ ] `dto.go`: item thêm `Price *int64 \`json:"price"\`` ở cả input lẫn view; chú thích "giá riêng của đồ ăn trong menu này; null dùng giá Bảng giá".
- [ ] `service.go`: kiểm `validPrice(it.Price)` cùng hai giá kia; gán vào `Item`.
- [ ] `repository.go`: SELECT và bản sao menu (`duplicate`) mang theo cột `price`.

### Trang khách (`menu`)

- [ ] `VisibleProducts`: đổi biểu thức giá thành `COALESCE(CASE v.temperature WHEN 'cold' THEN mi.cold_price WHEN 'hot' THEN mi.hot_price ELSE mi.price END, v.price)`.
- [ ] Kiểm view khách và `menu.updated` trả loại `none` nguyên dạng (`temperature: "none"`, `volume_ml: null`, `has_ice: false`) và `has_sweet: false` cho đồ ăn. Không cần thêm `kind` vào view khách: web suy ra từ loại.

### Đơn (`orders`)

- [ ] `LineReq.Temperature`: `oneof=cold hot none`. `LineReq.Qty`: `validate:"gte=1"`, bỏ `lte=20`. Giữ `max=30` dòng của `items`.
- [ ] Thay `MaxQtyPerLine = 20` bằng `MaxItemsPerOrder = 50`. Sau khi gộp dòng, cộng `qty` mọi dòng; vượt 50 → `apperr.Field("items", "Tối đa 50 món mỗi đơn")`. Bỏ lỗi "Tối đa %d ly mỗi món" theo từng dòng. Cộng dồn bằng int64 và dừng ngay khi vượt, để `qty` cực lớn không tràn số.
- [ ] Khi chụp dòng: `Temperature = nil` nếu loại là `none`, còn lại giữ như cũ. `VolumeML` của `none` vốn nil.
- [ ] Tách phần tạo nhãn một dòng trong `Summary()` thành `OrderItem.Label()` ("1 Cà phê sữa (lạnh, 500ml, ít ngọt)", đồ ăn "1 Bánh mì"). `Summary()` dùng lại `Label()`, đầu ra không đổi.
- [ ] Thêm `OrderItems.Lines() []string`: mỗi dòng `Label() + ": " + reports.FormatVND(LineTotal)` (gói `reports` không import `orders`, nên không vòng import).
- [ ] `pricing_test.go`:
  - Thay `TestMergeLinesQtyLimitAppliesAfterMerge` bằng test giới hạn theo đơn: gộp `15 + 6` được nhận (không còn trần 20 mỗi dòng); một dòng 50 được nhận; 30 Bánh mì + 21 Cà phê (hai dòng) bị từ chối ở `items`; một dòng `qty` rất lớn bị từ chối mà không tràn số.
  - Thêm đồ ăn `Priced{Temperature: "none", ...}`: đặt có và không có `temperature` đều ra một dòng không có `Temperature`, `VolumeML`; gửi `sweet` hoặc `ice` cho đồ ăn → lỗi ở `items[i].sweet` / `items[i].ice`.
  - `Summary()` của đơn "1 Bánh mì" + "1 Cà phê sữa lạnh 500ml" ra `"1 Bánh mì, 1 Cà phê sữa (lạnh, 500ml)"`; `Lines()` ra `["1 Bánh mì: 30.000đ", "1 Cà phê sữa (lạnh, 500ml): 25.000đ"]`.

### Tin Zalo gửi khách (`notifications`)

- [ ] `Payload` thêm `ItemLines []string \`json:"item_lines,omitempty"\``; `orders.Service.notification` điền `o.Items.Lines()`. `ItemsSummary` giữ nguyên.
- [ ] `RenderCustomerStatus`: in từng phần tử `ItemLines` trên một dòng, sau "Trạng thái" và trước "Tổng". Payload cũ không có `item_lines` in như trước.
- [ ] Đọc `apps/api/internal/features/zalo` xem tin có giới hạn độ dài không. Nếu có, chỉ in số dòng vừa giới hạn rồi thêm "… và N món khác".
- [ ] `message_test.go`: tin có hai dòng món đúng thứ tự trước "Tổng"; payload không có `item_lines` ra đúng chuỗi cũ.
  - Đồ ăn hết → `PRODUCT_UNAVAILABLE`.

### Tài liệu

- [ ] `docs/api.md`: view và body món thêm `kind`; route loại ghi `cold`/`hot`/`none` và luật khớp kind; body menu thêm `price`; dòng đặt `temperature ∈ {cold, hot, none}`, `qty ≥ 1`, tổng ≤ 50 món mỗi đơn (thay "1..20" ở dòng 82); payload notifier thêm `item_lines` (cạnh `items_summary` ở dòng 187–191); dòng đơn đồ ăn không có `temperature`/`volume_ml`.

## Kiểm chứng

- `cd apps/api && go test ./...` (kèm `TEST_DATABASE_URL` cho integration).
- `make lint`.
- Gọi tay trên dev: tạo món `kind: food`, `PUT .../variants/none {price: 30000}`, `PUT .../variants/cold` trên món đó trả 422, đổi `kind` khi đã có loại trả 422, `GET /api/t/DEVTEST001` có món với loại `none`, đặt 25 Bánh mì trả 201, đặt 51 món trả 422.

## Rủi ro

- Validator `oneof` với con trỏ rỗng: giữ `omitempty` để dòng đồ ăn thiếu `temperature` vẫn hợp lệ.
- Thêm `kind` vào `UpsertReq` khiến web cũ vẫn chạy (trường tuỳ chọn), nhưng web mới gửi `kind` tới API cũ sẽ bị từ chối vì API chặn trường lạ: deploy API trước hoặc cùng web.
