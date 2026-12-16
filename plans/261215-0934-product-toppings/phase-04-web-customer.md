---
phase: 4
title: "Web khách: bảng chọn topping, giỏ, trang đơn"
status: pending
priority: P1
effort: "1d"
dependencies: [2]
---

# Phase 4: Web khách

## Mục tiêu

Khách bấm `+` ở món có topping thì chọn topping kèm số lượng rồi thêm vào giỏ; giỏ, báo giá, đặt đơn và trang đơn đều tính và hiện đúng tiền topping; giỏ tự theo kịp khi người bán tắt hoặc lưu trữ topping và báo cho khách một dòng.

## File

<!-- Updated: Red Team Session 1 - phase này sở hữu mocks/db.ts và customer-handlers.ts; liệt kê các file test có CartLine viết tay -->

- Sửa `apps/web/src/features/customer-menu/{api.ts,cart.ts,submit.ts,offers.ts,page.tsx}`
- Tạo `apps/web/src/features/customer-menu/components/topping-sheet.tsx` và file test của nó
- Sửa `apps/web/src/features/customer-menu/components/cart-sheet.tsx`, `apps/web/src/features/customer-menu/hooks/use-menu.ts`
- Sửa `apps/web/src/features/customer-order/components/order-items.tsx`
- Sửa `apps/web/src/mocks/{db.ts,customer-handlers.ts}` (phase này sở hữu hai file; phase 3 chỉ sửa `mocks/admin-handlers.ts`)
- Test: `apps/web/src/features/customer-menu/{cart.test.ts,offers.test.ts,submit.test.ts,page.test.tsx}`

Dùng lại từ phase 3: kiểu `OrderTopping` và hàm `toppingsText` trong `shared/api/orders.ts`.

## Các bước

### Kiểu dữ liệu và menu

- [x] `api.ts`: `MenuTopping{id, name, price, image_url}`; `Menu.toppings: MenuTopping[]`; `MenuProduct.topping_ids: string[]`; `MenuUpdate.toppings?`; `CreateOrderLine.toppings?: {id, qty}[]`.
- [x] `hooks/use-menu.ts`: chuẩn hoá ở **một chỗ dùng cho cả hai đường** nhận menu (đường `GET` đầu trang đang gọi `orderable(menu.products)`, và đường `menu.updated` qua WebSocket): `toppings` thiếu thì là `[]`, món thiếu `topping_ids` thì là `[]`. Trong lúc triển khai, web mới có thể gặp API cũ chưa trả hai trường này; trang phải chạy như khi chưa có topping, không vỡ.

### Giỏ (`cart.ts`)

<!-- Updated: Red Team Session 1 - khoá gộp sắp theo mã topping; bỏ topping theo cặp món–topping; chỉ giữ topping có số lượng từ 1 -->

- [x] `CartTopping{id, name, price, qty}`; `CartLine.toppings: CartTopping[]`, theo thứ tự `topping_ids` của món, chỉ gồm topping có `qty` từ 1 đến 10. Hằng `MAX_TOPPING_QTY = 10` (cùng số với `MaxToppingQty` của API).
- [x] Hàm `toppingSignature(toppings)`: các cặp `"<id>:<qty>"` **sắp theo mã topping** bằng so sánh chuỗi thường (`<`, không dùng `localeCompare`), nối bằng dấu phẩy. Cùng quy tắc với hàm khoá trong `orders/pricing.go`; comment ở hai bên trỏ sang nhau. `sameKey` so thêm chuỗi này. `withOptions`, `split`, nhánh `add` của reducer dùng `sameKey` nên tự đúng; kiểm lại `split` giữ nguyên topping ở cả hai dòng.
- [x] `lineFor(product, variant, toppings = [])`: bỏ tham số `qty` cũ (không nơi nào truyền) và nhận topping đã chọn. Sửa các nơi gọi: `page.tsx` và `cart.test.ts`.
- [x] `lineUnit(l) = unitPrice + Σ price × qty` của topping; `cartTotal = Σ lineUnit × qty`. `cartCount`, `qtyOf`, `maxQtyAt`, `canAdd` không đổi: topping không tính vào 50 món.
- [x] `refreshPrices(state, products, toppings)`: với mỗi dòng, giữ lại topping còn nằm trong `topping_ids` của món, cập nhật tên và giá theo menu, sắp lại theo thứ tự menu. Bộ topping đổi thì coi như tuỳ chọn đổi (gộp vào dòng trùng khoá nếu có, tổng số món không đổi). Không có gì đổi thì trả đúng tham chiếu cũ như hiện tại.
- [x] `removedToppingNames(state, products)`: tên (không trùng) của các topping đang nằm trong giỏ nhưng không còn trong `topping_ids` của món tương ứng. Dùng để báo khách trước khi `refreshPrices` bỏ chúng. Dòng mà món hoặc loại đã mất khỏi menu thì bỏ qua (luồng món hết giữ nguyên như hiện tại).
- [x] `restoreCart`: `toppings` không phải mảng hợp lệ (giỏ lưu bởi bản trước) thì thành `[]`; phần tử thiếu `id`, hoặc `price`, `qty` không phải số, hoặc `qty` ngoài 1–10 bị bỏ.
- [x] `dropToppings(state, rejected)`: `rejected` đọc từ `details.items` của lỗi 409 (các cặp `{product_id, temperature, topping_id}`); chỉ bỏ topping ở đúng dòng có món và loại đó, rồi gộp dòng trùng khoá. Khi `details.items` không có thì mới bỏ theo `details.topping_ids` ở mọi dòng, giống cách `rejectedVariants` đang lùi về `product_ids`.

### Bảng chọn topping

- [x] `topping-sheet.tsx`: bottom sheet dựng trên `BottomSheet` mà `cart-sheet.tsx` đang dùng (không thêm thư viện). Tiêu đề là tên món kèm loại ("Trà sữa · Lạnh 500ml"). Mỗi topping một dòng: ảnh 48px (`loading="lazy"`, không có ảnh thì ô chữ cái đầu như thẻ món), tên, giá ("+7.000đ", topping 0đ hiện "0đ"), nút − / số lượng / +. Nút − ẩn khi số lượng 0; nút + khoá ở 10.
- [x] Chân bảng: nút "Thêm vào giỏ · <giá một món gồm topping>". Không chọn topping nào vẫn thêm được (món không topping). Khi xác nhận, chỉ trả về topping có số lượng từ 1.
- [x] Nút +/− 44px, có `aria-label` ("Thêm 1 Trân châu đen", "Bớt 1 Trân châu đen"); số lượng nằm trong vùng `aria-live="polite"`; đóng bảng trả focus về nút `+` đã bấm.
- [x] Bảng đang mở mà menu đổi: topping vừa tắt biến mất khỏi danh sách và khỏi lựa chọn (nếu khách đã chọn nó thì báo bằng toast như ở giỏ); món hoặc loại vừa hết thì đóng bảng.
- [x] `page.tsx`: `addOne` kiểm `p.topping_ids.length > 0`: có thì mở bảng cho (món, loại), không thì thêm ngay như hiện tại. Xác nhận bảng thì `dispatch add` với `lineFor(p, v, toppings)` và hiện toast/lời báo như `addOne` đang làm. `removeOne` giữ nguyên (bớt ở dòng cuối của loại đó).
- [x] Nạp `topping-sheet.tsx` bằng `lazy` nếu `make size` cho thấy chunk khách sát ngân sách; ngược lại import thẳng. `scripts/check-size.mjs` chỉ đếm import tĩnh, nên chọn `lazy` thì phải xem thêm kích thước chunk mới trong kết quả `make build`.

### Giỏ, báo giá, đặt đơn

<!-- Updated: Validation Session 1 - giỏ báo khách một dòng khi topping bị bỏ; không thêm lời giải thích ưu đãi -->

- [x] `submit.ts`: `orderItems` thêm `toppings: [{id, qty}]` khi dòng có topping (chỉ topping có `qty ≥ 1`).
- [x] `offers.ts`: `cartKey` dựng từ `orderItems` nên tự đổi khi bộ topping hoặc số lượng topping đổi, và báo giá được tính lại. `cartKey` không chứa giá: người bán đổi giá topping thì giỏ đổi số ngay (qua `refreshPrices`) nhưng không báo giá lại; đây là hành vi đang có với giá món, và bước đặt đơn đã có 409 `total_changed` kèm `refresh()` để lấy số mới.
- [x] `offers.ts`: `lineDiscounts` nhóm dòng bằng khoá gồm cả `toppingSignature` (đang là món, loại, ngọt, đá), giữ thứ tự theo lần xuất hiện đầu để khớp `index` của báo giá. Tham số `amounts` vẫn là `unitPrice × qty` của món: phần giảm không bao giờ lấn sang tiền topping.
- [x] `cart-sheet.tsx`: mỗi dòng hiện topping dưới tuỳ chọn ngọt/đá bằng `toppingsText(l.toppings, l.qty)` ("mỗi món: Trân châu đen ×2 + Nha đam" khi dòng có từ 2 món); số tiền dòng là `lineUnit × qty`, phần giảm trừ vào đó. Tổng giỏ dùng `cartTotal` mới. Danh sách ưu đãi và câu gợi ý "Mua thêm …" giữ nguyên, không thêm ghi chú.
- [x] `page.tsx`, effect đang gọi `refreshPrices`: trước khi áp, lấy `removedToppingNames(cart, products)`; có tên thì `setToast("Quán vừa hết <tên>, đã bỏ khỏi giỏ")` (nhiều tên nối bằng dấu phẩy), dùng `AddedToast` và vùng `role="status"` đang có của trang. Sau đó gọi `refreshPrices(cart, products, menu.toppings)`.
- [x] `page.tsx`, lỗi khi đặt: thêm nhánh `TOPPING_UNAVAILABLE`: `dropToppings` theo `details`, `reload()` menu, báo `e.message`, giữ idempotency key (409 không tạo đơn, giống `PRODUCT_UNAVAILABLE`).

### Trang đơn của khách

- [x] `customer-order/components/order-items.tsx`: dưới tuỳ chọn của dòng, thêm `toppingsText(it.toppings ?? [], it.qty)` khi có. Đơn cũ không có `toppings` hiện như trước.

### Mock và test

- [x] `mocks/db.ts`, `mocks/customer-handlers.ts`: menu trả `toppings` và `topping_ids`; handler đặt đơn và báo giá gộp dòng theo cùng khoá, tính `line_total` theo công thức mới và trả `toppings` trong dòng đơn. Handler báo giá trả được ít nhất một offer có `lines` (đang luôn trả `offers: []`) để test trang kiểm được phần giảm rơi đúng dòng.
- [x] Các dòng `CartLine` viết tay trong test phải thêm `toppings: []` cho qua typecheck: `submit.test.ts`, `cart.test.ts`, `page.test.tsx` (tìm bằng `pnpm typecheck`, sửa hết chỗ báo lỗi).
- [x] `cart.test.ts`: tổng 88.000đ cho ví dụ nghiệm thu; `add` gộp khi cùng bộ topping, tách khi khác số lượng; `toppingSignature` không đổi khi đổi thứ tự mảng; `refreshPrices` bỏ topping bị gỡ, đổi giá, gộp dòng thành trùng, trả cùng tham chiếu khi không đổi; `removedToppingNames`; `restoreCart` với giỏ cũ không có `toppings` và với `qty` hỏng; `dropToppings` chỉ bỏ ở đúng món khi cùng topping nằm ở hai món, và lùi về `topping_ids` khi thiếu `items`. Mỗi ca gộp dòng ghi comment trỏ tới ca cùng tên trong `pricing_test.go`.
- [x] `offers.test.ts`: hai dòng cùng món khác topping nhận đúng phần giảm theo `index` của báo giá; phần giảm không vượt `unitPrice × qty`; `cartKey` đổi khi số lượng topping đổi.
- [x] `submit.test.ts`: `orderItems` có và không có topping.
- [x] Test `topping-sheet.tsx`: tăng giảm số lượng, khoá ở 10, giá trên nút đổi theo lựa chọn, xác nhận trả đúng danh sách theo thứ tự menu và không có topping số lượng 0, topping biến mất khi menu đổi.
- [x] `page.test.tsx`: menu thiếu `toppings` và `topping_ids` (API cũ) vẫn dựng được trang và thêm món vào giỏ; menu cập nhật bỏ một topping đang ở giỏ thì hiện toast và tổng giảm; lỗi `TOPPING_UNAVAILABLE` khi đặt giữ idempotency key; báo giá có offer với hai dòng cùng món khác topping hiện phần giảm đúng dòng.

## Kiểm chứng

- [x] `ak host gate -- make test-web`, `make lint`, `make build` xanh.
- [x] `ak host gate -- make size`: chunk trang khách ≤ 120 KB.
- [ ] Trên máy 360px với API thật: đi hết ví dụ nghiệm thu, giỏ hiện 88.000đ và dòng "mỗi món: Trân châu đen ×2 + Nha đam", trang đơn hiện đúng dòng topping và tổng.
- [ ] Chọn một ưu đãi giảm theo dòng: số giảm hiện đúng dòng, tổng khớp `expected_total`, đặt đơn thành công.
- [ ] Người bán tắt một topping khi bảng chọn đang mở và khi giỏ đang có topping đó: bảng và giỏ tự cập nhật, toast báo tên topping, tổng tính lại, đặt đơn không bị 409.
- [ ] Tắt realtime (chặn WebSocket), người bán tắt topping, khách bấm đặt: nhận lỗi, topping bị bỏ khỏi đúng dòng, bấm đặt lần nữa thành công và không trùng đơn.
- [ ] Món không có topping: bấm `+` vào giỏ ngay, không mở bảng.

## Rủi ro và rollback

- Khoá gộp dòng lệch với API là lỗi tiền hiển thị khó thấy: các ca gộp dòng trong `cart.test.ts` và `offers.test.ts` soi gương với `pricing_test.go` (comment trỏ chéo), và E2E ở phase 5 kiểm ưu đãi trên giỏ có topping với API thật.
- Giỏ lưu trong sessionStorage từ bản trước không có `toppings`: `restoreCart` phải cho ra `[]`, không được làm rơi dòng.
- Lùi về bản web trước khi giỏ đang có topping: bản cũ đọc được giỏ nhưng không biết trường `toppings`, nên hiện và gửi dòng không topping với tổng chỉ gồm tiền món. Khách thấy đúng thứ họ sẽ trả; không cần đổi khoá sessionStorage.
- Lùi: triển khai lại bản web trước; API vẫn nhận đơn không có `toppings`.
