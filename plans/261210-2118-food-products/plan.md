---
title: "Bán thêm đồ ăn: món không phân biệt nóng/lạnh"
description: "Người bán tạo đồ ăn với một giá duy nhất (có giá riêng theo menu), khách đặt đồ ăn cùng đồ uống trong một đơn; trang khách đếm theo món, tối đa 50 món mỗi đơn, giỏ có đồ ăn ghi \"Đặt món\"; mỗi dòng đơn và tin Zalo hiện đủ nội dung và giá."
status: completed
priority: P1
effort: 3d
branch: master
tags: [feature, backend, frontend, api, database, migration]
blockedBy: []
blocks: []
created: 2026-12-10
---

# Bán thêm đồ ăn

Trạng thái: completed (đã deploy tiendouong 2026-12-10) · Nhánh: master · Mode: auto → hard (migration schema, đổi payload công khai), tự scout, không cần research ngoài · Scope: HOLD

Đầu vào: hợp đồng brainstorm đã chốt với người dùng ngày 2026-12-10 (cách A). Kế thừa mô hình loại món từ [`261206-0124-drink-variants-category-steppers`](../261206-0124-drink-variants-category-steppers/plan.md).

## Hợp đồng

- **Kết quả:**
  - **Người bán:**
    - "+ Món mới" chọn **Đồ uống** hoặc **Đồ ăn** (`products.kind`, mặc định `drink`).
    - Đồ ăn có đúng một loại `temperature = 'none'`: giá và Đang bán/Hết, không ml, không đá. API ép `has_sweet = false` cho đồ ăn.
    - Bảng giá: dòng đồ ăn chỉ có một ô giá (không ❄️/🔥/ml). Bấm ô mở sheet có Giá, Lưu và Bỏ giá.
    - Chi tiết: đổi Đồ uống/Đồ ăn chỉ được khi món chưa có loại nào; đồ ăn ẩn Độ ngọt.
    - Menu: mỗi menu có một ô giá riêng cho đồ ăn (`menu_items.price`, trống là giá Bảng giá).
    - Thẻ đơn trên màn người bán hiện giá từng dòng.
  - **Khách:**
    - Đồ ăn hiện một dòng màu trung tính "30.000đ − n +", không biểu tượng hay chữ Lạnh/Nóng; toast "Đã thêm 1 Bánh mì".
    - Giỏ không có chọn ngọt/đá cho đồ ăn.
    - Trang khách đếm theo **"món"** thay cho "ly" (thanh giỏ, stepper, lời báo, "Tách 1 món").
    - Nút gửi trong giỏ ghi **"Đặt món"** khi giỏ có đồ ăn, "Đặt nước" khi giỏ chỉ có đồ uống. Trang đơn ghi "Gọi thêm món" khi đơn có đồ ăn, "Gọi thêm nước" khi không.
  - **Số lượng:** bỏ giới hạn 20 mỗi dòng; thay bằng **tối đa 50 món mỗi đơn** (cộng mọi dòng, cả đồ ăn lẫn đồ uống) ở cả API và giỏ. Vẫn giữ `qty ≥ 1` và tối đa 30 dòng. "Gọi thêm" tạo đơn mới nên có hạn mức 50 riêng.
  - **Đơn:** dòng đồ ăn chụp `temperature` và `volume_ml` rỗng, nên JSON `orders.items` không đổi dạng.
  - **Tin Zalo gửi khách** thêm từng dòng món kèm thành tiền, đặt trước dòng Tổng:

    ```text
    Sidecup – đơn #A1B2
    Văn phòng ABC · Bàn 3
    Trạng thái: Đang mang ra
    1 Bánh mì: 30.000đ
    1 Cà phê sữa (lạnh, 500ml): 25.000đ
    Tổng: 55.000đ
    Xem đơn: https://…/o/…
    ```

    `items_summary` trong payload gửi notifier giữ nguyên dạng.
- **Quyết định của người dùng (2026-12-10):**
  - Chọn cách A (cột `kind` cộng loại `none`), không chọn B (giá trên `products`) hay C (loại "Thường" dùng chung).
  - Đơn vị đếm là "món".
  - Đồ ăn có giá riêng theo menu như đồ uống.
  - Mỗi dòng đơn ghi rõ món, giá; đồ uống ghi nóng/lạnh và ml.
  - Sau khi xem plan: tối đa 50 món mỗi đơn (thay cho "không giới hạn"); giỏ có đồ ăn thì ghi "Đặt món"; tin Zalo ghi từng dòng kèm giá.
- **Mặc định chọn khi lập plan:**
  - Món tạo từ "+ Món mới" vẫn vào mọi menu như hiện nay, kể cả đồ ăn.
  - API nhận `temperature: "none"` trong dòng đặt, và vẫn nhận dòng đồ ăn bỏ trống `temperature`.
  - Body menu dùng tên trường `price` cho giá riêng của đồ ăn, cạnh `cold_price`/`hot_price`.
  - Trang đơn nhận ra đồ ăn qua dòng không có `temperature`. Đơn rất cũ (trước khi có loại món) cũng không có `temperature` nên sẽ ghi "Gọi thêm món"; chấp nhận vì chữ này vẫn đúng nghĩa.
- **Ràng buộc:**
  - Go API (gin, gorm, Postgres, migration nhúng không trigger/function); React/TS web (Vite, Tailwind, react-query). Giữ token màu, đích chạm 44 px và ngân sách 120 KB JS cho route khách (`make size`).
  - Migration `000012` chỉ thêm: mọi món cũ thành `drink`, không động vào dữ liệu loại hay đơn. **Sao lưu DB tiendouong trước khi deploy.** API tự chạy `migrate up` khi khởi động.
  - Mọi lần ghi món, loại hay menu phát `menu.updated` (`BroadcastAll`).
  - Báo cáo, CSV và hoa hồng (tính trên `orders.total`) không đổi.
  - Copy tiếng Việt; không nhắc plan hay phase trong code, test hoặc commit.
- **Ngoài phạm vi:** cỡ/suất hoặc mô tả riêng cho đồ ăn, tuỳ chọn đồ ăn (cay, topping), tách đơn bếp/quầy, xoá món, đổi chữ "Đặt nước".
- **Nghiệm thu:**
  1. Tạo "Bánh mì" kiểu Đồ ăn và nhập giá 30.000 trên Bảng giá. Trang khách hiện một dòng không ❄️/🔥 mà không cần tải lại.
  2. Đơn 1 Bánh mì và 1 Cà phê sữa lạnh 500ml: nút giỏ ghi "Đặt món"; thẻ đơn người bán và trang đơn khách hiện từng dòng kèm giá, đồ uống ghi "Lạnh · 500ml"; tin Zalo có "1 Bánh mì: 30.000đ" và "1 Cà phê sữa (lạnh, 500ml): 25.000đ" trước dòng Tổng; tổng đúng. Giỏ chỉ có đồ uống vẫn ghi "Đặt nước".
  3. Giá riêng theo menu của đồ ăn được áp; ô trống dùng giá Bảng giá.
  4. Đồ ăn chuyển Hết thì bị gạch chữ, không có nút +, và đặt món đó trả `409 PRODUCT_UNAVAILABLE`.
  5. Một dòng 25 món được nhận. Giỏ tổng 50 món thì mọi nút + bị khoá và có dòng "Tối đa 50 món mỗi đơn"; API nhận 50 món và trả 422 cho 51 món (kể cả khi chia nhiều dòng).
  6. Món cũ trên tiendouong vẫn là đồ uống, giá không đổi; đơn cũ hiện như trước.
  7. `make test`, `make lint`, `make build`, `make size` và `make e2e` đều qua.

## Các phase

| # | Phase | Trạng thái | Effort | Phụ thuộc |
|---|-------|------------|--------|-----------|
| 1 | [Migration, model, seed](./phase-01-db-migration.md) | completed | 0.25d | — |
| 2 | [API: món, loại, menu, trang khách, đơn, tin Zalo](./phase-02-api.md) | completed | 0.75d | 1 |
| 3 | [Web người bán: Bảng giá, Chi tiết, menu, thẻ đơn](./phase-03-web-seller.md) | completed | 0.75d | 2 (hợp đồng) |
| 4 | [Web khách: dòng đồ ăn, giỏ, "món", tối đa 50 món, "Đặt món"](./phase-04-web-customer.md) | completed | 0.75d | 2 (hợp đồng), 3 (kiểu dùng chung) |
| 5 | [E2E, tài liệu, sao lưu và deploy tiendouong](./phase-05-e2e-docs-deploy.md) | completed | 0.5d | 1–4 |

Chạy tuần tự. Phase 3 và 4 cùng sửa `apps/web/src/shared/lib/product-badge.ts` và `apps/web/src/mocks/*`: phase 3 thêm kiểu `VariantKey` dùng chung, phase 4 chỉ dùng lại.

## Hợp đồng API (chốt ở phase 2)

```jsonc
// Variant (người bán và khách). Thứ tự: cold, hot, none.
{ "temperature": "cold" | "hot" | "none", "volume_ml": 500 | null, "price": 30000, "available": true, "has_ice": false }
// Loại "none" luôn volume_ml = null, has_ice = false.

// GET /api/seller/products → { products: [SellerProduct] }
{ "id", "name", "kind": "drink" | "food", "image_url", "has_sweet", "sort", "menu_ids", "category_ids", "variants": [Variant] }

// POST/PUT /api/seller/products   body thêm "kind"?: "drink" | "food"
//   POST thiếu kind = "drink"; PUT thiếu kind = giữ nguyên.
//   Đổi kind khi món đã có loại → 422 fields.kind "Bỏ hết loại trước khi đổi Đồ uống/Đồ ăn".
//   kind = "food" → has_sweet luôn lưu false.
// PUT /api/seller/products/{id}/variants/none   {price, available?}: volume_ml và has_ice bị ép null/false.
//   Đồ ăn chỉ nhận "none", đồ uống chỉ nhận "cold"/"hot"; sai → 422 fields.temperature.
// PATCH .../variants/none/availability, DELETE .../variants/none: như loại khác (DELETE xoá cả menu_items.price).

// GET /api/t/{token} và menu.updated: products[].variants có thể là [{ "temperature": "none", ... }], has_sweet false.

// Menus: items[] = { product_id, cold_price, hot_price, price }   // price = giá riêng của loại "none"

// POST /api/t/{token}/orders items[] = { product_id, temperature?: "cold" | "hot" | "none", qty (≥ 1), sweet?, ice? }
//   Tổng qty sau khi gộp dòng ≤ 50 → nếu vượt: 422 fields.items "Tối đa 50 món mỗi đơn".
// orders.items[] của dòng đồ ăn: không có temperature, không có volume_ml.
// notifications payload: thêm "item_lines": ["1 Bánh mì: 30.000đ", ...]; "items_summary" giữ nguyên.
```

## Rủi ro

- **Payload đổi:** trang khách mở trước khi deploy không biết loại `none` (gặp `TEMP_ICON[undefined]`). Như lần deploy loại món trước, khách phải tải lại; `menu.updated` đẩy dữ liệu mới nhưng code cũ vẫn chạy. Deploy vào giờ vắng.
- **Tin Zalo dài hơn:** đơn 30 dòng thành tin khoảng 35 dòng. Kiểm giới hạn độ dài tin của Zalo trong `apps/api/internal/features/zalo` khi làm phase 2; nếu có giới hạn thì cắt danh sách và ghi "… và N món khác".
- **Tin trong hàng đợi lúc deploy:** payload cũ không có `item_lines` nên vẫn in như trước, không lỗi.
- **Tab menu cũ** gửi `items` không có `price` sẽ xoá giá riêng của đồ ăn ở menu đó (PUT thay toàn bộ items). Rủi ro giống hành vi hiện tại khi tab cũ thiếu trường mới.

## Kết quả (2026-12-10)

Mã, test và tài liệu xong; commit `041fdab`, `4718fe7`, `6f7ae15`, `e6a4031` đã đẩy lên `origin/master`.

Kiểm cục bộ:
- `make lint`, test Go, 271 test web, `make build` và giới hạn kích thước bundle (115,3 KB và 104,6 KB, dưới 120 KB) đều qua.
- Test tích hợp Go (`-tags integration`) qua hết trên Postgres tạm. Lần chạy đầu bắt một kỳ vọng sai trong `TestFoodProductConstraints`: dòng `none` có đá bị ràng buộc cũ `product_variants_check` chặn trước `product_variants_none_check`, vì Postgres kiểm CHECK theo thứ tự tên. Đã sửa test; migration đúng.
- E2E Chromium 20/20 qua, kể cả hai test `food.spec.ts`. WebKit không chạy được trên máy này vì thiếu thư viện hệ thống (libavif, libmanette…).
- Postgres dev qua entrypoint mặc định không khởi động được trên máy này (AppArmor chặn signal). Test tích hợp và e2e chạy trên Postgres tạm: user 70, dữ liệu trên tmpfs, `initdb` rồi `exec postgres`. Không nới AppArmor và không sửa file compose trong repo.

Deploy tiendouong ngày 2026-12-10 lúc 22:38, ngoài giờ bán (quán mở 07:00–21:00), theo yêu cầu của chủ:
- Sao lưu: `~/backups/sidecup/sidecup-tiendouong-before-food-20261210-2233.dump` (18 bảng dữ liệu; schema version 11; 23 đơn, 30 món, 35 loại, 54 `menu_items`, 5 quán).
- Diễn tập trên Postgres tạm khôi phục từ bản sao lưu: `migrate up` lên `12|f`, số liệu không đổi, dấu vân tay md5 của giá và đơn trùng production. Tạo một đồ ăn kèm giá menu, chạy file down (xoá sạch món và `menu_items` của nó, giữ 30 món, 54 `menu_items`), rồi `migrate up` lại.
- Nhãn lùi lấy từ image container đang chạy: `sidecup-tiendouong-api:before-food` (`158d169872ec`) và `-web:before-food` (`c25a2bd84dbb`). Bản mới: api `659dd9f40e11`, web `c66202d47ee6`.
- `make homelab-up CUSTOMER=tiendouong`. Sau khi lên bản:
  - `schema_migrations` ra `12|f`. Vẫn 23 đơn, 30 món (đều `drink`), 35 loại, 54 `menu_items`, 5 quán. Dấu vân tay giá và đơn trùng trước khi lên bản.
  - `api` healthy; `https://tiendouong-api.sidecup.app/api/healthz` trả `{"status":"ok"}`.
  - `GET /api/t/<mã>` trả 200 với danh sách món như cũ. `/api/seller/products` không có phiên trả 401.
  - Asset web đang phục vụ có "Đặt món", "Gọi thêm món", "Đồ ăn" và "Bỏ hết loại".
- Chưa kiểm:
  - Đơn thử có đồ ăn và tin Zalo theo từng dòng. Lúc deploy quán ngoài giờ bán (API trả `OUTSIDE_HOURS`), và tạo đồ ăn trên dữ liệu thật là việc của chủ.
  - Giới hạn 50 món trên production, cũng vì `OUTSIDE_HOURS` trả về trước. Test tích hợp và e2e đã phủ phần này.
  - Chủ có thể tự kiểm: tạo một đồ ăn ở Bảng giá, đặt thử trong giờ bán, rồi huỷ đơn.
- Lùi: dừng `api`, `pg_restore --clean --if-exists` bản sao lưu, gắn lại nhãn `:before-food` thành `latest` cho `-api` và `-web`, rồi `up -d --no-build api web`.

## Rollback

- Mã: revert các commit của tính năng và deploy lại image trước.
- DB: `000012` có `down` (xoá loại `none` và đồ ăn trước khi bỏ cột). Nếu đã có đơn đồ ăn thì đơn vẫn đọc được vì dòng đơn là JSON chụp lại.

## Câu hỏi còn mở

Không còn. Ba câu hỏi trước (giới hạn số lượng, chữ "Đặt món", giá từng dòng trong Zalo) đã được người dùng trả lời ngày 2026-12-10.
