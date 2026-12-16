---
phase: 5
title: "E2E, tài liệu, sao lưu và triển khai"
status: pending
priority: P1
effort: "0.5d"
dependencies: [3, 4]
---

# Phase 5: E2E, tài liệu, sao lưu và triển khai

## Mục tiêu

Chứng minh các tiêu chí nghiệm thu bằng E2E, cập nhật tài liệu, rồi đưa lên tiendouong an toàn. Sau phase này người bán tự nhập 14 topping qua trang Topping.

## File

- Tạo `apps/web/e2e/toppings.spec.ts`
- Sửa `apps/web/e2e/fixtures.ts` (helper tạo topping, gắn vào món và lưu trữ qua API người bán)
- Sửa `docs/api.md`, `docs/acceptance-p0.md`, `docs/runbook.md`; `docs/README.md` nếu có danh sách trang người bán hoặc tính năng
- Ghi journal trong `plans/journals/` theo mẫu các file ở đó

## Các bước

### E2E

<!-- Updated: Red Team Session 1 - tên topping duy nhất mỗi lượt chạy, dọn sau test, tổng tiền cụ thể -->

- [ ] `fixtures.ts`: helper `createTopping(name, price)` trả về mã topping, `linkToppings(productId, ids)` và `archiveTopping(id)`, gọi API người bán theo cách các helper tạo món đang làm. Không thêm topping vào seed.
- [ ] Bảng `toppings` dùng chung toàn hệ thống, còn Playwright chạy Chromium rồi WebKit nối tiếp trên cùng một DB (`workers: 1`). Vì vậy mọi tên topping trong spec dựng bằng `uniq()` của `fixtures.ts` (ví dụ `uniq("Trân châu đen")`), và mỗi test lưu trữ mọi topping nó đã tạo trong `afterEach`, kể cả khi test đỏ giữa chừng. Mọi phép tìm trên trang dùng đúng tên duy nhất đó.
- [ ] `toppings.spec.ts` (Chromium và WebKit), với món trà giá `P` lấy từ fixture, topping A 7.000đ và topping B 5.000đ:
  - Người bán vào trang Topping, tạo A và B qua giao diện, mở form của món trà và gắn cả hai. Trang khách đang mở nhận được mà không tải lại.
  - Khách bấm `+` ở món trà: bảng chọn mở, chọn A ×2 và B ×1, thêm vào giỏ, tăng số lượng dòng lên 2. Giỏ hiện dòng "mỗi món: A ×2 + B" và tổng đúng `(P + 19.000) × 2`. Đặt đơn.
  - Trang đơn của khách và thẻ đơn người bán hiện cùng dòng topping đó và cùng một tổng.
  - Thêm lần nữa cùng món cùng topping: gộp vào dòng cũ; thêm với B ×2: thành dòng riêng.
  - Món nước lọc trong fixture (không gắn topping): bấm `+` vào giỏ ngay, không có bảng chọn.
  - Người bán tắt B khi giỏ khách đang có một dòng 2 món với A ×2 và B ×1: toast báo tên B, dòng giỏ mất B, tổng từ `(P + 19.000) × 2` xuống `(P + 14.000) × 2`; mở bảng chọn không còn B; bật lại thì bảng chọn có lại.
  - Người bán lưu trữ A: mất khỏi trang Topping, form món và bảng chọn của khách; đơn đã đặt ở trên vẫn hiện tên và tiền như cũ.
  - Một ưu đãi giảm theo món trên món trà (dựng như `campaigns.spec.ts`), giỏ có hai dòng cùng món trà khác topping: phần giảm hiện đúng từng dòng và chỉ trên tiền trà, tiền topping giữ nguyên, tổng trên trang đơn khớp giỏ.
- [ ] Chạy lại các spec cũ có thao tác bấm `+` (`happy-path`, `variants`, `food`, `campaigns`, `unavailable-product`): món không topping vẫn vào giỏ ngay nên không cần sửa; nếu spec nào đỏ thì tìm nguyên nhân trước khi sửa spec.

### Tài liệu

- [x] `docs/api.md`: mục Người bán thêm năm route topping và `topping_ids` của món; mục Khách thêm `toppings`/`topping_ids` của `GET /api/t/{token}`, `toppings` của dòng gửi lên ở `/orders` và `/quote`, `toppings` trong dòng đơn trả về, công thức `line_total`, lỗi `TOPPING_UNAVAILABLE` (kèm `topping_ids` và `items`) và 422 số lượng; mục WebSocket ghi `menu.updated` có `toppings`; mục Ưu đãi ghi rõ ưu đãi và mức trả tối thiểu chỉ tính trên tiền món.
- [x] `docs/acceptance-p0.md`: thêm dòng cho topping ở phần khách và phần người bán, trỏ tới đúng tên test đã viết ở các phase trước và `e2e/toppings.spec.ts`; sửa dòng "gộp dòng cùng món + loại + tuỳ chọn" thành có cả topping.
- [x] `docs/runbook.md`: thêm đoạn cho `000017_toppings` theo mẫu các đoạn `000008`, `000011` đang có: migration chỉ thêm hai bảng; các bước sao lưu, gắn nhãn image, lên bản, kiểm tra; và cách lùi ở mục Sao lưu và triển khai bên dưới.
- [x] Đối chiếu từng câu mới trong docs với code và test trước khi xong; không chép chi tiết mà code đã tự mô tả.
- [x] Journal trong `plans/journals/`: quyết định giữ `UnitPrice` là giá món, khoá gộp dòng dùng chung, và những gì đã hoãn (gắn hàng loạt, giá topping theo menu).

### Cổng chất lượng

- [ ] `ak host gate -- make test`, `make lint`, `make build`, `make size`, `make e2e`: tất cả xanh. Cổng nào đỏ thì sửa nguyên nhân, không nới test.

### Sao lưu và triển khai

<!-- Updated: Red Team Session 1 - gắn nhãn image trước khi lên bản; liệt kê đơn đang mở có topping trước khi lùi -->

- [x] Sao lưu DB tiendouong theo `docs/runbook.md`; khôi phục bản sao vào DB thử, chạy `migrate up` của `000017` trên đó, kiểm hai bảng mới có và số đơn, số món không đổi.
- [x] **Hỏi người dùng xác nhận trước khi triển khai.** Triển khai API và web cùng lần, ngoài giờ cao điểm (API tự chạy `migrate up` khi khởi động).
- [x] Trước `make homelab-up`, gắn nhãn cho **image của container đang chạy** để lùi được mà không build lại (`homelab-up` chạy `up -d --build` và ghi đè tag `latest`):
  `docker tag $(docker inspect -f '{{.Image}}' sidecup-<khách>-api-1) sidecup-<khách>-api:before-toppings`, tương tự cho `-web`.
- [ ] Sau triển khai: `SELECT version, dirty FROM schema_migrations` ra `17|f`; `GET /api/t/<token>` có `toppings: []`; mở một đơn cũ ở trang khách và trang người bán, số tiền không đổi; tạo một topping thử, gắn vào một món, đặt một đơn thử có topping (bàn thử có SĐT nhận Zalo thì xem tin có dòng topping), huỷ đơn thử, lưu trữ topping thử.
- [x] Ghi nhật ký triển khai vào thư mục plan.
- [ ] Báo người bán: vào trang Topping nhập 14 topping, rồi mở từng món để gắn (danh sách ở phần dữ liệu người dùng đưa trong yêu cầu gốc).

### Cách lùi

- [ ] Lùi code: chạy lại hai image `:before-toppings`. Không chạy file down; schema chỉ lùi bằng bản sao lưu, và hai bảng mới không ảnh hưởng bản cũ.
- [ ] Trước khi lùi, liệt kê các đơn chưa xong có topping và báo cho quầy, vì bản cũ không hiện dòng topping trên thẻ đơn (tiền vẫn đúng):

  ```sql
  SELECT id, status, created_at, items
  FROM orders
  WHERE status IN ('sent', 'accepted', 'delivering')
    AND jsonb_path_exists(items, '$[*].toppings');
  ```

- [ ] Sau khi lùi, giỏ đang mở của khách có topping sẽ hiện và gửi dòng không topping với tổng chỉ gồm tiền món (xem [phase 4](./phase-04-web-customer.md)); không cần thao tác thêm.

## Kiểm chứng

- Mọi cổng ở trên xanh.
- `make e2e` chạy hai lần liên tiếp trên cùng một DB đều xanh (không còn topping sót lại từ lượt trước).
- Từng tiêu chí trong mục Nghiệm thu của [plan.md](./plan.md#hợp-đồng) có ít nhất một test tự động nêu tên trong `docs/acceptance-p0.md`.
- Trên tiendouong sau triển khai: đơn cũ hiện như trước, đơn thử có topping đúng tiền.

## Rủi ro và rollback

- Trang khách mở từ trước khi triển khai chưa có bảng chọn topping cho tới khi tải lại; đơn từ các trang đó vẫn đặt được, chỉ không có topping.
- Triển khai và thao tác trên DB thật là việc ra ngoài: chỉ làm khi người dùng xác nhận.
- Lùi code làm các đơn đang làm mất dòng topping trên màn hình người bán: làm theo mục Cách lùi ở trên trước khi đổi image.
