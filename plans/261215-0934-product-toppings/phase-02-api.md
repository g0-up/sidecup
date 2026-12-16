---
phase: 2
title: "API: topping, gắn vào món, menu, giá đơn"
status: pending
priority: P1
effort: "1.25d"
dependencies: [1]
---

# Phase 2: API

## Mục tiêu

Người bán quản lý topping và gắn topping vào món qua API; menu của khách trả topping đang bật của từng món; đặt đơn và báo giá nhận topping kèm số lượng, tính tiền đúng, và ưu đãi vẫn chỉ giảm trên giá món.

## File

<!-- Updated: Red Team Session 1 - thêm writer.go và hàm kiểm URL ảnh dùng chung -->

- Tạo `apps/api/internal/features/toppings/{dto.go,service.go,handler.go}`
- Sửa `apps/api/internal/platform/httpx/` (thêm hàm kiểm URL ảnh https dùng chung, kèm test)
- Sửa `apps/api/internal/app/router.go`
- Sửa `apps/api/internal/features/products/{dto.go,service.go,repository.go}`
- Sửa `apps/api/internal/features/menu/{repository.go,service.go,broadcaster.go}`
- Sửa `apps/api/internal/features/orders/{pricing.go,model.go,service.go,writer.go}`
- Test: `apps/api/internal/features/orders/{pricing_test.go,campaign_test.go,writer_test.go,writer_integration_test.go,dto_test.go}`, test tích hợp HTTP trong `apps/api/internal/app/` (theo mẫu các file test món và danh mục ở đó)

Không sửa: `orders/campaign.go` (`cartOf`) và `campaigns/promo/*`. Hai chỗ này đã đúng khi `UnitPrice` giữ là giá món. Câu gợi ý "Mua thêm … để dùng ưu đãi" giữ nguyên chữ (người dùng đã chọn không thêm lời giải thích).

## Các bước

### Package `toppings`

- [x] `dto.go`: `View{id, name, price, image_url, active, sort, product_count}`; `UpsertReq{Name required,max=100; Price gte=0,lte=10000000; ImageURL omitempty,max=500; Sort gte=-10000,lte=10000}`; `ActiveReq{Active *bool required}`.
- [x] `service.go`: `List` (chưa lưu trữ, `ORDER BY sort, lower(name), id`), `Create`, `Update`, `SetActive`, `Archive`. Tên trim, rỗng thì lỗi field `name`.
- [x] `product_count` chỉ đếm món chưa lưu trữ: `JOIN products p ON p.id = pt.product_id AND p.archived_at IS NULL`, theo đúng cách `categories/repository.go` đang đếm `product_count`.
- [x] URL ảnh: chuyển đoạn kiểm trong `products.apply` (parse URL, `Scheme == "https"`, `Host != ""`) thành một hàm trong `internal/platform/httpx`; `products.apply` và `toppings` cùng gọi hàm đó, giữ nguyên thông báo "Đường dẫn ảnh phải bắt đầu bằng https://". Không để `toppings` import `products` hay ngược lại.
- [x] `Archive`: trong một transaction, khoá dòng topping (`FOR UPDATE`, `archived_at IS NULL`), xoá mọi dòng `product_toppings` của nó, ghi `archived_at = now()`. Topping đã lưu trữ coi như không tồn tại (404 `TOPPING_NOT_FOUND`) ở mọi thao tác.
- [x] Mọi thao tác ghi thành công gọi `MenuBroadcaster.BroadcastAll(ctx)` (khai báo interface trong package, như `products` và `categories`).
- [x] `handler.go`: `RegisterSeller` với năm route trong [Hợp đồng API](./plan.md#hợp-đồng-api); mã trả về của `DELETE` giống `DELETE /products/:id`.
- [x] `router.go`: dựng `toppings.NewHandler(toppings.NewService(d.DB, menuCast))` và `RegisterSeller(seller)` cạnh `categoriesH`, trong nhóm đã có `SellerAuth`.
- [x] Ảnh: không thêm endpoint. Web gọi `POST /api/seller/products/images` rồi gửi URL nhận được vào `image_url`.

### Gắn topping vào món (`products`)

- [x] `UpsertReq.ToppingIDs *[]uuid.UUID` (`json:"topping_ids"`; nil = giữ nguyên, `[]` = bỏ hết). `View.ToppingIDs []uuid.UUID` luôn là mảng, theo `sort, lower(name), id` của topping, không gồm topping đã lưu trữ (topping đang tắt vẫn có để form món hiện đúng).
- [x] `repository.go`: `toppingsByProduct` và `syncToppings` theo mẫu `categoriesByProduct`/`syncCategories`; `lockToppings` theo mẫu `lockCategories` nhưng chỉ đếm dòng `archived_at IS NULL`. Tất cả bằng SQL thô trên bảng `toppings` và `product_toppings`; `products` không import package `toppings`.
- [x] `syncLinks`: thêm nhánh `ToppingIDs`; số dòng khoá được khác số mã gửi lên thì lỗi field `topping_ids` "Có topping không tồn tại".
- [x] `List` và `view` điền `ToppingIDs`.
- [x] `Archive` của món giữ nguyên dòng nối (món đã lưu trữ không lên menu, và `product_count` ở trên đã bỏ qua món đã lưu trữ).

### Menu của khách (`menu`)

- [x] `repository.go`: `MenuProduct` thêm `Toppings []toppings.Topping`. `VisibleProducts` thêm một câu truy vấn lấy mọi cặp (món, topping) của các món đang hiện, lọc `t.active AND t.archived_at IS NULL`, sắp `t.sort, lower(t.name), t.id`. Tổng cộng ba câu, không N+1.
- [x] `service.go`: `ProductView.ToppingIDs []uuid.UUID` (luôn là mảng); `ToppingView{id, name, price, image_url}`; `catalogViews` trả thêm danh sách topping không trùng (theo thứ tự trên), dựng từ `ps` nên không truy vấn thêm. `View.Toppings` và `UpdatePayload.Toppings` luôn là mảng. `catalogViews` có hai nơi gọi (`menu/service.go` và `menu/broadcaster.go`): sửa cả hai.
- [x] `broadcaster.go`: điền `Toppings` vào payload `menu.updated`.

### Giá và dòng đơn (`orders`)

<!-- Updated: Red Team Session 1 - kiểm số lượng từng phần tử, lỗi 409 kèm cặp món–topping, khoá gộp sắp theo mã topping, định dạng nhãn -->
<!-- Updated: Validation Session 1 - số lượng topping tính cho mỗi món, tối đa 10; nhãn ghi "mỗi món:" khi dòng có từ 2 món -->

- [x] `model.go`: `OrderTopping{ID uuid, Name string, Price int64, Qty int}` (json `id,name,price,qty`); `OrderItem.Toppings []OrderTopping` với `json:"toppings,omitempty"` để dòng không có topping giữ đúng dạng JSON cũ.
- [x] `pricing.go`: hằng `MaxToppingQty = 10`. `ToppingReq{ID uuid validate:"required"; Qty int validate:"gte=1,lte=10"}`; `LineReq.Toppings []ToppingReq` (`json:"toppings"`, `validate:"omitempty,max=50,dive"`). Số lượng âm, 0 hoặc trên 10 bị binder từ chối 422 ở `items[i].toppings[j].qty` trước khi vào `MergeLines`, nên phép cộng phía dưới không tràn số. `Priced.Toppings []PricedTopping{ID, Name, Price}` theo thứ tự menu.
- [x] `service.go`: `catalogOf` điền `Priced.Toppings` từ `MenuProduct.Toppings` cho mọi loại của món.
- [x] `MergeLines`, sau khi đã tìm được loại món của từng dòng:
  - cộng số lượng các mã topping trùng trong cùng một dòng; tổng vượt `MaxToppingQty` thì lỗi field `items[i].toppings[j].qty` ("Mỗi topping tối đa 10 phần cho một món"), với `j` là vị trí đầu tiên của mã đó trong dòng gửi lên;
  - mã không có trong `Priced.Toppings` của món: gom vào lỗi 409 `TOPPING_UNAVAILABLE` ("Có topping vừa hết, vui lòng xem lại giỏ") kèm `topping_ids` không trùng và `items: [{product_id, temperature, topping_id}]` không trùng, cùng kiểu với `items` của `PRODUCT_UNAVAILABLE`. Lỗi `PRODUCT_UNAVAILABLE` được trả trước nếu có cả hai;
  - snapshot topping của dòng sắp theo thứ tự menu (thứ tự hiển thị).
- [x] Khoá gộp dòng thêm chuỗi chuẩn của bộ topping: các cặp `"<id>:<qty>"` **sắp theo mã topping** (chuỗi UUID chữ thường), nối bằng dấu phẩy. Khoá không phụ thuộc thứ tự menu, nên người bán đổi `sort` giữa lúc báo giá và lúc đặt không làm lệch khoá. Viết thành một hàm có tên, comment nói web (`toppingSignature` trong `customer-menu/cart.ts`) phải dùng cùng quy tắc.
- [x] `LineTotal = (UnitPrice + Σ Price × Qty của topping) × Qty`. `UnitPrice` giữ nguyên là giá món. Giới hạn `MaxItemsPerOrder` vẫn chỉ đếm `Qty` của dòng.
- [x] `Label()`: thêm topping trong ngoặc vuông sau phần tuỳ chọn, các topping nối bằng ` + ` (không dùng dấu phẩy vì `Summary()` nối các dòng bằng dấu phẩy); số lượng 1 không ghi `×1`. Dòng có từ 2 món ghi thêm "mỗi món:" để bếp không hiểu nhầm là tổng cho cả dòng:
  - `1 Trà sữa (lạnh, 500ml) [Trân châu đen ×2 + Nha đam]`
  - `2 Trà sữa (lạnh, 500ml) [mỗi món: Trân châu đen ×2 + Nha đam]`

  `Summary()` và `Lines()` dùng `Label()` nên tin Zalo tự có; `Lines()` vẫn in `LineTotal`.
- [x] Sửa comment của `MergeLines`, `LineReq`, `OrderItem` cho khớp hành vi mới.

### Chốt chặn ở `orders.Writer`

<!-- Updated: Red Team Session 1 - checkMoney giữ quy tắc "ưu đãi chỉ trên tiền món" ở điểm ghi duy nhất -->

- [x] `writer.go`, `checkMoney`, cho từng dòng:
  - mỗi topping có `Price ≥ 0` và `1 ≤ Qty ≤ MaxToppingQty`;
  - `LineTotal == (UnitPrice + Σ Price × Qty của topping) × Qty`;
  - `0 ≤ Discount ≤ UnitPrice × Qty` (thay cho `Discount ≤ LineTotal`): phần giảm không bao giờ lấn sang tiền topping, kể cả khi sau này có đường ghi đơn khác ngoài `MergeLines`.
- [x] `checkMoney` chỉ chạy ở `Writer.Create` (`writer.go:78`), nên đơn cũ trong DB không bị kiểm lại.
- [x] Các test đang dựng dòng chỉ có `LineTotal` (`writer_test.go` dòng 54, 84, 97) phải thêm `UnitPrice` và `Qty` khớp. Tìm mọi chỗ khác dựng `Order` rồi gọi `Writer.Create` (helper test ở các package khác) và sửa cùng cách; chạy cả bộ test để thấy không còn chỗ sót.

### Test

- [x] `pricing_test.go` (bảng): ví dụ nghiệm thu ra 88.000đ; topping 0đ; gộp khi cùng bộ topping và tách khi khác số lượng; thứ tự gửi khác nhau vẫn gộp; đổi thứ tự menu của topping không đổi khoá gộp; mã trùng trong một dòng được cộng, cộng vượt 10 lỗi 422 ở vị trí đầu tiên; topping không gắn với món lỗi 409 kèm đúng `topping_ids` và `items`; cùng một topping hợp lệ ở món A nhưng không gắn với món B thì `items` chỉ có cặp của món B; dòng không topping cho JSON không có khoá `toppings`. Mỗi ca gộp dòng ghi comment trỏ tới ca cùng tên trong `cart.test.ts` và `offers.test.ts` của web.
- [x] `pricing_test.go`, nhãn: `Label()` không topping, có topping với `Qty = 1`, có topping với `Qty = 2` ("mỗi món:"); `Summary()` và `Lines()` với hai dòng, trong đó một dòng có hai topping, để thấy dấu phân cách giữa các dòng không lẫn với dấu giữa các topping.
- [x] `dto_test.go` hoặc test binder: `qty` 0, âm, 11 bị từ chối 422 ở `items[i].toppings[j].qty`; đơn đọc từ JSON cũ không có `toppings` cho view như trước.
- [x] `campaign_test.go`: dòng 2 × 25.000đ kèm 38.000đ topping, ưu đãi giảm theo dòng ở mức cao nhất: phần giảm ≤ 50.000đ, tổng phải trả ≥ 38.000đ + mức tối thiểu trên tiền món; điều kiện đơn tối thiểu chỉ tính tiền món (giỏ 40.000đ món + 20.000đ topping không đạt ngưỡng 50.000đ).
- [x] `writer_test.go`: đơn có topping qua được `checkMoney`; bị từ chối khi `Discount > UnitPrice × Qty` dù vẫn nhỏ hơn `LineTotal`, khi `LineTotal` lệch công thức, khi topping có giá âm hoặc số lượng ngoài 1–10.
- [ ] Test tích hợp trong `internal/app`: CRUD topping; `image_url` dạng `http://` bị 422; route topping không có phiên người bán trả 401; bật/tắt; lưu trữ gỡ khỏi món và trả 404 về sau; `product_count` không đếm món đã lưu trữ; `topping_ids` của món (giữ nguyên khi thiếu, bỏ hết khi `[]`, từ chối mã lạ và mã đã lưu trữ); `GET /api/t/{token}` chỉ trả topping đang bật của món đang hiện; đặt đơn có topping lưu đúng snapshot và tổng; đặt với topping vừa tắt trả 409 và không tạo đơn; `/quote` trả `subtotal` gồm topping và `total = subtotal − discount`.

## Kiểm chứng

- [ ] `ak host gate -- make test-api` xanh, có `TEST_DATABASE_URL` để chạy cả test tích hợp.
- [x] `ak host gate -- make lint` xanh.
- [ ] Gọi tay trên DB dev: tạo 2 topping, gắn vào một món, `GET /api/t/{token}` thấy `toppings` và `topping_ids`; đặt đơn theo ví dụ nghiệm thu, `orders.items` có `toppings` và `line_total = 88000`.
- [ ] Tắt topping khi đang mở kết nối realtime của trang khách: nhận `menu.updated` không còn topping đó.

## Rủi ro và rollback

- `MergeLines` là đường tiền chung của đặt đơn và báo giá: mọi thay đổi phải có test bảng trước khi sửa code gọi nó.
- `checkMoney` chặt hơn có thể làm đỏ test đang dựng dòng thiếu `UnitPrice`/`Qty`: sửa dữ liệu test cho đúng, không nới điều kiện.
- Mỗi request tối đa 30 dòng trước khi gộp (`CreateReq.Items`, `max=30`), trong khi giỏ cho 50 món. Topping làm số dòng khác nhau tăng nhanh hơn; giới hạn này có từ trước và không đổi trong bản này.
- Payload menu và dòng đơn chỉ thêm trường, không đổi nghĩa trường cũ; web bản cũ vẫn chạy với API mới.
- Lùi: triển khai lại image API trước (xem bước gắn tag ở [phase 5](./phase-05-e2e-docs-deploy.md)); đơn đã có `toppings` vẫn đọc được vì JSON thừa trường bị bỏ qua, nhưng màn hình bản cũ không hiện dòng topping.
