---
title: "Topping cho món"
description: "Thư viện topping dùng chung (tên, giá, ảnh, bật/tắt, lưu trữ) gắn vào từng món; khách chọn topping kèm số lượng ngay khi bấm + ở món, tiền topping cộng vào dòng đơn và không được ưu đãi giảm."
status: in-progress
priority: P1
effort: "4d"
branch: "feat/product-toppings"
tags: [feature, backend, frontend, database, api]
blockedBy: []
blocks: []
created: "2026-12-15T09:34:00.000Z"
---

# Topping cho món

## Hợp đồng

**Kết quả**

- Khách bấm `+` ở món có topping đang bật thì mở bảng chọn topping (ảnh, tên, giá, nút +/− cho từng topping), bấm "Thêm vào giỏ" là xong. Món không có topping vẫn vào giỏ ngay như hiện tại.
- Người bán có trang Topping để tạo, sửa (tên, giá, ảnh), bật/tắt và lưu trữ topping.
- Trong form của từng món, người bán chọn các topping gắn với món đó.
- Topping hiện ở giỏ, trang đơn của khách, thẻ đơn và chi tiết đơn của người bán, và tin Zalo.

**Quyết định của người dùng**

1. Tạo topping ở một màn hình riêng, sau đó vào từng món để gắn. Bật/tắt và lưu trữ nằm trên topping nên có hiệu lực ở mọi món đang gắn.
2. Ưu đãi chỉ tính trên giá món. Tiền topping không được giảm và không tính vào điều kiện đơn tối thiểu.
3. Khách chọn được số lượng cho từng topping.
4. Lưu trữ topping xong thì topping không còn hiện trong món nữa.
5. Topping có ảnh.
6. Số lượng topping tính cho **mỗi món** của dòng, tối đa 10 phần mỗi topping: 2 ly trà sữa với "Trân châu đen ×2" là mỗi ly 2 phần, tính tiền 4 phần. Nhãn dòng có từ 2 món ghi rõ "mỗi món:". Muốn hai ly khác topping thì thêm thành hai dòng. (Validation Session 1)
7. Topping vừa bị tắt hoặc lưu trữ thì giỏ đang mở tự bỏ topping đó, tính lại tiền và báo khách một dòng ("Quán vừa hết Nha đam, đã bỏ khỏi giỏ"). (Validation Session 1)
8. Không thêm lời giải thích "ưu đãi chỉ tính trên tiền món" ở giỏ; câu gợi ý "Mua thêm … để dùng ưu đãi" giữ nguyên. (Validation Session 1)

**Mặc định chọn khi lập plan** (chưa hỏi người dùng; không chặn việc làm, xem [Câu hỏi còn mở](#câu-hỏi-còn-mở))

- Topping không tính vào giới hạn 50 món mỗi đơn.
- Topping xếp theo cột `sort` rồi tên, giống món và danh mục.
- Đơn có ưu đãi vẫn phải trả tối thiểu 10.000đ tính trên tiền món như hiện tại (`promo.Engine` không đổi); tiền topping cộng thêm ở ngoài.
- Lưu trữ không khôi phục được qua giao diện, giống món. Tên topping được trùng nhau (hai món cần cùng tên khác giá thì tạo hai topping).
- Ảnh topping tải lên qua endpoint ảnh món đang có (`POST /api/seller/products/images`), không thêm endpoint mới.
- Không sửa topping của một dòng trong giỏ: khách bỏ dòng rồi thêm lại.

**Ràng buộc**

- Server tự tra tên và giá topping; client chỉ gửi mã topping và số lượng.
- `OrderItem.UnitPrice` giữ là giá món. `LineTotal = (UnitPrice + Σ giá topping × số lượng topping) × Qty`. `cartOf` và engine ưu đãi không đổi, nên phần giảm của một dòng không bao giờ vượt `UnitPrice × Qty`; `orders.Writer` (`checkMoney`) kiểm lại cả hai điều này trước khi ghi đơn.
- Đơn cũ (dòng không có `toppings`) đọc và hiển thị như trước; dòng không có topping không ghi trường `toppings` vào JSON.
- Giá 0đ hợp lệ.
- Topping đang tắt, đã lưu trữ hoặc không gắn với món: khách không thấy, API từ chối nếu vẫn gửi lên.
- Tạo, sửa, bật/tắt, lưu trữ topping và đổi topping của món đều đẩy `menu.updated` qua `menu.Broadcaster`.
- Gộp dòng ở API (`MergeLines`) và ở web (`sameKey`, `lineDiscounts`) phải dùng cùng một khoá: món, loại, ngọt, đá, và bộ topping dạng các cặp `"<mã>:<số lượng>"` sắp theo mã topping. Lệch khoá thì phần giảm hiện sai dòng.
- Nhãn topping dùng một định dạng ở mọi nơi (tin Zalo, thẻ đơn, giỏ, trang đơn): các topping nối bằng ` + `, số lượng 1 không ghi `×1`, dòng có từ 2 món thêm "mỗi món:".
- Trang khách giữ ngân sách 120 KB JS (`make size`) và vùng chạm 44px.
- Quy ước repo: migration không trigger/function, đơn chỉ ghi qua `orders.Writer`, comment tiếng Việt, sao lưu DB trước khi triển khai.

**Ngoài phạm vi**

- Giá topping riêng theo menu của từng quán.
- Nhóm lựa chọn bắt buộc, chọn size.
- Sửa topping của một dòng ngay trong giỏ.
- Chuyển tuỳ chọn ngọt/đá sang bảng chọn topping.
- Tồn kho topping.
- Nút gắn một topping cho nhiều món cùng lúc; nhập sẵn 14 topping bằng migration hoặc seed.
- Lời giải thích ưu đãi ở giỏ (quyết định 8).

**Nghiệm thu**

- Trà sữa 25.000đ với Trân châu đen ×2 (7.000đ) và Nha đam ×1 (5.000đ), 2 ly: dòng đơn 88.000đ, khớp ở giỏ, trang đơn của khách, thẻ đơn người bán và tin Zalo; nhãn là `2 Trà sữa (…) [mỗi món: Trân châu đen ×2 + Nha đam]`.
- Áp ưu đãi giảm theo dòng lên dòng trên: phần giảm không vượt 50.000đ (giá món × 2), 38.000đ tiền topping thu đủ.
- Cùng món, loại, ngọt, đá, cùng bộ topping và số lượng thì gộp một dòng; khác bất kỳ phần nào thì tách dòng.
- Tắt một topping: nó mất khỏi bảng chọn của mọi món trên menu khách đang mở và khỏi giỏ đang mở, khách thấy một dòng báo; bật lại thì hiện lại ở bảng chọn.
- Lưu trữ một topping: nó mất khỏi trang Topping, form món và menu khách; đơn cũ vẫn hiện tên, số lượng và giá.
- Gửi topping không gắn với món, đang tắt hoặc đã lưu trữ: API trả 409 `TOPPING_UNAVAILABLE`, không tạo đơn, và web chỉ bỏ topping ở đúng món bị từ chối. Gửi số lượng ngoài 1–10: API trả 422.
- Topping có ảnh thì hiện ảnh; không có thì hiện chữ cái đầu như món.
- Đơn tạo trước bản này mở được ở mọi màn hình, số tiền không đổi.

## Các phase

| # | Phase | Trạng thái | Effort | Phụ thuộc |
|---|-------|------------|--------|-----------|
| 1 | [Migration và model](./phase-01-db-migration.md) | Pending | 0.25d | — |
| 2 | [API: topping, gắn vào món, menu, giá đơn](./phase-02-api.md) | Pending | 1.25d | 1 |
| 3 | [Web người bán: trang Topping, form món, hiển thị đơn](./phase-03-web-seller.md) | Pending | 1d | 2 |
| 4 | [Web khách: bảng chọn topping, giỏ, trang đơn](./phase-04-web-customer.md) | Pending | 1d | 2 |
| 5 | [E2E, tài liệu, triển khai](./phase-05-e2e-docs-deploy.md) | Pending | 0.5d | 3, 4 |

Phase 3 và 4 chạy song song được sau phase 2, với chủ sở hữu file như sau: phase 3 sở hữu `apps/web/src/shared/api/orders.ts` và `apps/web/src/mocks/admin-handlers.ts`; phase 4 sở hữu `apps/web/src/mocks/db.ts` và `apps/web/src/mocks/customer-handlers.ts`. Phase 4 dùng lại `toppingsText` của phase 3 nên chờ phần đó xong.

## Hợp đồng API

```jsonc
// Topping (người bán)
{ "id": "uuid", "name": "Trân châu đen", "price": 7000, "image_url": null,
  "active": true, "sort": 0, "product_count": 12 }   // product_count: chỉ món chưa lưu trữ

// GET    /api/seller/toppings              → { "toppings": [Topping] }  // chưa lưu trữ; theo sort, tên
// POST   /api/seller/toppings              { name, price, image_url, sort } → 201 Topping (active = true)
// PUT    /api/seller/toppings/{id}         { name, price, image_url, sort } → Topping
// PATCH  /api/seller/toppings/{id}/active  { "active": false }              → Topping
// DELETE /api/seller/toppings/{id}         → lưu trữ, gỡ khỏi mọi món (mã trả về như DELETE món)

// Món (người bán): thêm topping_ids vào view và body
// GET /api/seller/products → mỗi món có "topping_ids": ["uuid"]  // luôn là mảng, không gồm topping đã lưu trữ
// POST/PUT /api/seller/products: "topping_ids": ["uuid"]         // thiếu = giữ nguyên, [] = bỏ hết

// Menu của khách: GET /api/t/{token} và data của menu.updated
{ "toppings": [ { "id": "uuid", "name": "Trân châu đen", "price": 7000, "image_url": null } ],
  "products": [ { "id": "uuid", "topping_ids": ["uuid"] /* theo sort, tên; chỉ topping đang bật */ } ] }

// Dòng gửi lên: POST /api/t/{token}/orders và /quote. qty của topping tính cho mỗi món của dòng.
{ "product_id": "uuid", "temperature": "cold", "qty": 2,
  "toppings": [ { "id": "uuid", "qty": 2 }, { "id": "uuid", "qty": 1 } ] }

// Dòng đơn trả về (khách và người bán); không có topping thì không có trường toppings
{ "name": "Trà sữa", "unit_price": 25000, "qty": 2, "line_total": 88000,
  "toppings": [ { "id": "uuid", "name": "Trân châu đen", "price": 7000, "qty": 2 },
                { "id": "uuid", "name": "Nha đam", "price": 5000, "qty": 1 } ] }

// Lỗi mới
// 404 TOPPING_NOT_FOUND
// 409 TOPPING_UNAVAILABLE { "topping_ids": ["uuid"],        // tắt, lưu trữ, hoặc không gắn với món
//                           "items": [ { "product_id": "uuid", "temperature": "cold", "topping_id": "uuid" } ] }
// 422 fields "items[i].toppings[j].qty"                    // từng phần tử ngoài 1–10, hoặc cộng các mã trùng vượt 10
// 422 fields "topping_ids"                                 // form món gửi topping không tồn tại
// 422 fields "image_url"                                   // ảnh topping không phải https://
```

## Rủi ro

| Rủi ro | Giảm thiểu |
|--------|------------|
| Web và API gộp dòng khác khoá nên phần giảm của báo giá rơi sai dòng giỏ | Khoá sắp theo mã topping ở cả hai bên, mỗi bên một hàm có tên; các ca test gộp dòng soi gương giữa `pricing_test.go` và `cart.test.ts`/`offers.test.ts`; E2E kiểm ưu đãi trên giỏ có hai dòng khác topping (phase 2, 4, 5) |
| Người bán tắt topping đúng lúc khách bấm đặt | API trả 409 `TOPPING_UNAVAILABLE` kèm cặp (món, loại, topping); web bỏ topping ở đúng dòng, tải lại menu, giữ idempotency key (phase 4) |
| Bếp hiểu "×2" là tổng cho cả dòng | Nhãn dòng có từ 2 món ghi "mỗi món:" ở tin Zalo, thẻ đơn, giỏ và trang đơn (phase 2, 3, 4) |
| Một đường ghi đơn sau này cho phép giảm lấn sang tiền topping | `checkMoney` của `orders.Writer` chặn `Discount > UnitPrice × Qty` và `LineTotal` lệch công thức (phase 2) |
| Bảng chọn topping làm trang khách vượt 120 KB | Dùng lại `BottomSheet` đang có trong chunk khách, không thêm thư viện; chạy `make size` trong phase 4 |
| Client cũ (tab mở từ trước khi triển khai) không gửi `toppings` | Trường không bắt buộc: đơn vẫn đặt được, chỉ không có topping |
| Web mới gặp API cũ trong lúc triển khai | Menu thiếu `toppings`/`topping_ids` được coi là mảng rỗng ở cả đường GET và WebSocket (phase 4) |
| Người bán đổi giá topping khi khách đang xem ưu đãi: giỏ đổi số nhưng không báo giá lại | Hành vi đang có với giá món; bước đặt trả 409 `total_changed` và web báo giá lại. Không đổi trong bản này |
| Khách thấy tổng giỏ gồm topping nhưng gợi ý "Mua thêm …" tính trên tiền món | Người dùng đã chọn không giải thích (quyết định 8); khách hỏi thì quầy trả lời |
| Mỗi request tối đa 30 dòng, giỏ cho 50 món; topping làm số dòng khác nhau tăng nhanh | Giới hạn có từ trước, không đổi; theo dõi nếu có khách chạm ngưỡng |
| Gắn 4 topping cho mọi đồ uống phải mở từng món | Chấp nhận theo quyết định 1; ghi ở Câu hỏi còn mở |
| `menu.updated` to thêm | Topping nằm một lần ở gốc payload, món chỉ mang `topping_ids` |
| Tên topping trong E2E đụng nhau giữa lượt Chromium và WebKit | Tên dựng bằng `uniq()`, lưu trữ topping đã tạo sau mỗi test (phase 5) |

## Rollback

- Trước triển khai: sao lưu DB theo `docs/runbook.md` và gắn nhãn `:before-toppings` cho image API và web đang chạy ([phase 5](./phase-05-e2e-docs-deploy.md)).
- Lùi code: chạy lại hai image `:before-toppings`. Bản cũ đọc được đơn có `toppings` (bỏ qua trường lạ trong JSON) và `line_total` vẫn đúng, nhưng **không hiện dòng topping** trên thẻ đơn và trang đơn. Vì vậy trước khi lùi phải liệt kê các đơn chưa xong có topping và báo cho quầy (câu SQL ở phase 5).
- Giỏ của khách đang có topping khi lùi web: bản cũ hiện và gửi dòng không topping, tổng chỉ gồm tiền món.
- Lùi schema: chỉ khi cần, khôi phục bản sao lưu. File down xoá hai bảng mới và làm mất topping đã nhập. Không chạy `make migrate-down` (lệnh này lùi toàn bộ migration).

## Câu hỏi còn mở

Không câu nào chặn việc làm; các điểm dưới đây chạy theo mặc định ở trên và đổi được sau mà không phải làm lại phần khác.

1. Thứ tự topping: đang dùng cột `sort` do người bán nhập (giống món và danh mục). Nếu muốn theo thứ tự tạo thì bỏ ô "thứ tự" ở hộp thoại topping.
2. Mức trả tối thiểu 10.000đ của đơn có ưu đãi: đang tính trên tiền món (engine không đổi). Tính trên cả tiền topping thì phải sửa engine ưu đãi.
3. Gắn topping cho nhiều món cùng lúc (ví dụ 4 topping cho mọi đồ uống) hiện phải mở từng món; có cần làm thêm sau bản này không?

## Red Team Review

### Session 1 — 2026-12-15

**Người phản biện:** Security Adversary (Fact Checker), Failure Mode Analyst (Flow Tracer), Assumption Destroyer (Contract Verifier).
**Số điểm sau khi gộp trùng:** 14 (0 Critical, 5 High, 9 Medium). **Nhận:** 11. **Nhận một phần:** 1. **Người dùng quyết:** 1. **Bác:** 1.
**Người dùng duyệt:** "Áp dụng theo đề xuất".

| # | Điểm phát hiện | Mức | Xử lý | Áp vào |
|---|----------------|-----|-------|--------|
| 1 | 409 `TOPPING_UNAVAILABLE` chỉ trả `topping_ids`, web bỏ topping ở cả món vẫn bán được nó | High | Nhận: thêm `items[{product_id, temperature, topping_id}]`, `dropToppings` bỏ theo cặp | plan (Hợp đồng API), phase 2, 4 |
| 2 | Nhãn "×2" không nói là mỗi món; dấu phẩy giữa topping lẫn với dấu phẩy của `Summary()` | High | Nhận: ngoặc vuông, nối ` + `, "mỗi món:" khi dòng có từ 2 món | plan (Ràng buộc), phase 2, 3, 4 |
| 3 | Rollback thiếu bước gắn nhãn image; lùi code làm đơn đang làm mất dòng topping; giỏ có topping gặp web cũ | High | Nhận: nhãn `:before-toppings`, câu SQL liệt kê đơn đang mở, ghi rõ hành vi giỏ | plan (Rollback), phase 4, 5 |
| 4 | `TestMigrateRoundTrip` ghi cứng version 16; `make migrate-down` lùi toàn bộ migration | High | Nhận: sửa thành 17, bỏ bước migrate-down trên DB dev | phase 1 |
| 5 | Tên topping cố định trong E2E đụng nhau ở lượt WebKit; câu "giảm đúng 5.000đ × số món" mơ hồ | High | Nhận: `uniq()`, lưu trữ sau mỗi test, tổng tiền cụ thể | phase 5 |
| 6 | `ToppingReq.Qty` không kiểm từng phần tử (âm, 0, tràn khi cộng) | Medium | Nhận: `gte=1,lte=10` từng phần tử, kiểm lại sau khi cộng, web chỉ giữ `qty ≥ 1` | phase 2, 4 |
| 7 | `checkMoney` chưa chặn giảm lấn sang tiền topping và `LineTotal` lệch công thức | Medium | Nhận: thêm ba điều kiện, sửa dữ liệu test cũ | plan (Ràng buộc), phase 2 |
| 8 | Hàm kiểm URL ảnh dùng chung chưa có chỗ đặt, nguy cơ vòng import | Medium | Nhận: đặt ở `platform/httpx`; `products` dùng SQL thô, không import `toppings` | phase 1, 2, 3 |
| 9 | Mock người bán nằm ở `admin-handlers.ts`; hai phase song song cùng sửa `mocks/db.ts`; `CartLine` viết tay trong test; trùng tên `toppingsKey` | Medium | Nhận: sửa danh sách file, chủ sở hữu, đổi tên `toppingSignature` | plan (Các phase), phase 3, 4 |
| 10 | `product_count` đếm cả món đã lưu trữ; lưu món không làm mới danh sách topping | Medium | Nhận: đếm kèm `archived_at IS NULL`, làm mới `toppingsKey` | phase 2, 3 |
| 11 | Đường GET của menu không mặc định `toppings`/`topping_ids` khi API cũ | Medium | Nhận: chuẩn hoá một chỗ cho cả GET và WebSocket, thêm test trang | phase 4 |
| 12 | Khoá gộp phụ thuộc thứ tự menu; test Go và TS không ràng nhau; mock báo giá không trả offer | Medium | Nhận một phần: khoá sắp theo mã topping, ca test soi gương, mock trả offer. Bác file fixture JSON chung hai app (thêm hạ tầng cho một bảng test) | plan (Ràng buộc), phase 2, 4, 5 |
| 13 | Gợi ý "Mua thêm …" tính trên tiền món trong khi giỏ hiện tổng gồm topping | Medium | Người dùng quyết: không giải thích (Validation Session 1, câu 2) | plan (Quyết định 8, Rủi ro) |
| 14 | `cartKey` không chứa giá nên đổi giá topping không báo giá lại ngay | Medium | Bác: hành vi có sẵn với giá món, đã có 409 `total_changed` và `refresh()` (`page.tsx:146`, `use-quote.ts`). Sửa câu khẳng định trong phase 4 và ghi vào Rủi ro | plan (Rủi ro), phase 4 |

Các khẳng định về tiền được cả ba người phản biện xác nhận trên code: engine giới hạn giảm dòng ở `UnitPrice × Qty`, đơn cũ đọc được, 409 giữ idempotency key, mọi route topping nằm sau `SellerAuth`, server tự tra giá.

### Whole-Plan Consistency Sweep
- Files reread: plan.md, phase-01-db-migration.md, phase-02-api.md, phase-03-web-seller.md, phase-04-web-customer.md, phase-05-e2e-docs-deploy.md
- Decision deltas checked: 14
- Reconciled stale references: 1 (phase 3 ghi nhầm nơi lưu trữ món là `admin-products/page.tsx`; đúng là `product-form.tsx`)
- Unresolved contradictions: 0

## Validation Log

### Session 1 — 2026-12-15
**Trigger:** Cổng kiểm duyệt của `/ak-plan --hard` sau red-team; ba điểm trong plan đang chạy theo mặc định của người lập plan và ảnh hưởng tới công thức tiền, nhãn và trải nghiệm khách.
**Questions asked:** 3

#### Questions & Answers

1. **[Assumptions]** Số lượng topping tính thế nào khi khách đặt nhiều món? Ví dụ 2 ly trà sữa, chọn Trân châu đen ×2.
   - Options: Mỗi món, tối đa 10 (Recommended) | Mỗi món, tối đa 5 | Cho cả dòng
   - **Answer:** Mỗi món, tối đa 10
   - **Rationale:** Quyết định công thức `LineTotal`, giới hạn 422 và chữ "mỗi món:" trên nhãn để bếp không làm thiếu topping.

2. **[Scope]** Ưu đãi chỉ tính trên tiền món (bạn đã chốt). Giỏ hiện tổng gồm topping, nên gợi ý "Mua thêm 10.000đ để dùng ưu đãi" có thể làm khách khó hiểu. Giải thích cho khách bằng cách nào?
   - Options: Ghi chú ở giỏ (Recommended) | Sửa câu gợi ý | Không giải thích
   - **Answer:** Không giải thích
   - **Rationale:** Giữ engine ưu đãi và giỏ không đổi; rủi ro khách hỏi lại quầy được ghi ở mục Rủi ro.

3. **[Tradeoffs]** Khi người bán tắt một topping đang nằm trong giỏ của khách, giỏ tự bỏ topping đó và tính lại tiền. Có báo cho khách không?
   - Options: Báo một dòng (Recommended) | Im lặng
   - **Answer:** Báo một dòng
   - **Rationale:** Tổng tiền đổi mà khách không thao tác; một dòng toast cho biết lý do.

#### Confirmed Decisions
- Số lượng topping: tính cho mỗi món, tối đa 10 — giữ công thức đã lập, thêm "mỗi món:" trên nhãn.
- Lời giải thích ưu đãi: không làm — nằm ngoài phạm vi bản này.
- Topping bị bỏ khỏi giỏ: báo bằng toast đang có của trang khách.

#### Action Items
- [x] Chuyển ba điểm trên từ "Mặc định" sang "Quyết định của người dùng" (6, 7, 8).
- [x] Phase 2 và 3: nhãn "mỗi món:" trong `Label()` và `toppingsText`.
- [x] Phase 4: `removedToppingNames` và toast; không thêm ghi chú ưu đãi.
- [x] Bỏ hai câu đã trả lời khỏi Câu hỏi còn mở.

#### Impact on Phases
- Phase 2: `Label()` có nhánh `Qty ≥ 2`; thông báo 422 ghi "cho một món"; engine ưu đãi và câu gợi ý không đổi.
- Phase 3: `toppingsText(toppings, lineQty)` thay cho `itemToppings(it)`.
- Phase 4: thêm `removedToppingNames`, toast ở giỏ và ở bảng chọn; test trang cho toast.
- Phase 5: E2E kiểm dòng "mỗi món:" và toast khi tắt topping.

### Verification Results
- **Tier:** Standard (5 phase, 3 vai kiểm chứng chạy trong red-team)
- **Claims checked:** 142
- **Verified:** 126 | **Failed:** 11 | **Unverified:** 5

#### Failures
11 khẳng định sai do red-team tìm ra (3 của Flow Tracer, 8 của Contract Verifier) đã được sửa trong plan qua các điểm được nhận ở Red Team Review; sau khi sửa không còn khẳng định sai nào đã biết. 5 khẳng định chưa kiểm được ở bước lập plan vì cần code chạy thật (trong đó có kích thước chunk khách sau khi thêm bảng chọn); chúng nằm trong mục Kiểm chứng của phase 4 và 5.

### Whole-Plan Consistency Sweep
- Files reread: plan.md, phase-01-db-migration.md, phase-02-api.md, phase-03-web-seller.md, phase-04-web-customer.md, phase-05-e2e-docs-deploy.md
- Decision deltas checked: 3
- Reconciled stale references: 0 (rà chung một lượt với red-team sau khi sửa xong cả sáu file; tìm theo các tên và câu cũ như `itemToppings`, `seller-handlers`, "×2, Nha đam", "không hiện thông báo" không còn chỗ nào sót)
- Unresolved contradictions: 0
