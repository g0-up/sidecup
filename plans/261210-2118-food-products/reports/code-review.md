## Code Review Summary: Đồ ăn (food products)

### Phạm vi
- File: 62 file sửa (+1222/−420) và 4 file mới: `apps/api/migrations/000012_food_products.{up,down}.sql`, `apps/api/internal/app/food_integration_test.go`, `apps/web/e2e/food.spec.ts`.
- Trọng tâm: migration (up/down), products/menus/menu/orders/notifications ở API, cart/cart-sheet/variant-row/admin-menus/admin-products ở web, e2e và docs.
- Đã chạy: `go vet ./...` (có và không có `-tags integration`), `go test ./...` (unit), `pnpm test`, `pnpm typecheck`, `pnpm lint`. Tất cả đều sạch. Không có Postgres nên test integration và e2e chưa chạy. Các lỗi về chúng dưới đây là kết luận từ đọc mã, chưa chạy thật.

### Đánh giá chung
Phần lõi đúng hợp đồng: cột `kind`, ràng buộc `none`, cột `menu_items.price`, COALESCE theo loại, trần 50 món có chặn tràn int64, dòng đồ ăn không chụp temperature/volume_ml, `item_lines` có omitempty, và mọi đường ghi đều phát `menu.updated`. JSON công khai vẫn tương thích ngược. Còn **hai lỗi chặn**: down migration hỏng vì khoá ngoại, và e2e test 2 hỏng vì món chưa vào menu. Hai lỗi này cũng làm đỏ `db/TestFoodProductsMigration` và `e2e/food.spec.ts`, là bằng chứng mà docs/acceptance-p0.md trích dẫn.

### Critical

**1. Down migration lỗi khoá ngoại `menu_items.product_id`.** Vị trí: `apps/api/migrations/000012_food_products.down.sql:5`.
- `menu_items.product_id` là `REFERENCES products (id)` và **không có** `ON DELETE CASCADE` (`000007_menus.up.sql:17`). Không migration nào sau đó sửa FK này; 000010 chỉ thêm cột giá. Chú thích ở dòng 1 nói xoá "kèm ... chỗ trong menu", nhưng thực tế chỉ `product_variants` và `product_categories` là cascade.
- Kịch bản: món đồ ăn tạo qua "+ Món mới" luôn được gửi `menu_ids` của mọi menu. `MigrateTo(11)` chạy `DELETE FROM products WHERE kind='food'` thì gặp lỗi 23503. golang-migrate đánh dấu version 12 dirty, nên deploy hoặc rollback bị kẹt cho tới khi có người `force` bằng tay.
- `TestFoodProductsMigration` (`internal/platform/db/db_integration_test.go:370-372`) gọi `SetMenuPrice(menuID, food, "none", 28000)`, tức là chèn `menu_items`, rồi `MigrateTo(url, 11)`. Test này sẽ fail đúng vì lỗi trên. Test chưa từng chạy xanh.
- Sửa: chèn trước dòng 5:
  ```sql
  DELETE FROM menu_items WHERE product_id IN (SELECT id FROM products WHERE kind = 'food');
  ```
  Sửa lại chú thích cho đúng (menu_items được xoá tường minh, không phải cascade). Lệnh `DELETE FROM product_variants WHERE temperature='none'` ở dòng 6 vẫn cần giữ để dọn loại `none` sót trên món drink.

**2. e2e `food.spec.ts` test 2 hỏng: món không nằm trong menu của bàn.** Vị trí: `apps/web/e2e/fixtures.ts:118-124` và `apps/web/e2e/food.spec.ts:67-73`.
- `createFood` POST `{ name, image_url: null, kind: "food", sort: 0 }` mà **không có `menu_ids`**. Theo docs/api.md, "Món mới không có `menu_ids` thì chưa vào menu nào".
- Ở `/seller/menus/${table.menuId}`, dòng món có `row.in=false`, nên input "Giá riêng {name}" bị `disabled={!row.in}` (`admin-menus/pages/detail.tsx:329`). `priceInput.fill("28000")` chờ input enabled cho tới timeout. Kể cả khi bỏ bước này, thẻ món cũng không hiện ở `/t/${table.token}`, vì menu khách chỉ gồm món trong menu quán.
- Sửa: cho `createFood(name, price, menuIds: string[] = [])` gửi thêm `menu_ids`, và ở spec gọi `seller.createFood(name, 30000, [table.menuId])`. Cách khác là bấm checkbox "trong menu" trước khi `fill`. Cách đầu gọn hơn và khớp `createProduct` hiện có, nếu helper đó nhận menu_ids.

### High
Không có lỗi nào ngoài hai mục Critical.

### Medium

**3. Race giữa đổi `kind` và thêm loại, vì không khoá dòng product.** Vị trí: `apps/api/internal/features/products/service.go`: `Update` (~93-125), `PutVariant` (~130-170), `changeVariant`.
- Cả ba đọc product bằng `s.get` (`First`, không `FOR UPDATE`) trong transaction READ COMMITTED (`db.WithTx` = `gorm.Transaction` mặc định).
- Kịch bản: tab A gửi `PUT /products/{id}` `kind=food` (đếm variants = 0, hợp lệ). Cùng lúc tab B gửi `PUT /variants/cold` (đọc kind=drink, hợp lệ). Hai transaction cùng commit, và kết quả là món `food` có loại `cold`. DB không chặn được, vì ràng buộc `none_check` chỉ ràng `none` → volume/ice, còn bất biến "food chỉ có none" chỉ nằm ở service.
- Hậu quả: menu khách hiện món đồ ăn có dòng Lạnh. Admin bảng giá dùng `variantKeysOf(food)=["none"]` nên không thấy hay xoá được loại `cold`. Để gỡ, phải đổi kind về drink, mà việc đó bị chặn vì món còn loại. Món kẹt.
- Xác suất thấp (một người bán thao tác hai tab), nhưng khi đã xảy ra thì không tự gỡ được qua UI.
- Sửa: trong cả ba đường, lấy product bằng `tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&p, id)` (hoặc `NO KEY UPDATE`) trước khi kiểm tra kind hay đếm variants. Hai request sẽ chạy tuần tự, và request sau thấy trạng thái mới.

**4. Giỏ hơn 50 món khôi phục từ sessionStorage, và lỗi 422 `fields.items` không hiện.** Vị trí: `apps/web/src/features/customer-menu/cart.ts` (`restoreCart`, `setQty`), `components/cart-sheet.tsx:73-82` (`blockedReason`) và phần hiển thị lỗi submit.
- Trước deploy, giỏ hợp lệ có thể tới 20×30 = 600 món. `restoreCart` cố ý giữ nguyên giỏ đó (theo chú thích).
- Kịch bản: khách đang mở tab với 60 món, deploy xong thì reload. Nút "Đặt nước" vẫn bật (`blockedReason` không có ca >50). API trả 422 `fields.items` "Tối đa 50 món mỗi đơn", nhưng cart-sheet chỉ in `p.submit.message` ("Dữ liệu chưa hợp lệ") vì `serverFields` chỉ dùng cho phone. Khách không biết phải bớt bao nhiêu. Dòng status "Đặt đơn này rồi gọi thêm" lúc đó cũng sai, vì đơn này không đặt được.
- Phụ: `setQty` dùng `Math.min(maxQtyAt, …)`. Khi giỏ đang vượt, bấm "−" ở một dòng 20 món có thể làm qty nhảy xuống nhiều đơn vị một lần (bị kẹp về phần còn trống), thay vì bớt 1.
- Sửa:
  - (a) `blockedReason`: nếu `cartCount > MAX_ITEMS_PER_ORDER` thì trả "Giỏ có N món, tối đa 50 món mỗi đơn. Bớt món rồi đặt.";
  - (b) hiển thị `serverFields.items` dưới nút đặt;
  - (c) `setQty` chỉ kẹp khi tăng: `qty > line.qty ? Math.min(maxQtyAt, qty) : atLeastOne(qty)`.
  - Có thể thêm test cart cho giỏ khôi phục 60 món: "−" bớt đúng 1 và nút đặt bị khoá.
- Đây là tình huống tạm thời quanh lúc deploy, giỏ lưu theo phiên. Vì vậy xếp Medium, không chặn.

### Low

**5. `menus.normalize` nhận giá sai loại.** Vị trí: `apps/api/internal/features/menus/service.go` (`normalize` → `validPrice`).
- `price` gửi cho món drink, hay `cold_price`/`hot_price` gửi cho món food, đều được lưu. Lúc đọc thì bị bỏ qua (CASE theo `v.temperature`) và bị xoá khi tạo loại mới (`clearMenuPrices`), nên không sai giá khách.
- Tuy vậy, có dữ liệu rác trong DB và trong `CopyItems`. Nếu sau này đổi kind (khi đã bỏ hết loại) rồi thêm loại, `clearMenuPrices` dọn đúng cột, nên an toàn.
- Gợi ý: trong service, null hoá các cột không thuộc kind của món, hoặc trả 422. Không bắt buộc.

**6. e2e có thể flaky do regex `/ml/`.** Vị trí: `apps/web/e2e/food.spec.ts:31`.
- `uniq()` nối base36 của `Date.now()` với 3 ký tự ngẫu nhiên, nên tên món có thể chứa "ml" (khoảng vài phần nghìn mỗi lần chạy). Khi đó `not.toContainText(/…|ml/)` fail.
- Sửa: dùng `/\d+\s?ml/`.

### Edge cases đã kiểm và thấy ổn
- **Up migration:**
  - `ADD COLUMN kind … NOT NULL DEFAULT 'drink'` là thao tác chỉ đổi metadata trên PG ≥ 11.
  - Tên `product_variants_temperature_check` khớp CHECK inline ở 000010.
  - `none_check` không vi phạm dữ liệu cũ, vì chưa có dòng `none`.
  - `menu_items.price` cho phép NULL.
- **JSON công khai:**
  - `orders.items[].temperature/volume_ml` là nil + omitempty với đồ ăn. Đơn cũ không đổi.
  - `item_lines` có omitempty; payload cũ trong outbox in như trước.
  - `kind` là trường mới trong view; POST thiếu `kind` thì là drink.
  - Client cũ không gửi `temperature` với món một loại vẫn chạy.
- **Trần 50:**
  - Kiểm tổng trước khi resolve, cộng dồn int64 và thoát sớm, nên không tràn khi `qty` rất lớn.
  - Gộp dòng không làm đổi tổng.
  - Phía web: `add` kẹp theo chỗ còn trống, `split`/`withOptions`/`refreshPrices` không đổi tổng, `canAdd` khoá mọi nút +.
- **Realtime:** `Create`, `Update`, `PutVariant` và `changeVariant` (đổi available hoặc xoá loại) đều `BroadcastAll`. Menus vẫn phát như cũ.
- **Giá menu:** khi xoá hoặc thêm loại, `clearMenuPrices` dùng `MenuPriceColumn` (`none` → `price`). COALESCE ở `menu/repository.go:86` đúng cho cả ba loại.
- **Test 1 của food.spec.ts:** selector khớp component: "Món mới", "Tên món mới", "Loại món", `Giá ${name}`, "+ Thêm giá", "Thêm"/"Lưu", "Đặt món".
- **Zalo:** không tìm thấy giới hạn độ dài tin trong `internal/features/zalo`, nên `item_lines` dài (30 dòng) không bị cắt.
- **Tab khách cũ** nhận `temperature: "none"` sẽ chạm `TEMP_ICON[undefined]`. Plan đã chấp nhận rủi ro này.

### Hành động đề xuất (theo thứ tự)
1. Sửa down migration (#1) và chạy lại `TestFoodProductsMigration` trên Postgres thật.
2. Sửa `createFood` để nhận `menu_ids`, và cập nhật food.spec.ts test 2 (#2). Chạy e2e trên Chromium.
3. Khoá dòng product trong `Update`/`PutVariant`/`changeVariant` (#3).
4. Thêm `blockedReason` cho giỏ >50, hiện `fields.items`, và cho `setQty` chỉ kẹp khi tăng (#4).
5. Tuỳ chọn: #5, #6.

### Số liệu
- `go vet` (unit và integration tag): 0 lỗi. `go test ./...` (unit): pass.
- Web: `vitest` 37 file / 269 test pass. `tsc -b`: 0 lỗi. `eslint`: 0 lỗi.
- Integration (Go) và e2e (Playwright): **chưa chạy** vì không có Postgres. Theo đọc mã, ít nhất `TestFoodProductsMigration` và `food.spec.ts` test 2 sẽ fail.

### Câu hỏi còn mở
- Cần chọn hướng cho giỏ >50 khôi phục quanh lúc deploy: chặn ở client (#4), hay chấp nhận là tình huống tạm thời và chỉ hiện lỗi `fields.items`?

Status: DONE_WITH_CONCERNS
Summary: Hợp đồng đồ ăn được hiện thực đúng và các kiểm tra unit/type/lint đều sạch, nhưng còn hai lỗi chặn: down migration 000012 lỗi FK `menu_items` (làm `TestFoodProductsMigration` fail), và e2e food test 2 hỏng vì `createFood` không đưa món vào menu. Ngoài ra có một race đổi kind/thêm loại và lỗ hổng UX với giỏ >50 khôi phục từ sessionStorage.

## Xử lý (2026-12-10)

1. Down migration: đã xoá `menu_items` của món đồ ăn trước khi xoá món (khoá ngoại `000007` không cascade), sửa chú thích. Kiểm thật bằng `TestFoodProductsMigration` khi có Postgres.
2. E2E: `createFood` nhận `menuIds` và gửi `menu_ids`; spec gọi với `[table.menuId]`.
3. Race đổi kind và thêm loại: `products.Service.get` khoá dòng món (`SELECT … FOR UPDATE`); cả ba chỗ gọi đều trong transaction ghi.
4. Giỏ cũ quá 50 món: nút đặt bị chặn với lý do "Bớt còn tối đa 50 món mỗi đơn để đặt"; `setQty` chỉ kẹp khi tăng và không kẹp xuống dưới số đang có. Test: `cart.test.ts`, `page.test.tsx`.
5. Giá sai loại trong menu: giữ nguyên. Cùng cách đang làm với `hot_price` của món chỉ có loại lạnh; giá bị bỏ qua lúc đọc nên khách không thấy sai.
6. Regex `/ml/` trong e2e đổi thành `/\d\s?ml/`.
