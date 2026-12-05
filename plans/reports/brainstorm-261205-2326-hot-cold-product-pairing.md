# Brainstorm: ghép cặp món nóng/lạnh thành một lựa chọn cho khách

Ngày: 2026-12-05 · Nối tiếp plan `261205-2217-product-temperature-categories` (đã xong).

## Bối cảnh

Plan trước giữ món nóng và món lạnh là hai món riêng, khách không chọn loại. Người dùng muốn giữ cách quản lý đó cho admin, nhưng với khách, hai món này phải là một món có lựa chọn Nóng/Lạnh, mỗi lựa chọn hiện số ml admin đã cấu hình.

Bằng chứng trong code hiện tại:

- Mỗi món có `temperature` và `volume_ml` (`apps/api/migrations/000008_product_temperature_categories.up.sql`, `apps/api/internal/features/products/model.go`).
- Đơn gửi lên theo `product_id`. `MergeLines` lấy giá, loại món và dung tích từ món rồi chụp vào `OrderItem` (`apps/api/internal/features/orders/pricing.go`). `Summary()` đã in "(nóng, 360ml, ít ngọt)".
- Giỏ hàng web khoá dòng theo (món, ngọt, đá) (`apps/web/src/features/customer-menu/cart.ts`).
- Trang khách chia mục theo danh mục và tìm kiếm phía client (`customer-menu/components/menu-browser.tsx`, `customer-menu/search.ts`).
- Món không có API xoá; chỉ có tạo, sửa và bật/tắt còn hàng (`products/service.go`).

## Hợp đồng

- **Kết quả:**
  - Admin ghép một món Lạnh với một món Nóng trong form món. Admin vẫn thấy hai món riêng, với giá, ml, ảnh, danh mục, menu và trạng thái còn hàng riêng.
  - Khách thấy cặp đó là **một thẻ món**. Khi mở món, khách chọn giữa "Lạnh · 500ml" và "Nóng · 360ml" (kèm giá khi hai món khác giá).
  - Món chưa ghép hiện như hiện nay, không có lựa chọn loại.
- **Quyết định của người dùng (2026-12-05):**
  - Admin quản lý hai món riêng; khách thấy một món có lựa chọn.
  - Chỉ món có cả nóng và lạnh mới hiện lựa chọn.
  - **Chọn sẵn Lạnh** và làm nổi bật lựa chọn đang chọn bằng màu chữ.
  - Hai món ghép **không bắt buộc cùng tên**.
- **Ràng buộc:**
  - API đặt đơn, `MergeLines`, snapshot `orders.items`, tin Zalo, bảng đơn người bán và báo cáo không đổi. Khách chọn loại nào thì web gửi `product_id` của món đó.
  - Migration mới `000009` chỉ thêm cột và index, không chuyển dữ liệu, chạy được dù 000008 đã deploy hay chưa. Sao lưu DB của từng khách trước khi deploy như runbook.
  - Một cặp gồm đúng một món `cold` và một món `hot`. Mỗi món thuộc tối đa một cặp.
  - Payload menu khách chỉ thêm trường, nên client cũ vẫn chạy.
  - Mọi thay đổi ghép, bỏ ghép đẩy `menu.updated` (`BroadcastAll`), như các thay đổi món khác.
  - Màu chữ nổi bật phải đạt tương phản AA theo `docs/design.md`, cả khi chọn lẫn không chọn.
- **Không làm:**
  - Tự ghép theo tên.
  - Cỡ S/M/L hoặc biến thể thứ ba.
  - Gộp dữ liệu hai món thành một món.
  - Đổi định dạng đơn, tin Zalo, báo cáo hoặc CSV.
  - Đổi kiểu nút Độ ngọt và Đá.

## Phương án đã so sánh

| Phương án | Giả định chính | Hỏng đầu tiên khi |
|---|---|---|
| **A. `products.group_id` ghép cặp tường minh (chọn)** | Admin chịu ghép tay từng cặp một lần | Cần biến thể thứ ba (cỡ); khi đó chuyển sang bảng biến thể, dùng `group_id` làm điểm chuyển |
| B. Một món có cột riêng cho nóng/lạnh (ml theo từng loại) | Hai loại chung giá, chung giá menu | Người dùng đã loại: admin muốn hai món riêng; giá theo menu phải tách theo loại |
| C. Tự nhóm theo tên giống nhau | Tên hai món luôn trùng khớp | Ngay với dữ liệu hiện có ("Cacao bạc hà (nóng)"), lệch một dấu là tách nhóm |

Better approaches: không có. Hướng chọn đúng là hướng người dùng mô tả, và giữ nguyên toàn bộ đường đặt đơn (bằng chứng: `OrderItem` đã chụp loại món và dung tích theo `product_id`).

## Thiết kế

```text
products.group_id uuid NULL
CREATE UNIQUE INDEX products_group_temperature_key ON products (group_id, temperature) WHERE group_id IS NOT NULL
```

- **API admin:**
  - View món trả `paired_product_id` (món còn lại trong cặp, hoặc null).
  - Form gửi `paired_product_id`. Server kiểm tra món kia tồn tại, khác loại và chưa ghép với món khác. Sai thì trả `422 fields.paired_product_id`.
  - Lưu bằng cách gán cùng một `group_id` cho cả hai món; bỏ ghép thì đặt null cho cả hai.
  - Đổi `temperature` của món đang ghép trả `422 fields.temperature`.
  - Plan chốt ngữ nghĩa khi trường bị bỏ trống (giữ nguyên hay bỏ ghép), theo cách `menu_ids`/`category_ids` đang làm.
- **API khách:** `GET /api/t/:token` và `menu.updated` thêm `group_id` (nullable) cho mỗi món.
- **Web khách:**
  - Hàm thuần `groupProducts(products)` gom món cùng `group_id` có mặt trong menu đã tải. Nhóm hai món thì có lựa chọn loại; nhóm một món hiện như món đơn.
  - Thẻ lấy tên và ảnh của món đứng trước theo (sort, tên). Badge ghi "❄️ 500ml · 🔥 360ml". Hai món khác giá thì ghi "từ <giá thấp>".
  - Danh mục: thẻ nằm ở mọi mục mà một trong hai món thuộc về, mỗi mục một lần. Tìm kiếm khớp bất kỳ món nào trong nhóm và trả về một thẻ.
  - **Màn chọn món:**
    - Nhóm Loại có "❄️ Lạnh · 500ml" và "🔥 Nóng · 360ml", chọn sẵn Lạnh.
    - Nếu Lạnh đang hết thì chọn sẵn Nóng. Nút loại đang hết bị khoá và ghi "Hết".
    - Lựa chọn đang chọn nổi bật bằng màu chữ: Lạnh màu xanh dương, Nóng màu cam đỏ, chữ đậm, kèm dấu tích và viền cùng màu.
    - Độ ngọt, đá và giá đi theo món đang chọn; chọn Nóng thì ẩn phần chọn đá.
    - Bấm thêm vào giỏ thì thêm dòng với `product_id` của món đang chọn.
- **Web admin:**
  - Form món thêm ô chọn "Ghép với món nóng/lạnh". Ô này chỉ liệt kê món khác loại và chưa ghép, cùng món đang ghép.
  - Dòng món hiện nhãn "Ghép với: <tên> (<loại>)".

## Tiêu chí nghiệm thu

1. **Ghép hai món:** admin ghép "Cacao bạc hà" Lạnh 500ml với "Cacao bạc hà" Nóng 360ml. Khách thấy một thẻ; khi mở món thấy Lạnh được chọn sẵn và nổi bật bằng màu chữ, cùng nút Nóng · 360ml.
2. **Đặt cả hai loại:** chọn Nóng thêm một ly, giữ Lạnh thêm một ly, rồi đặt. Bảng đơn người bán và tin Zalo ra hai dòng "(nóng, 360ml)" và "(lạnh, 500ml)". `POST` đơn không đổi hợp đồng.
3. **Món chưa ghép, hoặc menu quán chỉ có một món của cặp:** hiện như món đơn, không có lựa chọn loại.
4. **Một loại hết:** nút loại đó bị khoá và ghi "Hết". Lạnh hết thì Nóng được chọn sẵn. Cả hai hết thì thẻ hiện hết.
5. **Kiểm tra ghép cặp:**
   - Ghép hai món cùng loại, ghép với món đã có cặp, hoặc ghép với id không tồn tại đều trả `422 fields.paired_product_id`.
   - Đổi loại của món đang ghép trả `422 fields.temperature`.
   - Index duy nhất chặn hai món cùng loại trong một nhóm ở mức DB.
6. **Bỏ ghép:** hai thẻ tách ra trên trang khách qua `menu.updated`. Dòng đã có trong giỏ vẫn đặt được.
7. **Danh mục và tìm kiếm:** nhóm có món thuộc hai danh mục hiện một thẻ ở mỗi mục. Gõ "cacao" ra đúng một thẻ cho cặp.
8. **Migration:** `000009` round-trip; mọi món cũ có `group_id NULL`, nên trang khách hiện giống trước khi ghép.
9. **Kiểm tra tự động:** `make test`, `make lint`, web `typecheck`/`test`/`build` và `make e2e` đều đạt. Có unit test cho `groupProducts` phủ các trường hợp 1, 3, 4 và 7, và e2e cho trường hợp 1–2.

## Rủi ro

- **Tên thẻ lệch tên món:** hai món ghép đặt tên khác nhau thì thẻ lấy tên món đứng trước. Bếp vẫn thấy đúng tên từng món qua snapshot. Đã chấp nhận.
- **Chọn sẵn Lạnh:** khách có thể bỏ qua lựa chọn. Màu chữ nổi bật và nhãn ml giảm rủi ro này; khi xác nhận, giỏ hàng hiện badge loại món cho từng dòng.
- **Độ phức tạp ở web:** phải gom nhóm trước khi chia danh mục, tìm kiếm và vẽ thẻ. Giữ logic gom nhóm trong một hàm thuần có test.

## Bàn giao

Bước tiếp theo: `/ak:plan` với hợp đồng này, rồi `/ak:cook`.

## Câu hỏi còn mở

- Màu chữ nổi bật chỉ áp dụng cho nhóm Loại (Lạnh xanh dương, Nóng cam đỏ), hay muốn đổi luôn kiểu nút Độ ngọt và Đá cho đồng bộ? Mặc định: chỉ nhóm Loại; Độ ngọt và Đá giữ nút nền navy như hiện nay.
