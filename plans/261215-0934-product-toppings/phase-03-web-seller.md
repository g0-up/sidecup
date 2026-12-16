---
phase: 3
title: "Web người bán: trang Topping, form món, hiển thị đơn"
status: pending
priority: P1
effort: "1d"
dependencies: [2]
---

# Phase 3: Web người bán

## Mục tiêu

Người bán tạo, sửa, bật/tắt, lưu trữ topping ở trang Topping; gắn topping vào món trong form món; thấy topping của từng dòng trên thẻ đơn và trang chi tiết đơn.

## File

<!-- Updated: Red Team Session 1 - mock người bán nằm ở admin-handlers.ts; phase này không sửa mocks/db.ts -->

- Tạo `apps/web/src/features/admin-toppings/{api.ts,routes.ts,pages/list.tsx,pages/list.test.tsx,components/topping-dialog.tsx}`
- Sửa `apps/web/src/app/routes/seller.tsx`, `apps/web/src/app/seller-layout.tsx`
- Sửa `apps/web/src/features/admin-products/{api.ts,components/product-form.tsx,components/product-image-field.tsx,page.test.tsx}`
- Sửa `apps/web/src/shared/api/orders.ts` (phase này sở hữu file; phase 4 chỉ dùng lại)
- Sửa `apps/web/src/features/seller-orders/components/order-card.tsx`
- Sửa `apps/web/src/mocks/admin-handlers.ts` (phase này sở hữu file)

Không sửa: `mocks/db.ts` và `mocks/customer-handlers.ts` (thuộc phase 4), `mocks/seller-handlers.ts` (đăng nhập, đơn, cài đặt, Zalo: không liên quan).

Đọc `admin-categories/{pages/list.tsx,components/category-dialog.tsx,api.ts}` trước: trang Topping đi theo đúng khung đó (danh sách, hộp thoại tạo/sửa, xác nhận xoá).

## Các bước

### Trang Topping

- [x] `api.ts`: kiểu `Topping` và `ToppingInput` đúng theo [Hợp đồng API](./plan.md#hợp-đồng-api); `toppingsKey = ["seller", "toppings"]`; `listToppings`, `createTopping`, `updateTopping`, `setToppingActive`, `archiveTopping`. Sau mỗi thao tác ghi, làm mới `toppingsKey` và `productsKey` (lưu trữ làm đổi `topping_ids` của món).
- [x] `routes.ts`: `{ path: "toppings", lazy: () => import("./pages/list") }`; thêm vào `sellerRoutes`. `seller-layout.tsx`: mục "Topping" ngay sau "Danh mục".
- [x] `pages/list.tsx`: mỗi dòng có ảnh 48px (không có ảnh thì ô chữ cái đầu, dùng lại cách món đang làm), tên, giá (`formatVND`, 0đ hiện "0đ"), "Gắn với N món", công tắc bật/tắt có nhãn đọc màn hình "Đang bán <tên>", nút Sửa, nút Lưu trữ. Vùng chạm tối thiểu 44px.
- [x] Trạng thái: đang tải (khung xương), lỗi kèm nút thử lại, danh sách rỗng ("Chưa có topping nào" kèm nút tạo).
- [x] Công tắc bật/tắt cập nhật lạc quan; lỗi thì trả về trạng thái cũ và báo.
- [x] Lưu trữ: hộp thoại xác nhận "Lưu trữ <tên>? Topping sẽ mất khỏi N món và không khôi phục được. Đơn cũ không đổi."
- [x] `components/topping-dialog.tsx`: form tên, giá, thứ tự, ảnh (zod theo giới hạn của API). Lỗi field của API hiện đúng ô theo cách `admin-products/server-errors.ts` đang làm.
- [x] Ảnh: dùng lại `admin-products/components/product-image-field.tsx` (vẫn tải lên qua `uploadProductImage` và `image-shrink.ts`, cùng endpoint). Component đang gắn cứng chữ "món" ở ba chỗ ("Ảnh món hiện tại", "Đổi ảnh món"/"Chọn ảnh món", "Xoá ảnh món"): thêm một prop tên đối tượng (mặc định "món") để hộp thoại topping truyền "topping". `product-form.tsx` không cần đổi cách gọi.

### Form món

- [x] `admin-products/api.ts`: `Product.topping_ids: string[]`, `ProductInput.topping_ids?: string[]`.
- [x] `product-form.tsx`: mục "Topping" dạng nhóm ô chọn theo đúng mẫu mục danh mục (`category_ids`): tải bằng `toppingsKey`, nhãn "<tên> · <giá>", topping đang tắt ghi thêm "(đang tắt)". Thêm `topping_ids` vào `FIELDS` và schema.
- [x] Giữ quy tắc của mục danh mục: chưa tải được danh sách topping thì không gửi `topping_ids` (API giữ nguyên), và lọc bỏ mã không còn trong danh sách trước khi gửi.
- [x] Chưa có topping nào: hiện một dòng dẫn sang trang Topping thay vì nhóm ô chọn rỗng.
- [x] Lưu món và lưu trữ món đều nằm trong `product-form.tsx` (hai chỗ đang làm mới `productsKey`, `menusKey`, `categoriesKey`): thêm `toppingsKey` vào cả hai, để số "Gắn với N món" ở trang Topping không bị cũ. `new-product-row.tsx` tạo món nhanh không gửi `topping_ids` nên không cần sửa.

### Hiển thị đơn

<!-- Updated: Red Team Session 1 - định dạng topping dùng " + ", khớp Label() của API -->
<!-- Updated: Validation Session 1 - dòng có từ 2 món ghi "mỗi món:" -->

- [x] `shared/api/orders.ts`: `OrderItem.toppings?: OrderTopping[]` với `OrderTopping{id, name, price, qty}`. Hàm `toppingsText(toppings, lineQty)` nhận danh sách `{name, qty}` và số món của dòng:
  - `lineQty = 1`: "Trân châu đen ×2 + Nha đam";
  - `lineQty ≥ 2`: "mỗi món: Trân châu đen ×2 + Nha đam";
  - số lượng topping 1 không ghi `×1`; không có topping trả chuỗi rỗng.

  Chuỗi này trùng với phần trong ngoặc vuông của `Label()` ở API. Hàm nhận kiểu tối thiểu `{name, qty}` để giỏ của khách (phase 4) dùng lại được.
- [x] `order-card.tsx`: dưới tên món và tuỳ chọn, thêm một dòng chữ phụ `toppingsText(it.toppings ?? [], it.qty)` khi có; số tiền vẫn là `line_total`. `order-detail.tsx` chỉ dựng `OrderCard` nên tự có; `order-history.tsx` không liệt kê dòng đơn nên không sửa.

### Mock và test

- [x] `mocks/admin-handlers.ts`: thêm bảng topping vào state của `fresh()` (4 topping đồ uống trong dữ liệu người dùng đưa); năm route topping đúng hợp đồng API (gồm `product_count` và lưu trữ gỡ khỏi mọi món); `productView`, `productFields` và `checkProduct` thêm `topping_ids` (thiếu = giữ nguyên, `[]` = bỏ hết, mã lạ = 422).
- [x] `admin-toppings/pages/list.test.tsx`: tạo, sửa, bật/tắt (cả nhánh lỗi trả về trạng thái cũ), lưu trữ có xác nhận, danh sách rỗng, hộp thoại ảnh hiện chữ "topping" chứ không phải "món".
- [x] `admin-products/page.test.tsx`: form món gửi `topping_ids` đã chọn; không gửi khi danh sách topping chưa tải được; các nhãn ảnh của form món vẫn là "món".
- [x] Test cho `toppingsText` cạnh test hiện có của `shared/api` hoặc trong file test mới cùng thư mục: ba trường hợp ở trên và danh sách rỗng.

## Kiểm chứng

- [x] `ak host gate -- make test-web` và `make lint` (gồm `pnpm typecheck`) xanh.
- [ ] Chạy với API thật ở dev: tạo "Trân châu đen 7.000đ" có ảnh, tắt, bật, gắn vào một món, lưu trữ; trang Bảng giá mở lại form món không còn topping đã lưu trữ.
- [ ] Gắn một topping vào hai món rồi lưu trữ một món: trang Topping hiện "Gắn với 1 món" mà không cần tải lại trang.
- [ ] Mở trang ở bề rộng 360px và ở desktop: không tràn ngang, công tắc và nút đủ 44px, dùng bàn phím đi hết được hộp thoại.
- [ ] Một đơn có topping (tạo bằng API ở phase 2) hiện đúng dòng topping trên thẻ đơn và trang chi tiết; đơn cũ hiện như trước.

## Rủi ro và rollback

- Cùng dùng `shared/api/orders.ts` với phase 4: phase này thêm kiểu và `toppingsText` trước; nếu chạy song song thì phase 4 chờ phần này xong rồi mới dùng.
- Tên `toppingsKey` chỉ dùng cho query key ở `admin-toppings/api.ts`; hàm khoá gộp dòng của giỏ ở phase 4 tên là `toppingSignature` để không trùng.
- Lùi: bỏ route và mục menu "Topping"; API vẫn chạy với form món không gửi `topping_ids`.
