# API

Hợp đồng HTTP và WebSocket của `apps/api`. Nguồn chân lý là code (`apps/api/internal/features/*/handler.go`, `dto.go`); tài liệu này tóm tắt để web, notifier và người vận hành tra cứu.

## Quy ước chung

- JSON UTF-8. Tiền là số nguyên VND. Thời gian là RFC 3339 (`2026-10-01T08:00:00+07:00`).
- Lỗi luôn có dạng:

  ```json
  { "error": { "code": "MA_LOI", "message": "Câu tiếng Việt cho người dùng", "details": { } } }
  ```

  `422 VALIDATION` có `details.fields` theo tên field JSON, ví dụ `{"phone": "...", "items[0].qty": "..."}`.
- Mọi request có thể gửi `X-Request-Id`; server trả lại header này (sinh mới nếu thiếu) để dò log.
- Response cần đồng bộ đồng hồ (đơn, danh sách đơn, menu) có `server_time`. Web tính "quá 60 giây" theo `server_time`, không theo đồng hồ máy khách.

| Mã lỗi | HTTP | Khi nào |
|--------|------|---------|
| `CLIENT_ID_REQUIRED` | 400 | Route khách thiếu `X-Client-Id` dạng UUID |
| `IDEMPOTENCY_KEY_REQUIRED` | 400 | POST đơn thiếu `Idempotency-Key` dạng UUID |
| `INVALID_JSON` | 400 | Body không phải JSON hợp lệ hoặc có field lạ |
| `UPLOAD_READ` | 400 | Body ảnh tải lên bị đứt giữa chừng (mạng chập chờn, quá thời gian đọc) |
| `UNAUTHENTICATED` | 401 | Thiếu/hết hạn cookie phiên, hoặc sai bearer `/internal` |
| `INVALID_PASSWORD` | 401 | Đăng nhập sai mật khẩu |
| `NOT_OWNER` | 403 | Khách huỷ đơn hoặc chọn cách trả cho đơn của máy khác |
| `QR_NOT_FOUND`, `ORDER_NOT_FOUND`, `CAMPAIGN_NOT_FOUND`, `PARTNER_NOT_FOUND`, `PRODUCT_NOT_FOUND`, `VARIANT_NOT_FOUND`, `TOPPING_NOT_FOUND`, `MENU_NOT_FOUND`, `NOTIFICATION_NOT_FOUND` | 404 | |
| `QR_REVOKED` | 410 (GET menu) / 409 (POST đơn) | Mã đã thu hồi |
| `PAUSED`, `OUTSIDE_HOURS`, `PARTNER_INACTIVE` | 409 | Không nhận đơn; `OUTSIDE_HOURS` có `details.hours_today` |
| `PRODUCT_UNAVAILABLE` | 409 | `details.items: [{product_id, temperature}]`: mọi loại món hết, bị bỏ hoặc không có trong menu của quán (`temperature` là `null` khi dòng đặt không ghi loại); `details.product_ids` giữ danh sách món cho client cũ |
| `TOPPING_UNAVAILABLE` | 409 | `details.items: [{product_id, temperature, topping_id}]`: topping của dòng đó đang tắt, đã lưu trữ hoặc không gắn với món (`temperature` như dòng gửi lên); `details.topping_ids` là các mã topping đó. Trả sau `PRODUCT_UNAVAILABLE` (đơn có cả hai lỗi thì báo món trước) và trước lỗi `422` theo trường. Không tạo đơn |
| `CAMPAIGN_UNAVAILABLE` | 409 | POST đơn có `campaign_id` mà ưu đãi không áp được nữa: `details.reason ∈ {inactive, not_eligible, limit_reached, total_changed}` và `details.hint` là câu gợi ý cho khách. Không tạo đơn |
| `MENU_IN_USE` | 409 | Xoá menu đang có quán dùng |
| `IDEMPOTENCY_MISMATCH` | 409 | Key đã dùng bởi máy khác |
| `INVALID_TRANSITION` | 409 | Chuyển trạng thái không hợp lệ hoặc thua cuộc đua; `details.current_status` |
| `BANK_NOT_CONFIGURED` | 409 | VietQR, hoặc khách chọn chuyển khoản, khi chưa cài tài khoản ngân hàng |
| `PAYMENT_ALREADY_CHOSEN` | 409 | Đơn đã có cách trả; `details.payment_preference` là lựa chọn đã lưu |
| `ORDER_NOT_ACCEPTED` | 409 | Khách chọn cách trả khi quán chưa nhận đơn |
| `VIETQR_NOT_READY` | 409 | Mã chuyển khoản cho khách khi đơn chưa chọn chuyển khoản hoặc không ở `accepted`/`delivering`; `details.current_status` |
| `VALIDATION` | 422 | |
| `FILE_TOO_LARGE` | 413 | Ảnh tải lên quá 5 MB |
| `UPLOAD_FAILED` | 502 | Kho ảnh (R2) lỗi khi lưu ảnh |
| `UPLOAD_DISABLED` | 503 | API chạy không có cấu hình `R2_*` |
| `RATE_LIMITED` | 429 | Có header `Retry-After` |

## Vận hành

| Method | Path | |
|--------|------|-|
| GET | `/healthz`, `/api/healthz` | Tiến trình sống (`/api/healthz` để thử đường proxy) |
| GET | `/readyz` | Ping DB (timeout 1 giây); 503 nếu DB không trả lời |

## Khách (công khai, header `X-Client-Id: <uuid>` bắt buộc)

`client_id` là UUID do web sinh, lưu `localStorage` (fallback cookie). Không phải dữ liệu cá nhân.

### `GET /api/t/{token}`

Menu của bàn. Ghi một page view (mỗi mã QR, mỗi ngày theo `APP_TZ`, mỗi `client_id` một lần). `404 QR_NOT_FOUND`, `410 QR_REVOKED`.

```json
{
  "partner": { "name": "Quán test" },
  "table_label": "Bàn 1",
  "eta_minutes": 7,
  "ordering": { "enabled": false, "reason": "closed", "hours_today": ["11:00–13:30"] },
  "products": [{ "id": "…", "name": "Cà phê sữa", "image_url": null, "has_sweet": true, "category_ids": ["…"], "topping_ids": ["…"],
                 "variants": [{ "temperature": "cold", "volume_ml": 500, "price": 22500, "list_price": 25000, "available": true, "has_ice": true },
                              { "temperature": "hot", "volume_ml": 360, "price": 22000, "available": false, "has_ice": false }] }],
  "categories": [{ "id": "…", "name": "Cà phê" }],
  "toppings": [{ "id": "…", "name": "Trân châu đen", "price": 7000, "image_url": null }],
  "my_orders": [{ "id": "…", "code": "AB12CD", "status": "accepted" }],
  "campaigns": [{ "id": "…", "name": "Mua 2 tặng 1", "description": "…" }],
  "menu_discount": { "name": "Khai trương", "percent": 10, "ends_at": "…" },
  "price_changes_at": "…",
  "server_time": "…"
}
```

`ordering.reason`: `paused` (tạm ngưng) > `closed` (ngoài giờ) > `inactive` (quán ngừng). `products` chỉ gồm món trong menu của quán và có ít nhất một loại; món chưa có loại nào bị ẩn. `variants` là các loại của món: đồ uống có tối đa một `cold` và một `hot` (lạnh trước), đồ ăn có đúng một loại `none` (không dung tích, không đá, `has_sweet: false`): `price` là giá riêng của menu cho loại đó nếu có, không thì giá ở Bảng giá; loại hết vẫn có mặt với `available: false`; `volume_ml` là dung tích (ml), `null` chỉ ở dữ liệu cũ chưa ghi; `has_ice` luôn `false` ở loại `hot`. `category_ids` là danh mục của món (có thể rỗng, có thể nhiều); `categories` chỉ gồm danh mục có ít nhất một món trong `products`, theo `sort` rồi tên. Web chia menu thành các mục theo danh mục khi có từ hai nhóm, món không thuộc danh mục nào vào nhóm "Khác", và tìm món phía client. `topping_ids` là các topping khách chọn được cho món: chỉ topping đang bật, chưa lưu trữ và đã gắn với món, theo `sort` rồi tên của topping (luôn là mảng, rỗng khi món không có topping); `toppings` là chi tiết của các topping đó, mỗi topping một lần và cùng thứ tự, giá dùng chung cho mọi menu. Khi khách bấm thêm món, web mở bảng chọn cho món có `has_sweet`, loại có `has_ice` hoặc món có `topping_ids`: độ ngọt và đá chọn bằng ô tích, topping (nếu có) nằm ngay dưới; món không có cả ba thì vào giỏ ngay. `my_orders`: tối đa 5 đơn của thiết bị này tại bàn này trong ngày. `campaigns`: ưu đãi đang bật, gán cho quán, trong khoảng ngày và khung giờ lúc này (luôn là mảng); không đếm lượt nên ưu đãi hết lượt vẫn có mặt, số tiền giảm và đủ điều kiện hay chưa lấy từ báo giá bên dưới.

`menu_discount`: đợt [giảm giá toàn menu](#giảm-giá-toàn-menu) đang chạy của quán, `null` khi không có (luôn có khoá). Khi có, `variants[].price` đã là giá bán sau giảm và `variants[].list_price` là giá gốc; `list_price` vắng khi không có đợt hoặc làm tròn không đổi giá. Giá topping không giảm. `price_changes_at`: mốc sớm nhất sắp tới mà giá menu của quán đổi (đợt đang chạy hết, hoặc đợt đã hẹn bắt đầu), `null` khi không có; web hẹn giờ tải lại menu ngay sau mốc này theo `server_time`, nên khách không cần sự kiện từ server khi đợt tự hết giờ.

### `POST /api/t/{token}/orders`

Header `Idempotency-Key: <uuid>`. Rate limit 10/phút theo `client_id` và 30/phút theo IP.

```json
{ "items": [{ "product_id": "…", "temperature": "cold", "qty": 2, "sweet": "less", "ice": "none",
              "toppings": [{ "id": "…", "qty": 2 }] }], "note": "ít đá", "phone": "0901234567",
  "name": "Chị Lan", "address": "Toà 21 Bv 108, Số 11 Hàn Thuyên",
  "campaign_id": "…", "expected_total": 45000 }
```

- `temperature ∈ {cold, hot, none}` chọn loại của món (`none` là đồ ăn). Chỉ được bỏ trống khi món có đúng một loại (đồ ăn, hoặc client cũ); món có hai loại mà thiếu → `422` ở `fields["items[i].temperature"]`.
- `qty ≥ 1`; tổng `qty` mọi dòng (cả đồ ăn lẫn đồ uống) tối đa 50 món mỗi đơn, vượt → `422` ở `fields.items` "Tối đa 50 món mỗi đơn"; 1..30 dòng; `note` ≤ 200 ký tự.
- `sweet ∈ {less, medium, sweet}` chỉ gửi khi món có độ ngọt; `ice ∈ {none, less, normal}` chỉ gửi khi loại đó có đá (`has_ice`). Vắng thì mặc định `medium`/`normal`.
- `toppings` không bắt buộc: `[{id, qty}]`, tối đa 50 phần tử mỗi dòng. `qty` là số phần cho **một** món (dòng 2 ly với `qty: 2` là 4 phần), 1..10; mã lặp lại trong cùng dòng được cộng, tổng vượt 10 → `422` ở `fields["items[i].toppings[j].qty"]` "Mỗi topping tối đa 10 phần cho một món" (vị trí đầu tiên của mã đó). Topping không tính vào giới hạn 50 món. Topping đang tắt, đã lưu trữ hoặc không gắn với món → `409 TOPPING_UNAVAILABLE`.
- `phone` bắt buộc: vắng, rỗng hoặc chỉ có khoảng trắng → `422 VALIDATION` ở `fields.phone`, không tạo đơn. Giá trị phải là 10 số bắt đầu bằng 0 sau khi bỏ khoảng trắng/dấu chấm/gạch; `+84` được đổi thành `0`. Đơn cũ vẫn có thể có `customer_phone = null` vì SĐT bị xoá sau 90 ngày; đơn như vậy không nhận tin trạng thái.
- `name` (≤ 60 ký tự) và `address` (≤ 200 ký tự) không bắt buộc; vắng, rỗng hoặc chỉ có khoảng trắng thì lưu `null`, quá dài → `422` ở `fields.name` / `fields.address`. Hai trường này chỉ có trong view người bán (`customer_name`, `customer_address`), không có trong view công khai, tin Zalo, báo cáo hay bản export, và bị xoá cùng SĐT sau 90 ngày.
- `campaign_id` không bắt buộc: ưu đãi khách chọn. Có thì bắt buộc `expected_total` (tổng sau giảm khách đã thấy trên giỏ), thiếu → `422` ở `fields.expected_total`. Server khoá ưu đãi, tính lại trong cùng transaction tạo đơn và trả `409 CAMPAIGN_UNAVAILABLE` khi ưu đãi tắt/hết hạn/ngoài khung giờ/không gán cho quán (`inactive`), giỏ chưa đủ điều kiện (`not_eligible`), hết lượt trong ngày hoặc tổng (`limit_reached`), hoặc tổng tính lại khác `expected_total` (`total_changed`). Web bỏ chọn ưu đãi, hiện `hint` và giữ `Idempotency-Key` để khách gửi lại.
- `expected_total` không có `campaign_id` vẫn được nhận và vẫn được so: server tính lại tổng theo giá lúc đặt (gồm đợt giảm toàn menu đang chạy), lệch thì trả `409 CAMPAIGN_UNAVAILABLE` với `reason: "total_changed"`, `hint: "Giá vừa thay đổi, vui lòng xem lại giỏ hàng"`, không tạo đơn. Web luôn gửi tổng đang hiện trên giỏ; khi gặp `total_changed` nó tải lại menu để giỏ lấy giá mới, báo giá lại và giữ `Idempotency-Key`. Client không gửi `expected_total` thì đơn được tạo theo giá lúc đặt như trước.
- Server tự tra giá theo loại (giá menu của loại, không thì giá Bảng giá, rồi trừ đợt giảm toàn menu nếu có), tự tra giá topping, và gộp các dòng cùng món, loại, độ ngọt, đá và cùng bộ topping kèm số lượng; hai dòng cùng món khác topping là hai dòng. `201` đơn mới; `200` khi key đã dùng (trả lại đơn cũ, bỏ qua body).
- Response: view công khai của đơn (xem dưới) + `server_time`.

### `POST /api/t/{token}/quote`

Báo giá ưu đãi cho giỏ hiện tại; không ghi gì. Rate limit 60/phút theo `client_id` và 600/phút theo IP (riêng với POST đơn, vì web gọi lại mỗi lần đổi giỏ). Body `{ "items": [...] }` cùng dạng dòng với POST đơn; lỗi mã/quán/món/topping như POST đơn (`409 QR_REVOKED`, `PRODUCT_UNAVAILABLE`, `TOPPING_UNAVAILABLE`, `422`).

```json
{ "subtotal": 50000, "list_subtotal": 55000, "menu_discount": { "name": "Khai trương", "percent": 10, "amount": 5000 },
  "offers": [{ "id": "…", "name": "Giảm 10%", "description": "…", "eligible": true, "discount": 5000, "total": 45000,
               "lines": [{ "index": 0, "discount": 3000 }, { "index": 1, "discount": 2000 }] },
             { "id": "…", "name": "Đơn từ 200k giảm 30k", "description": "…", "eligible": false,
               "reason": "not_eligible", "hint": "Mua thêm 150.000đ để dùng ưu đãi", "discount": 0, "total": 50000, "lines": [] }] }
```

`offers` gồm mọi ưu đãi đang bật gán cho quán; `reason ∈ {inactive, not_eligible, limit_reached}` chỉ có khi `eligible=false`, `hint` là câu gợi ý cho khách (vắng khi không có). Không kiểm giờ mở cửa. `lines[].index` là vị trí dòng sau khi server gộp dòng trùng. `total` là số web gửi lại làm `expected_total`. `subtotal` và `total` gồm cả tiền topping; `discount` và điều kiện của ưu đãi chỉ tính trên tiền món. Tiền món sau giảm không xuống dưới 10.000đ (giảm bị cắt bớt, xem [Ưu đãi](#ưu-đãi)). `subtotal` tính theo giá bán (đã trừ giảm toàn menu) và ưu đãi tính trên giá bán đó; `list_subtotal` tính theo giá gốc. `menu_discount` là phần giảm toàn menu của cả giỏ, `null` khi không có đợt hoặc đợt không làm giỏ rẻ hơn.

### `GET /api/orders/{id}` và `POST /api/orders/{id}/cancel`

View công khai (không có SĐT, không có `client_id`):

```json
{
  "id": "…", "code": "AB12CD", "status": "sent",
  "items": [{ "product_id": "…", "name": "Bạc xỉu", "unit_price": 29000, "qty": 2, "sweet": "less", "ice": "normal", "temperature": "cold", "volume_ml": 500, "line_total": 58000 }],
  "note": null, "subtotal": 58000, "discount_total": 0, "campaign_name": null, "menu_discount": null, "total": 58000, "partner_name": "Quán test", "table_label": "Bàn 1",
  "cancel_reason": null, "payment_method": null, "payment_preference": null,
  "created_at": "…", "accepted_at": null, "delivering_at": null, "paid_at": null, "closed_at": null, "updated_at": "…",
  "menu_path": "/t/AbC123", "eta_minutes": 7, "notify_zalo": true, "transfer_available": true,
  "server_time": "…"
}
```

- `items[].temperature` và `items[].volume_ml` chụp từ loại lúc đặt (đổi món sau không ảnh hưởng đơn cũ). Đơn đặt trước khi món có loại có thể thiếu hai trường đó; `volume_ml` vắng khi loại không có dung tích. Dòng đồ ăn không có cả `temperature` lẫn `volume_ml`.
- `items[].toppings`: `[{id, name, price, qty}]` với tên và giá chụp lúc đặt, `qty` là số phần cho một món, theo thứ tự topping trên menu; vắng khi dòng không có topping (đơn cũ cũng vậy). `unit_price` luôn là giá món; `line_total = (unit_price + Σ price × qty của topping) × qty`.
- `subtotal` là tổng trước giảm, `total` là số khách trả (`subtotal − discount_total`). Đơn dùng ưu đãi có `campaign_name` (tên chụp lúc đặt) và `items[].discount` ở dòng được giảm (vắng khi 0); `line_total` vẫn là giá trước giảm. Đơn cũ trước khi có ưu đãi: `subtotal = total`, `discount_total = 0`.
- Đơn đặt trong đợt giảm toàn menu: `items[].unit_price` là giá bán sau giảm, `items[].list_price` là giá gốc (vắng khi dòng không được giảm); `line_total` và `subtotal` tính theo giá bán. `menu_discount: {name, percent, amount}` chụp lúc đặt (`amount = Σ (list_price − unit_price) × qty`), `null` ở đơn không được giảm và đơn cũ. Giá gốc của đơn là `subtotal + menu_discount.amount`. View người bán có cùng hai trường.
- `menu_path`: đường tương đối về menu của bàn (`/t/` + token đã mã hoá URL) cho nút "Gọi thêm nước"; origin web tự ghép nên chạy được khi web và API khác host. Luôn có, kể cả khi mã đã thu hồi (trang menu khi đó chuyển sang `/revoked`).
- `eta_minutes`: số phút người bán hẹn khi nhận đơn. Trang đơn đếm lùi theo `accepted_at + eta_minutes` so với `server_time` ("còn khoảng N phút"), không cần tin mới từ server. Đơn chưa được nhận, hoặc nhận trước khi có trường này, trả cài đặt thời gian pha hiện tại của người bán.
- `payment_preference ∈ {cod, transfer}`: cách trả khách chọn trên trang đơn, `null` khi chưa chọn. Khi người bán bấm "Đã giao", server ghi `payment_method` theo lựa chọn này (`transfer` → `transfer`, `cod` hoặc chưa chọn → `cash`).
- `transfer_available`: người bán đã cài tài khoản ngân hàng, nên trang đơn cho khách chọn chuyển khoản sau khi quán nhận đơn.
- `notify_zalo`: `true` chỉ khi đơn có SĐT **và** Zalo đang liên kết, phiên chưa hết hạn. Chỉ lộ cờ này, không bao giờ lộ SĐT; SĐT bị xoá khi purge người nhận nên đơn cũ thành `false`.

### `POST /api/orders/{id}/payment-preference`

Body `{preference}` với `preference ∈ {cod, transfer}`. Trả view công khai như trên (`Cache-Control: no-store`) và phát `order.updated` cho người bán lẫn trang đơn. Chỉ chọn được sau khi quán nhận đơn (`accepted`/`delivering`), để khách chọn chuyển khoản là thấy mã ngay. Mỗi đơn chọn một lần, không đổi được, và không ghi `order_events`.

- `403 NOT_OWNER`: `X-Client-Id` không phải máy đặt.
- `422 VALIDATION`: thiếu `preference` hoặc giá trị lạ (`details.fields.preference`).
- `409 BANK_NOT_CONFIGURED`: chọn `transfer` khi người bán chưa cài ngân hàng; `cod` vẫn được.
- `409 PAYMENT_ALREADY_CHOSEN`: đơn đã có lựa chọn.
- `409 ORDER_NOT_ACCEPTED`: đơn còn `sent`, quán chưa nhận.
- `409 INVALID_TRANSITION`: đơn đã đóng; `details.current_status`.

### `GET /api/orders/{id}/vietqr`

`{payload, amount, purpose, bank_bin, bank_account, bank_account_name}`, giống hệt route của người bán, `Cache-Control: no-store`. Chỉ trả khi khách đã chọn `transfer` **và** đơn đang `accepted` hoặc `delivering`, nên khách không chuyển tiền cho đơn bị từ chối; ngoài ra `409 VIETQR_NOT_READY`. Người bán gỡ ngân hàng sau khi khách chọn thì `409 BANK_NOT_CONFIGURED`. Như view đơn, route đọc theo `id` (UUID khó đoán) và không kiểm `X-Client-Id`; nó chỉ lộ tài khoản nhận tiền của quán.

Lượt dùng ưu đãi đếm theo đơn chưa `rejected`/`cancelled`/`failed`, nên đơn bị huỷ hay từ chối trả lại lượt. Huỷ chỉ khi `X-Client-Id` trùng máy đặt (`403 NOT_OWNER`) và đơn còn `sent` (`409 INVALID_TRANSITION`).

## Người bán (cookie `sc_session`)

Cookie HttpOnly, SameSite=Lax, Secure khi `PUBLIC_BASE_URL` là https, hạn 30 ngày, ký HMAC-SHA256 bằng `SESSION_SECRET`.

| Method | Path | Ghi chú |
|--------|------|---------|
| POST | `/api/seller/login` | `{password}`; rate limit 5/phút/IP |
| POST | `/api/seller/logout` | 204, xoá cookie |
| GET | `/api/seller/me` | `{authenticated, expires_at}` |
| GET | `/api/seller/orders?scope=open\|closed&updated_after=<rfc3339>` | `{orders, server_time}`. `open`: sent/accepted/delivering, cũ trước. `closed`: đóng từ đầu ngày. Không có `scope` + `updated_after`: mọi đơn đổi sau mốc, mới nhất trước. Tối đa 300 đơn. Mã hoá URL tham số thời gian (`+07:00`). |
| GET | `/api/seller/orders?from=YYYY-MM-DD&to=YYYY-MM-DD&status=&partner_id=&cursor=` | Tab "Tất cả đơn": `{orders, next_cursor, server_time}`. Đơn đặt (`created_at`) trong `from`–`to` theo `APP_TZ`, tính cả hai đầu, tối đa 366 ngày; mọi trạng thái, mới nhất trước, 100 đơn một trang. `status` (một trạng thái) và `partner_id` không bắt buộc. Trang sau: gửi lại đúng bộ lọc kèm `cursor` = `next_cursor`; trang cuối `next_cursor` là `null`. Không dùng cùng `scope`/`updated_after`. Lỗi `422 VALIDATION` với `details.fields` ở `from`, `to`, `status`, `partner_id`, `cursor` hoặc `scope`. |
| GET | `/api/seller/orders/{id}` | View người bán: view công khai trừ `eta_minutes, notify_zalo, transfer_available` (vẫn có `payment_preference`), thêm `partner_id, qr_token, customer_phone, customer_name, customer_address, commission_rate, commission_amount` (tên và địa chỉ là `null` khi khách bỏ trống) |
| POST | `/api/seller/orders/{id}/transition` | `{to, expected_from, eta_minutes?, reason?}`. `eta_minutes` (1..60) chỉ gửi khi `to=accepted`: số phút hẹn khách, vắng thì lấy cài đặt thời gian pha; gửi ở bước khác → `422` ở `fields.eta_minutes`. `to=paid` không cần gì thêm: server ghi `payment_method` theo lựa chọn của khách (`payment_preference = transfer` → `transfer`, còn lại → `cash`); `payment_method` do client cũ gửi lên được nhận nhưng bỏ qua |
| GET | `/api/seller/orders/{id}/vietqr` | `{payload, amount, purpose, bank_bin, bank_account, bank_account_name}` |
| GET / PUT | `/api/seller/settings` | `{accepting_orders, eta_minutes, bank_bin, bank_account, bank_account_name, updated_at}`. PUT cập nhật từng phần; chuỗi rỗng xoá thông tin ngân hàng. `bank_bin` gồm đúng 6 chữ số; `bank_account` gồm 6 tới 19 chữ cái hoặc chữ số (nhận cả số định danh cửa hàng như `MS00T…`), server bỏ khoảng trắng và lưu chữ hoa; sai thì `422` ở `fields` |
| GET / POST | `/api/seller/products` | `{products:[…]}` theo `sort` rồi tên / tạo (201). Body `{name, kind?, image_url? (chỉ https://), has_sweet, sort, menu_ids?, category_ids?, topping_ids?}`: `kind ∈ {drink, food}`, POST thiếu thì là `drink`; đồ ăn luôn lưu `has_sweet=false`. View `{id, name, kind, image_url, has_sweet, sort, menu_ids, category_ids, topping_ids, variants:[{temperature, volume_ml, price, available, has_ice}]}` (món mới chưa có loại nào, khách chưa thấy). Danh mục lạ → `422` ở `fields.category_ids`, menu lạ ở `fields.menu_ids`, topping lạ hoặc đã lưu trữ ở `fields.topping_ids` "Có topping không tồn tại". `topping_ids` trong view gồm cả topping đang tắt, không gồm topping đã lưu trữ. Món mới không có `menu_ids` thì chưa vào menu nào; bảng giá gửi mọi menu. Form người bán đặt `image_url` bằng URL nhận từ route tải ảnh bên dưới |
| POST | `/api/seller/products/images` | `multipart/form-data`, field `file`: ảnh JPG, PNG hoặc WebP ≤ 5 MB (loại xác định từ nội dung, không theo header) → `201 {url}` với `url = R2_PUBLIC_BASE_URL/R2_FOLDER/<uuid>.<ext>`. Lỗi: `400 UPLOAD_READ`; `413 FILE_TOO_LARGE`; `422 VALIDATION` với `fields.file` khi thiếu file hoặc sai loại; `502 UPLOAD_FAILED` (kể cả R2 không trả lời trong 20 giây); `503 UPLOAD_DISABLED`. Ảnh cũ không bị xoá khi đổi |
| PUT | `/api/seller/products/{id}` | Cùng body với POST, thay phần chung của món (không đụng tới loại). `kind` vắng = giữ nguyên; đổi `kind` khi món còn loại → `422` ở `fields.kind` "Bỏ hết loại trước khi đổi Đồ uống/Đồ ăn". `menu_ids` có thì đặt đúng tập menu chứa món (menu giữ lại giữ giá riêng); bỏ qua thì giữ nguyên. `category_ids` và `topping_ids` cũng vậy (`[]` = bỏ hết) |
| DELETE | `/api/seller/products/{id}` | Xoá món → `204`. Món rời mọi menu (mất giá riêng theo menu), không còn trong `GET /api/seller/products`, số món của menu và danh mục, trang khách; trang menu đang mở nhận `menu.updated`. Dòng `products` được giữ lại với `archived_at` (các loại và danh mục của món còn nguyên), đơn cũ giữ tên và giá đã chép. Sau đó mọi route của món này trả `404 PRODUCT_NOT_FOUND`, đưa món vào menu → `422` ở `fields.items`, khách đặt món → `409 PRODUCT_UNAVAILABLE`. Không có route khôi phục |
| PUT | `/api/seller/products/{id}/variants/{temperature}` | Thêm (`201`) hoặc sửa (`200`) loại `cold`/`hot` (đồ uống) hoặc `none` (đồ ăn); sai loại với `kind` của món → `422` ở `fields.temperature`. Body `{volume_ml, price, has_ice, available?}`: `volume_ml` bắt buộc 1..5000 với đồ uống → `422` ở `fields.volume_ml`; loại `none` bỏ qua `volume_ml` và `has_ice` (lưu `null`/`false`); `price` 0..10.000.000; loại `hot` luôn lưu `has_ice=false`; `available` vắng = giữ nguyên (loại mới đang bán). Trả view món |
| DELETE | `/api/seller/products/{id}/variants/{temperature}` | Bỏ loại, kèm giá riêng của loại đó trong mọi menu; món không còn loại nào thì ẩn với khách. Trả view món |
| PATCH | `/api/seller/products/{id}/variants/{temperature}/availability` | `{available}` → view món. Loại chưa có hoặc `temperature` lạ → `404 VARIANT_NOT_FOUND` |
| GET / POST | `/api/seller/toppings` | `{toppings:[{id, name, price, image_url, active, sort, product_count}]}` theo `sort` rồi tên, không gồm topping đã lưu trữ / tạo (201, đang bật) với body `{name, price, image_url, sort}`. `name` 1..100 ký tự sau khi cắt khoảng trắng → `422` ở `fields.name`; `price` 0..10.000.000 (0đ hợp lệ); `image_url` như của món (chỉ https://, lấy từ route tải ảnh của món); `sort` -10000..10000, số nhỏ hiện trước. `product_count` là số món chưa xoá đang gắn topping. Topping dùng chung: một giá cho mọi món và mọi menu, gắn vào món bằng `topping_ids` của món |
| PUT | `/api/seller/toppings/{id}` | Thay `{name, price, image_url, sort}` → view. Đơn cũ giữ tên và giá đã chép. Không có → `404 TOPPING_NOT_FOUND` |
| PATCH | `/api/seller/toppings/{id}/active` | `{active}` → view. Tắt thì topping mất khỏi mọi món trên trang khách (liên kết với món giữ nguyên), bật lại thì hiện lại |
| DELETE | `/api/seller/toppings/{id}` | Lưu trữ → `204`: gỡ topping khỏi mọi món và ghi `archived_at`; đơn cũ giữ tên và giá đã chép. Sau đó mọi route của topping này trả `404 TOPPING_NOT_FOUND`. Không có route khôi phục. Tạo, sửa, bật/tắt, lưu trữ đều đẩy `menu.updated` tới mọi trang menu đang mở |
| GET / POST | `/api/seller/partners` | `{partners:[…]}` / tạo. Body `{name, commission_rate (0..1, ≤ 4 chữ số thập phân), payout_period: week\|month, open_hours, active?, menu_id, sale_id?, sale_commission_rate?}`; `menu_id` bắt buộc, menu lạ → `422` ở `fields.menu_id`. Đổi menu đẩy `menu.updated` tới trang menu đang mở của quán. View thêm `sale_id, sale_commission_rate, sale_name, sale_active` (null khi quán không có sale) |
| GET / PUT | `/api/seller/partners/{id}` | Không có xoá: ngừng hợp tác thì `active=false`. PUT thay toàn bộ: bỏ `sale_id` là gỡ sale khỏi quán |
| | | **Sale của quán:** `sale_id` và `sale_commission_rate` (0..1, ≤ 4 chữ số thập phân) đi cùng nhau, thiếu một trong hai → `422` ở trường còn thiếu. Gán sale mới (khác sale đang lưu) chỉ được khi sale đang hoạt động và quán đang hợp tác, nếu không → `422` ở `fields.sale_id`; giữ nguyên liên kết cũ với sale đã tắt thì luôn được. Quán đang gán cho sale **đang hoạt động** không chuyển sang `active=false` được → `422` ở `fields.active`; bỏ sale trong cùng lần lưu thì được |
| GET / POST | `/api/seller/sales` | `{sales:[…]}`, sale đang hoạt động trước rồi theo tên / tạo (201). Body `{name, payout_period: week\|month, active?}`; `name` ≤ 100 ký tự sau khi cắt khoảng trắng, không trùng (không phân biệt hoa thường) → `422` ở `fields.name`. View `{id, name, payout_period, active, partners:[{id, name, active, sale_commission_rate}], created_at, updated_at}` với `partners` là các quán đang gán |
| GET / PUT | `/api/seller/sales/{id}` | PUT `{name, payout_period, active?}` (`active` vắng = giữ nguyên). Không có xoá, không có đăng nhập cho sale. Không có → `404 SALE_NOT_FOUND` |
| GET / POST | `/api/seller/menus` | `{menus:[{id, name, item_count, partner_count, created_at, updated_at}]}` theo tên / tạo (201) với body `{name, items:[{product_id, cold_price, hot_price, price}]}`. `name` ≤ 100 ký tự, không trùng (không phân biệt hoa thường); `cold_price`/`hot_price`/`price` là giá riêng của loại `cold`/`hot`/`none` (đồ ăn) trong menu này: null = giá Bảng giá, hoặc 0..10.000.000; món trùng giữ dòng sau. Lỗi `422` ở `fields.name` hoặc `fields.items` |
| GET / PUT / DELETE | `/api/seller/menus/{id}` | Chi tiết `{id, name, items, partners:[{id, name}], created_at, updated_at}`; PUT thay tên và toàn bộ `items`, đẩy `menu.updated` tới các quán dùng menu; DELETE `204`, hoặc `409 MENU_IN_USE` khi còn quán dùng |
| GET / POST | `/api/seller/categories` | `{categories:[{id, name, sort, product_count, created_at, updated_at}]}` theo `sort` rồi tên / tạo (201) với body `{name, sort}`. `name` 1..50 ký tự, không trùng (không phân biệt hoa thường) → `422` ở `fields.name`; `sort` -10000..10000, số nhỏ hiện trước. Danh mục dùng chung cho mọi menu |
| PUT / DELETE | `/api/seller/categories/{id}` | PUT thay `{name, sort}`; DELETE `204`, món vẫn còn và chỉ bỏ khỏi danh mục. Không có → `404 CATEGORY_NOT_FOUND`. Tạo, sửa, xoá đều đẩy `menu.updated` tới mọi trang menu đang mở |
| POST | `/api/seller/menus/{id}/duplicate` | `{name}` → `201` chi tiết bản sao: cùng món và giá riêng, chưa quán nào dùng; một transaction |
| GET | `/api/seller/campaign-kinds` | `{kinds:[{kind, version}]}`: các loại ưu đãi server hỗ trợ (`buy_get`, `item_discount`, `order_discount`, `bundle_price`) |
| GET / POST | `/api/seller/campaigns` | `{campaigns:[…]}` / tạo (201). Body `{name (≤ 80), description (≤ 300), active, kind, config, conditions, limits, starts_at, ends_at, schedule, partner_ids}`: `config` theo loại (xem `apps/api/internal/features/campaigns/promo/kind_*.go`); `conditions` là `[{kind: "min_subtotal", amount} \| {kind: "min_items", count}]`; `limits` là `[{kind: "daily" \| "total", max}]`; `schedule` cùng dạng `open_hours`, rỗng = cả ngày; `partner_ids` ít nhất một quán. Lỗi `422` theo field, lỗi trong `config` ở `fields["config.…"]`. View thêm `id, status ∈ {running, scheduled, off, expired, exhausted}, config_version, usage:{total, today}, created_at, updated_at` |
| GET / PUT / DELETE | `/api/seller/campaigns/{id}` | PUT thay toàn bộ (không đổi được `kind` → `422` ở `fields.kind`); DELETE `204` xoá mềm, đơn cũ giữ tên đã chụp. Không có → `404 CAMPAIGN_NOT_FOUND`. Tạo, sửa, xoá đều đẩy `menu.updated` tới các quán được gán |
| PUT | `/api/seller/campaigns/{id}/active` | `{active}` → view. Bật/tắt nhanh từ danh sách |
| GET / POST | `/api/seller/menu-discounts` | `{menu_discounts:[…]}` theo `starts_at` / tạo (201). Body `{name (1..40 ký tự), percent (1..99), starts_at, ends_at (> starts_at), active, partner_ids (ít nhất một)}`. View `{id, name, percent, starts_at, ends_at, active, status ∈ {running, scheduled, off, expired}, partner_ids, created_at, updated_at}`. Lỗi `422` theo field; quán lạ → `fields.partner_ids`; đợt đang bật trùng giờ với đợt đang bật khác ở cùng quán → `422` ở `fields.partner_ids` "<quán> đã có đợt '<tên>' (<giờ>) trùng thời gian" (chạm mốc không tính trùng) |
| GET / PUT / DELETE | `/api/seller/menu-discounts/{id}` | PUT thay toàn bộ, cùng kiểm như tạo; DELETE `204` xoá mềm, đơn cũ giữ tên và % đã chụp. Không có → `404 MENU_DISCOUNT_NOT_FOUND` |
| PUT | `/api/seller/menu-discounts/{id}/active` | `{active}` → view; bật lại cũng kiểm trùng giờ. Tạo, sửa, xoá, bật/tắt đều đẩy `menu.updated` tới trang menu đang mở của các quán liên quan (cả quán vừa bị bỏ khỏi đợt) |
| GET / POST | `/api/seller/partners/{id}/qrcodes` | `{qrcodes:[…]}` / `{table_label}` → `{token, url, table_label, active, created_at, revoked_at}` |
| POST | `/api/seller/qrcodes/{token}/revoke` | Idempotent |
| GET | `/api/seller/reports/commission?partner_id&period=current\|previous` hoặc `&from&to` | `{rows:[…], total}`; mặc định `period=current`. Mỗi dòng có `from/to` riêng (quán tuần/tháng khác nhau). Dòng và `total` có `menu_discount_total` (tổng phần giảm toàn menu của đơn đã thu tiền trong kỳ) và `menu_discount_count` (số đơn đó có giảm); doanh thu và hoa hồng vẫn tính trên `total` sau giảm |
| GET | `/api/seller/reports/sale-commission?sale_id&period=current\|previous` hoặc `&from&to` | `{rows:[{sale_id, sale_name, payout_period, active, from, to, paid_count, revenue, commission, adjustments_total, adjustments_count, net, partners:[{partner_id, partner_name, current_rate, assigned, paid_count, revenue, commission}]}], total:{paid_count, revenue, commission, adjustments_total, net}}`. `period` tính theo kỳ trả của từng sale. Số tiền cộng từ `orders.sale_commission_amount` đã chốt; `partners` gồm quán có đơn chốt cho sale trong kỳ và quán đang gán (`assigned=false`, `current_rate=null` khi quán đã chuyển sale khác). Không lọc `sale_id` thì ẩn sale đã tắt không có đơn và điều chỉnh |
| GET | `/api/seller/reports/commission/export?partner_id&…` | `text/plain`; bắt buộc `partner_id`; không có SĐT. Kỳ có giảm toàn menu thêm dòng "Giảm giá toàn menu: −X (N đơn)" sau dòng doanh thu |
| GET | `/api/seller/reports/funnel?from&to&partner_id` | `{from, to, rows:[{partner_id, partner_name, day, views, orders, paid}]}`; mặc định 7 ngày |
| GET / POST | `/api/seller/adjustments` | Lọc `partner_id` hoặc `sale_id` (không cả hai), kèm `from, to` hoặc `period` (cần một trong hai id); không lọc gì thì 90 ngày gần nhất. Mỗi dòng có `partner_id, partner_name, sale_id, sale_name` (phía không dùng là null). POST `{partner_id \| sale_id, amount ≠ 0, reason, order_code?}`, đúng một trong hai id, không thì `422` ở `fields.partner_id`. `order_code` của điều chỉnh cho sale phải là đơn đã chốt hoa hồng cho sale đó |
| GET | `/api/seller/notifier/status` | `{healthy, last_seen_at, session_ok, message, failed_last_hour}`; `failed_last_hour` chỉ đếm tin báo **người bán** gửi lỗi. Khi phiên Zalo hết hạn: `session_ok=false` và `message` là câu hoàn chỉnh để hiện nguyên văn trên banner |
| GET | `/api/seller/zalo` | `{configured, linked, status: ""\|linked\|expired, display_name, linked_at}`. Thiếu `ZALO_CREDENTIAL_KEY` → `{configured:false, linked:false, …}` (vẫn 200). Không bao giờ trả credentials |
| DELETE | `/api/seller/zalo` | Ngắt kết nối, xoá hẳn credentials đã mã hoá; `204`, idempotent |
| POST | `/api/seller/zalo/link` | `{consent_version}` (bắt buộc, ≤ 64 ký tự) → `202 {link_id}`. Bắt đầu một lần quét QR; lần mới thay lần cũ đang chạy |
| GET | `/api/seller/zalo/link/{id}` | `{link_id, state, qr_png_base64?, display_name?, failure?}`; `state ∈ {pending, qr_ready, scanned, confirmed, linked, expired, error}`, ba trạng thái cuối là kết thúc. Poll mỗi 1,5 giây. `404 ZALO_LINK_NOT_FOUND` khi id sai hoặc đã dọn |
| DELETE | `/api/seller/zalo/link/{id}` | `204`. Dừng lần quét đang mở (nút "Huỷ"); chỉ trả về khi attempt đã dừng, nên lần quét vừa kịp xong đã được lưu và `GET /api/seller/zalo` đọc sau đó là trạng thái cuối. Idempotent: id cũ/lạ vẫn `204`; id không phải UUID → `404 ZALO_LINK_NOT_FOUND` |

Mọi route của `/api/seller/zalo*` trừ `GET /api/seller/zalo` (trả `configured:false`) trả `503 ZALO_NOT_CONFIGURED` khi API chạy không có `ZALO_CREDENTIAL_KEY`.

`open_hours`: `[{days: [1..7], from: "HH:MM", to: "HH:MM"}]`, 1 = Thứ Hai … 7 = Chủ Nhật. Hai đầu tính theo phút và đều bao gồm. `to < from` là khung qua nửa đêm, thuộc ngày bắt đầu.

Máy trạng thái (`to` hợp lệ theo `expected_from`):

| Từ | Tới | Ai |
|----|-----|----|
| `sent` | `accepted`, `rejected` | người bán |
| `sent` | `cancelled` | khách, hoặc hệ thống sau 5 phút |
| `accepted` | `delivering` | người bán |
| `delivering` | `paid` (`payment_method` suy ra từ `payment_preference`), `failed` | người bán |

`paid` không có chuyển đi nào. Khi `paid`, `commission_rate` được chép từ quán và `commission_amount = ROUND(total × rate)` (`total` đã trừ ưu đãi) được ghi cứng; báo cáo chỉ cộng các cột này. Cùng lúc đó, nếu quán có sale **đang hoạt động**, đơn chép thêm `sale_id`, `sale_commission_rate` (tỷ lệ của sale tại quán) và `sale_commission_amount = ROUND(total × sale_commission_rate)`, cộng thêm chứ không trừ vào hoa hồng quán; sale đã tắt hoặc quán không có sale thì ba cột này null. Đổi sale hay tỷ lệ sau đó không sửa đơn đã thu tiền.

## Ưu đãi

Người bán tạo ưu đãi, gán cho từng quán; khách chọn tối đa một ưu đãi mỗi đơn.

- **Ranh giới gói.** `apps/api/internal/features/campaigns/promo` là logic tính thuần (giỏ vào, phần giảm ra), không đụng DB, HTTP hay gói nào khác của app. `campaigns` lưu ưu đãi, CRUD và đếm lượt, dùng `promo`. `menu` (danh sách ưu đãi trên menu và `menu.updated`) và `orders` (báo giá, đặt đơn) gọi vào `campaigns`; `campaigns` không gọi ngược lại hai gói đó.
- **Chỉ tính trên tiền món.** Engine chỉ thấy giá món (`unit_price × qty`), không thấy topping: phần giảm của một dòng không vượt tiền món của dòng đó, điều kiện `min_subtotal` và giảm % cả đơn cũng chỉ tính trên tiền món. Tiền topping luôn thu đủ và cộng vào `subtotal`/`total` ở ngoài engine.
- **Tối thiểu 10.000đ.** Đơn có ưu đãi phải trả ít nhất 10.000đ tiền món (tiền topping cộng thêm ở ngoài): engine cắt bớt phần giảm (cắt phần giảm cả đơn trước, rồi các dòng từ cuối lên) `orders.Writer` kiểm lại mức này trên tiền món trước khi ghi, và DB chặn thêm bằng CHECK `total ≥ 10.000`. Giảm bị cắt về 0 thì ưu đãi coi như chưa áp được.
- **Tiền sau giảm.** `total` là số khách trả. Doanh thu báo cáo, hoa hồng quán, hoa hồng sale và mã VietQR đều tính trên `total` sau giảm; phần giảm do người bán chịu.
- **Áp thiếu, không áp thừa.** Loại ghép nhiều ô (combo, mua X tặng Y) xếp đơn vị đắt trước vào từng ô. Khi ba ô trở lên cùng nhóm món chồng nhau, engine có thể dựng ít bộ hơn mức tối đa lý thuyết; đó là chủ ý: khách có thể được giảm ít hơn, không bao giờ nhiều hơn quy tắc cho phép.
- **Thêm loại mới chạm ba file:** `promo/kind_<tên>.go` (struct config có `Validate`, `Apply`, và `RegisterRule("<tên>", 1, …)` trong `init`), `promo/kind_<tên>_test.go`, và `apps/web/src/features/admin-campaigns/kinds/<tên>.tsx` (form và tóm tắt cho người bán; registry web tự quét thư mục `kinds/`). Đổi dạng config của loại đã có thì đăng ký version mới, giữ decoder cũ cho ưu đãi đã lưu.

## Giảm giá toàn menu

Người bán tạo đợt giảm % toàn menu (ví dụ "Khai trương −10%") cho một hoặc nhiều quán, trong khoảng `[starts_at, ends_at)`. Khác ưu đãi: khách không phải chọn, giá trên menu đã giảm sẵn và được hiện rõ bằng giá gạch ngang, dòng tên đợt trên giỏ, đơn, thẻ đơn người bán và báo cáo.

- **Giá bán.** `ceil(giá gốc × (100 − percent) / 50.000) × 500`: làm tròn **lên** bội số 500đ và không vượt giá gốc (`menudiscounts.SoldPrice`). Chỉ giảm giá món; topping giữ giá. Mỗi quán chỉ có tối đa một đợt đang bật tại một thời điểm (chặn trùng khi ghi, khoá các dòng `partners` theo thứ tự id).
- **Cộng với ưu đãi.** Đơn vẫn chọn được một ưu đãi; ưu đãi tính trên giá bán sau giảm toàn menu. Mức tối thiểu 10.000đ tiền món chỉ áp khi đơn có ưu đãi, như trước; đơn chỉ có giảm toàn menu thì không có mức tối thiểu ngoài giá bán đã làm tròn.
- **Tiền và báo cáo.** `orders.total` là số khách trả; hoa hồng quán và sale vẫn tính trên `total`. Phần giảm toàn menu ghi ở `orders.menu_discount_total` cùng tên và % chụp lúc đặt, để báo cáo tách riêng.
- **Ranh giới gói.** `menudiscounts` lưu đợt, tính giá bán và tra đợt đang chạy; nó không import `menu` hay `orders`. `menu` (giá trên menu, `menu.updated`) và `orders` (báo giá, đặt đơn) gọi vào `menudiscounts`; việc đẩy `menu.updated` khi đợt đổi đi qua một interface do router nối.

## Nội bộ cho dịch vụ notifier Zalo (`Authorization: Bearer <NOTIFIER_TOKEN>`)

Reverse proxy trả 404 cho `/internal/*`; notifier gọi thẳng `http://api:8080` trong mạng docker.

Tin `customer_status` do worker chạy **trong process API** gửi qua tài khoản Zalo kết nối ở Cài đặt (claim/ack cùng outbox, cùng lease, backoff và hạn 30 phút). Các route dưới đây vẫn giữ cho một notifier ngoài nếu sau này viết để gửi `seller_new_order`; worker trong API cũng ghi heartbeat mỗi 30 giây (`session_ok=false` chỉ khi phiên Zalo hết hạn), nên đừng chạy song song một notifier ngoài cũng gửi heartbeat. SĐT không tìm thấy trên Zalo → tin `failed` ngay, không thử lại; phiên hết hạn → tin nằm lại `pending`, không tốn lượt thử.

| Method | Path | |
|--------|------|-|
| GET | `/internal/notifications/pending?limit=20` | Tối đa 100. Trả `{notifications:[{id, kind, order_id, recipient, payload, attempts, created_at}]}` và khoá mềm 60 giây: không ack thì tin quay lại hàng đợi. Tin `pending` quá 30 phút bị đánh dấu `failed` (`last_error = expired`) thay vì gửi muộn |
| POST | `/internal/notifications/{id}/ack` | `{ok: true}` → `sent`. `{ok: false, error}` → `attempts+1`, thử lại sau 30s·2^(attempts−1); lần thứ 3 lỗi → `failed`. Tin báo người bán `failed` bật cảnh báo đỏ trên màn người bán (P0-5); tin gửi khách `failed` chỉ ghi log (P0-11). Ack tin đã xử lý là no-op |
| POST | `/internal/notifier/heartbeat` | `{session_ok, message?}` mỗi 30 giây. Quá 90 giây không có heartbeat → `healthy=false` |

`kind = seller_new_order` (recipient `seller`, khi tạo đơn) hoặc `customer_status` (recipient = SĐT khách, khi tới `accepted`, `delivering`, `rejected`, `cancelled` do quá hạn; `paid` không gửi). Payload:

```json
{ "order_id": "…", "code": "AB12CD", "partner_name": "Quán test", "table_label": "Bàn 1", "status": "accepted",
  "cancel_reason": "timeout", "total": 58000, "items_summary": "2 Cacao bạc hà (nóng, 360ml, ít ngọt)",
  "item_lines": ["2 Cacao bạc hà (nóng, 360ml, ít ngọt): 58.000đ"],
  "seller_url": "https://<domain>/seller/orders/<id>", "order_url": "https://<domain>/o/<id>" }
```

`items_summary`: mỗi dòng `qty tên (loại món, dung tích, độ ngọt, đá)`, bỏ phần không có hoặc là mặc định (ngọt vừa, đá bình thường). Món lạnh cũng ghi `lạnh`; đơn cũ không chụp loại món thì in như trước. Đồ ăn chỉ ghi `qty tên`. Dòng có topping thêm ngoặc vuông ở cuối, topping nối bằng ` + `, số lượng 1 không ghi: `1 Trà sữa (lạnh, 500ml) [Trân châu đen ×2 + Nha đam]`; dòng từ 2 món ghi `[mỗi món: …]` vì số lượng topping tính cho một món.

`item_lines`: từng dòng như trên kèm thành tiền (`"1 Bánh mì: 30.000đ"`). Tin Zalo gửi khách in các dòng này giữa "Trạng thái" và "Tổng"; tin tạo trước khi có trường này không có nó và in như cũ. Tin `delivering` chỉ in mã đơn, trạng thái và link xem đơn (không dòng món, ưu đãi, tổng).

## WebSocket

Mọi message: `{type, data, server_time}`. Server gửi `{"type":"ping"}` mỗi 30 giây (client coi im lặng quá 65 giây là chết và nối lại). Origin phải trùng host của `PUBLIC_BASE_URL`.

| Endpoint | Xác thực | Message |
|----------|----------|---------|
| `GET /ws/seller` | cookie phiên | `order.created {order}`, `order.updated {order}` (view người bán), `settings.updated {settings}`, `notifier.status {status}` |
| `GET /ws/customer?client_id=&token=&order=` | `token` còn hiệu lực; `order` thuộc `client_id` | `order.updated {order}` (view công khai; phát cả khi đổi trạng thái lẫn khi khách chọn cách trả), `menu.updated {products, categories, toppings, ordering, campaigns, menu_discount, price_changes_at}` hoặc `menu.updated {revoked: true}` |

Sai quyền: server nâng cấp rồi đóng với mã `4403` (client ngừng thử lại, chỉ polling). `/ws/customer` giới hạn 60 lần mở/phút/IP. Client luôn gọi lại REST sau mỗi lần (re)connect; không nối được trong 5 giây hoặc bị đóng thì polling REST 15 giây (30 giây khi tab ẩn). Màn người bán resync bằng `scope=open` (toàn bộ đơn đang mở) rồi hỏi lại từng đơn đang hiện mà không còn mở, nên không phụ thuộc mốc thời gian. Trang menu ngoài giờ bán tự tải lại mỗi phút (server không phát sự kiện theo mốc giờ).

`menu.updated` mang danh sách món đầy đủ (không chỉ `{id, available}` như bản nháp kiến trúc) để trang menu vẽ lại cả món mới thêm mà không phải gọi REST.
