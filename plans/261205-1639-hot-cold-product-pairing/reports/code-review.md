# Code review: ghép cặp món lạnh/nóng (working tree chưa commit)

Ngày: 2026-12-06 · Phạm vi: toàn bộ thay đổi chưa commit (34 file sửa + file mới) · Người review: code-reviewer

## Phạm vi và cách kiểm

- API: `products/{pairing,dto,repository,service,model}.go`, `menu/{repository,service}.go`, migration `000009`, các test unit và integration.
- Web: `customer-menu/*`, `admin-products/*`, `mocks/*`, `e2e/pairing.spec.ts`.
- Docs: `api.md`, `runbook.md`, `acceptance-p0.md`, `design.md`, `prd.md`.
- Đã chạy:
  - `go test ./...` (unit): xanh.
  - `go vet -tags integration` cho `app` và `db`: sạch.
  - `pnpm vitest run src/features/customer-menu src/features/admin-products`: 74/74 xanh ở 2 lần chạy. Lần chạy đầu có 1 test fail ở `document.title` (page.test.tsx:172); chạy lại thì xanh, nên có vẻ là flake không liên quan tới thay đổi này.
- Không chạy được: integration (`-tags integration`) và Playwright vì không có Docker/Postgres. Mọi kết luận về hành vi Postgres ở dưới là suy ra từ code và ngữ nghĩa Postgres, chưa có bằng chứng chạy thật.

## Đánh giá chung

Mô hình dữ liệu, tri-state JSON, nhóm thẻ phía khách và mock nhìn chung bám đúng hợp đồng. Có **một lỗi nghiêm trọng**: thứ tự ghi trong `Update` làm đúng luồng "đổi loại món thì bỏ ghép" của form người bán trả 500. Test integration đã viết cho đúng trường hợp này nhưng chưa được chạy. Ngoài ra khoá hàng có một kẽ hở race thật, và comment về việc giữ lựa chọn của sheet qua `menu.updated` mô tả hành vi không tồn tại.

---

## Critical

### C1. Đổi loại món kèm bỏ ghép (hoặc ghép sang món khác) trả 500: UPDATE nhiệt độ chạy trước khi nhả nhóm cũ

- **Vị trí:** `apps/api/internal/features/products/service.go:132-145` (`Updates` ghi `temperature` ở dòng 132, `writePair` mới gỡ nhóm cũ ở dòng 143); kích hoạt từ `apps/web/src/features/admin-products/components/product-form.tsx:261-266`.
- **Kịch bản lỗi:**
  1. A là món lạnh, đang ghép với B nóng trong nhóm `g`.
  2. Người bán mở form của A, bấm "Nóng". Form tự đặt `paired_product_id = null` và hiện "Đã bỏ ghép vì đổi loại món". Lưu sẽ gửi `PUT {temperature:"hot", paired_product_id:null}`.
  3. `planPair` cho qua (plan: `prevGroup = g`, `partner = nil`).
  4. Câu `UPDATE products SET temperature='hot' …` chạy khi A vẫn còn `group_id = g`. B cũng là `(g, hot)`, nên Postgres ném `23505` trên `products_group_temperature_key` ngay ở câu này. Index unique không deferrable nên lỗi bật ngay.
  5. Lỗi này không đi qua `writePair`, nên không được map thành 422. `httpx.Fail` trả `500 INTERNAL "Có lỗi xảy ra"`.
  6. Kịch bản thứ hai cũng hỏng theo đúng cách đó: A lạnh, ghép với B nóng, được đổi sang nóng và ghép với C lạnh trong cùng một lần lưu.
- **Bằng chứng:**
  - `pairing_integration_test.go:174-180` ("Đổi loại cùng lúc bỏ ghép thì được") khẳng định 200. Theo code hiện tại, test này phải fail.
  - `docs/api.md:126` hướng dẫn "gửi `null` cùng loại mới để đổi".
  - Unit test `TestPlanPairRules` ("null unpairs, even with a new temperature") chỉ kiểm `planPair` nên không bắt được lỗi.
  - Mock MSW chấp nhận luồng này, nên `admin-products/page.test.tsx` ("đổi loại món thì bỏ món ghép…") vẫn xanh.
- **Cách sửa:** tách `writePair` thành hai bước, và nhả nhóm cũ **trước** câu `Updates`:
  ```go
  // trong Update, sau planPair, trước Updates:
  if !plan.keep && plan.prevGroup != nil {
      if err := clearGroup(ctx, tx, *plan.prevGroup); err != nil { return err }
  }
  // ... Updates(...) ... syncLinks(...)
  // sau đó chỉ setGroup khi plan.partner != nil
  ```
  Cách khác: đưa `"group_id": nil` vào map `Updates` khi `!plan.keep`. Sau khi sửa, chạy `go test -tags integration ./internal/app -run Pairing` trên máy có Postgres trước khi merge.

---

## High

### H1. Race khi khoá: món đang ghép bị bỏ sót, nên trường vắng có thể bỏ ghép ngầm hoặc trả 500

- **Vị trí:** `apps/api/internal/features/products/repository.go:131-136` (`lockPairRows`) và `pairing.go:46-60` (`planPair` coi "self có nhóm nhưng không thấy partner trong rows" là chưa ghép).
- **Nguyên nhân:**
  - Subquery `(SELECT group_id FROM products WHERE id = self)` là InitPlan. Nó chạy một lần trên snapshot của câu lệnh.
  - Khi `FOR UPDATE` phải chờ một transaction khác rồi kiểm tra lại hàng (EvalPlanQual), Postgres dùng lại giá trị cũ của InitPlan. Hàng partner lúc chụp snapshot còn `group_id NULL`, nên hoàn toàn không được quét.
- **Kịch bản:**
  1. Tx1 là `PUT P {paired_product_id: S}`. Nó giữ khoá S và P, chưa commit.
  2. Tx2 là `PUT S {name: "…"}` không gửi `paired_product_id`, tức là "giữ cặp". Client API có thể làm vậy; tài liệu cho phép. Subquery của Tx2 thấy group của S là `NULL`, nên Tx2 chỉ khoá S và chờ.
  3. Tx1 commit. Tx2 nhận S với `group_id = g` mới, nhưng `rows` không có P. Vì `current == nil`, kết quả là `want = nil` và `plan.prevGroup = g`.
  4. `writePair` gọi `clearGroup(g)`: **cặp vừa ghép bị bỏ ngầm**. Response trả `paired_product_id: null`, trái với hợp đồng "vắng = giữ".
  5. Biến thể: nếu Tx2 cũng đổi `temperature` thì kiểm tra `errPairTempKept` bị bỏ qua. Câu `Updates` lại đụng index unique như C1 và trả 500.
- **Mức độ thực tế:** cần hai thao tác ghi đồng thời của người bán (hai tab, hoặc tab cộng script). Hiếm, nhưng kết quả là sai dữ liệu một cách im lặng.
- **Cách sửa (chọn một):**
  - Đơn giản nhất cho hệ một người bán: mở đầu transaction ghép bằng `SELECT pg_advisory_xact_lock(<hằng số>)` để tuần tự hoá mọi `Create`/`Update` món.
  - Hoặc: sau `lockPairRows`, nếu `self.GroupID != nil` mà không có partner trong `rows`, chạy lại truy vấn khoá. Lúc này self đã bị khoá nên nhóm của nó không đổi được nữa. Nếu gặp `40P01` thì map thành lỗi thử lại.
  - Trong cả hai trường hợp, thêm phòng thủ ở `planPair`: nếu self có nhóm mà không tìm thấy partner thì trả lỗi thay vì coi là chưa ghép.

---

## Medium

### M1. Sheet không bao giờ nhận thẻ mới sau `menu.updated`; comment mô tả sai và nhánh "món vừa hết thì về mặc định" không bao giờ chạy

- **Vị trí:**
  - `apps/web/src/features/customer-menu/page.tsx:43,137,145`: `picking` là ảnh chụp `MenuCard` lúc bấm, không được tính lại từ `products` mới.
  - `components/product-sheet.tsx:26-33`: comment ghi "menu.updated thay đối tượng thẻ nhưng giữ key", và dòng 33 có logic `chosen?.available ? … : defaultVariant`.
- **Kịch bản:**
  1. Khách mở thẻ Cacao, chọn Lạnh.
  2. Người bán tắt Lạnh (hết món). `menu.updated` tới.
  3. Sheet vẫn hiện Lạnh còn bán, đúng giá cũ, và cho thêm vào giỏ. Giỏ sau đó mới đánh dấu "Hết món" qua `unavailableIds`.
  4. Tương tự, đổi giá hoặc bỏ ghép khi sheet đang mở không hiện ra.
- **Ghi chú:** việc ảnh chụp bị cũ đã có từ trước (bản cũ giữ `MenuProduct`). Tuy vậy thay đổi này khẳng định ngược lại và thêm logic dựa trên giả định sai. Focus #6 ("giữ lựa chọn qua `menu.updated`") chỉ đúng vì không có gì đổi; không có test nào phát `menu.updated` khi sheet đang mở.
- **Cách sửa:**
  - Lưu `pickingKey` (và id món đã chọn) thay vì đối tượng thẻ.
  - Ở page, tính `cards = groupProducts(products)` một lần, dùng chung với `MenuBrowser`, rồi tra lại thẻ theo key mỗi lần render.
  - Nếu key biến mất (bỏ ghép thì `group_id` mất), chuyển sang thẻ đơn của món đang chọn hoặc đóng sheet.
  - Thêm test: mở sheet, phát `menu.updated` với Lạnh hết, kiểm tra Nóng được chọn và Lạnh bị khoá.

### M2. Docs khẳng định hành vi và độ phủ test chưa đúng

- `docs/api.md:126`: "gửi `null` cùng loại mới để đổi". Hiện tại trả 500 (xem C1).
- `docs/acceptance-p0.md:114`: liệt kê `app/TestProductPairingValidation` và `db/TestProductGroupAllowsOneProductPerTemperature` là "Tự động", như thể đã xanh. Chưa test integration nào trong thay đổi này được chạy, và `TestProductPairingValidation` sẽ fail theo C1.
- **Sửa:** giữ nguyên câu chữ sau khi sửa C1, nhưng chỉ coi các dòng acceptance là đã xác minh sau khi `make test` (có integration) và `make e2e` thực sự chạy xanh.

### M3. Mock MSW lệch API ở hai chỗ

- **Vị trí:** `apps/web/src/mocks/admin-handlers.ts:153-162`.
  - Mock cho phép đổi loại kèm `null` (thành công), trong khi API hiện trả 500. Đây là lý do test web không bắt được C1. Hết lệch sau khi sửa C1.
  - `paired_product_id: "x"`: mock trả "Món ghép không tồn tại"; API trả "Sai kiểu dữ liệu" (`BindJSON` gặp `UnmarshalTypeError`). Hiện form chỉ gửi id lấy từ danh sách nên ít ảnh hưởng, nhưng hợp đồng trong mock sai.
- **Sửa:** trong `planPair` của mock, kiểm tra dạng UUID trước và trả `invalid({paired_product_id: "Sai kiểu dữ liệu"})`.

---

## Low

### L1. Ô chọn món ghép hiện "Không ghép" khi tải danh sách món lỗi, nhưng vẫn gửi id cũ

- **Vị trí:** `apps/web/src/features/admin-products/components/product-form.tsx` (khối `<select id="product-pair">`).
- **Kịch bản:** `allProducts` lỗi thì `pairable` rỗng, nhưng `value` vẫn là id partner. React chọn option đầu tiên ("Không ghép") để hiển thị. Người bán thấy "Không ghép", bấm Lưu, mà form vẫn gửi id cũ nên vẫn giữ cặp.
- **Sửa:** khi `allProducts.error`, hoặc khi value không có trong `pairable`, thêm một `<option>` cho partner hiện tại (lấy tên từ `product`), hoặc khoá select.

### L2. Luôn gửi `paired_product_id` từ form gây ghi đè mất cập nhật

Form mở từ trước có thể ghi đè một cặp vừa được ghép ở tab khác:

1. Tab 1 mở form của A (chưa ghép).
2. Tab 2 ghép B với A.
3. Tab 1 lưu A với `null`, và cả cặp bị bỏ.

`menu_ids` cũng có cùng vấn đề, và đây là lựa chọn "form luôn gửi" người dùng đã duyệt. Chỉ ghi lại để biết. Nếu muốn chặn, chỉ gửi field khi giá trị khác giá trị ban đầu.

### L3. Chữ "Hết" trên ô hết món là 4.26:1

- **Vị trí:** `apps/web/src/features/customer-menu/components/product-sheet.tsx:154`. `text-destructive` (≈ `#e7000b`) trên `bg-muted` (`#f2f2f2`) đo được 4.26:1, cỡ `text-xs`.
- WCAG 1.4.3 miễn cho điều khiển bị disabled, và `aria-label` đã mang chữ "Hết", nên đây không phải lỗi AA. Tuy vậy `docs/design.md` mô tả kiểu này cạnh câu "đều đạt AA". Nếu muốn chắc thì dùng `text-foreground` hoặc nền trắng cho nhãn.
- Các tỉ lệ còn lại đã kiểm bằng công thức WCAG và đúng như docs: 6.03, 4.76, 6.70, 5.18. Màu Nóng trên `active:bg-accent` lúc nhấn thẻ là 4.41:1, nhưng chỉ thoáng qua.

### L4. Phần cuối `TestProductGroupAllowsOneProductPerTemperature` không chứng minh gì

`apps/api/internal/platform/db/db_integration_test.go`, ba dòng cuối: test đặt `NULL` cho hai hàng vốn đã `NULL`/không xung đột. Muốn chứng minh "hai món cùng loại không ghép không đụng nhau" thì đã có `coldA`/`coldB` ở đầu test. Nên bỏ hoặc thay bằng một assert có ý nghĩa.

### L5. Trùng helper và lan phạm vi

- `isPgError` được sao lại trong `products/pairing.go:108` thay vì dùng chung với `menus/service.go`. Chấp nhận được vì là hàm private ở package khác, nhưng nếu có thêm chỗ thứ ba thì nên chuyển vào `platform/db`.
- Có ba thay đổi UI ngoài phạm vi plan: `category-bar.tsx` (`active:bg-accent`), `cart-sheet.tsx` (footer sticky có viền/padding), `page.tsx` (`pb` theo safe-area). Chúng nhỏ và vô hại, nhưng nên tách commit riêng (`style(web): …`).

---

## Kết quả theo từng focus area

1. **Ghi cặp, transaction, khoá, index:**
   - Khoá theo thứ tự id giúp tránh deadlock khi hai tab ghép chéo.
   - Race "hai người cùng ghép một món H": transaction đến sau chờ khoá H, đọc lại bản mới và trả `errPairTaken`. **Đúng.**
   - Lỗi ở C1 (thứ tự ghi) và H1 (subquery InitPlan cũ).
2. **Tri-state JSON:** đúng. Lỗi decode có `Field` nên `BindJSON` trả 422 đúng ô; đã kiểm bằng `dto_test.go`. Chuỗi rỗng `""` cũng trả 422.
3. **Xoá một món của cặp:** không có endpoint xoá món. `menu_items` tham chiếu `products` không cascade, nên không có đường API nào tạo nhóm một món. Web vẫn phòng hờ: nhóm thiếu món hoặc hai món cùng loại sẽ hiện thành thẻ đơn.
4. **Menu chỉ có một món của cặp:** `groupProducts` cho ra thẻ đơn và không có lựa chọn Loại. Đúng, có test.
5. **Hết món và món mặc định:** `defaultVariant`, `cardPrice` và thẻ khoá khi hết cả hai đều đúng, có test. Riêng sheet đang mở thì không cập nhật (M1).
6. **Giữ lựa chọn qua `menu.updated`:** xem M1.
7. **Dòng giỏ sau khi bỏ ghép:** dòng giỏ giữ theo `product_id`. `isPaired` được tính lại nên chữ màu tự tắt. Đúng, có test web và integration.
8. **Accessibility:** đúng: `aria-pressed`, `disabled` và `aria-label` "…, Hết", toast `aria-hidden` cùng một vùng `role="status"` duy nhất, emoji `role="img"`/`aria-hidden`. Tương phản xem L3.
9. **Mock khớp API:** xem M3.
10. **Docs:** xem M2.

## Việc cần làm theo thứ tự

1. Sửa C1 (nhả nhóm cũ trước `Updates`). Chạy integration `Pairing*` và `TestMigrateRoundTrip` trên máy có Postgres.
2. Sửa H1 (advisory lock hoặc khoá lại khi thiếu partner, cộng phòng thủ trong `planPair`).
3. Sửa M1 (tra lại thẻ theo key) và thêm test `menu.updated` khi sheet đang mở.
4. Sửa M3 (kiểm UUID trong mock). Xác nhận lại M2 sau khi `make test` và `make e2e` xanh.
5. Xử lý các mục Low tuỳ ý. Tách các thay đổi style ngoài phạm vi sang commit riêng.

## Trạng thái plan

- **Phase 1–4:** đã có code. Phase 2 và 4 **chưa thể coi là xong**: acceptance 5 và 10 ("`make test`… `make e2e` pass") chưa được chạy, và test integration "đổi loại kèm `null`" sẽ fail theo C1.
- Không có plan ID hay số phase trong code, tên test hoặc comment. Comment viết bằng tiếng Việt.

## Câu hỏi còn mở

- Có chấp nhận advisory lock toàn cục cho mọi lần ghi món không (một người bán, tải thấp)? Hay muốn khoá theo hàng có vòng thử lại?

## Xử lý (2026-12-06)

- **C1:** đã sửa.
  - `releasePair` bỏ cặp cũ trước câu `Updates` ghi loại món, `joinPair` ghép sau.
  - Integration test có sẵn ("Đổi loại cùng lúc bỏ ghép thì được") phủ trường hợp này, nhưng vẫn cần chạy trên máy có Postgres.
- **H1:** đã sửa mà không cần advisory lock.
  - `lockPair` khoá lại bằng một câu lệnh mới (snapshot mới) khi món có nhóm mà chưa thấy món ghép.
  - Món đã bị khoá nên nhóm của nó không đổi thêm; mọi transaction muốn ghép món kia lại đều phải khoá món này trước.
  - Unit test mới: `TestMissingPartnerOnlyWhenGroupHasNoOtherLockedRow`.
- **M1:** đã sửa.
  - `page.tsx` tra thẻ mới nhất theo key.
  - Thẻ biến mất do bỏ ghép thì sheet giữ bản cũ tới khi khách đóng.
  - Test mới cho trường hợp sheet đang mở thì món vừa hết. Đã xác nhận test fail khi bỏ phần sửa.
- **M2:** `api.md` đúng sau khi sửa C1. Bảng nghiệm thu giữ "Tự động" (test đã có); plan ghi rõ là integration và e2e chưa chạy.
- **M3:** lệch đổi loại kèm `null` đã hết vì API giờ trả 200 như mock. Thông báo uuid sai giữ nguyên, vì id trong mock không phải uuid.
- **L1:** đã sửa. Khi chưa có danh sách món, ô chọn bị khoá và hiện "Món đang ghép".
- **L2:** giữ theo quyết định đã duyệt.
- **L3:** `design.md` ghi tỉ lệ 4.3:1 và lý do được miễn.
- **L4:** test giờ ghép món lạnh thứ hai ở một nhóm khác.
- **L5:** chưa xử lý.
  - `isPgError` vẫn chép riêng trong package `products`; bản ở `menus` không export.
  - Các chỉnh UI ngoài plan còn trong diff, để người commit tách riêng.
