# Review code: loại món (nóng/lạnh), dung tích, danh mục

## Phạm vi
- Thay đổi chưa commit trên `master`: migration 000008, `features/{categories,products,menu,orders}`, router, test integration, web `admin-categories`, `admin-products`, `customer-menu`, `shared/api/orders.ts`, `shared/lib/product-badge.ts`, mocks, e2e, docs.
- Khoảng 960 dòng thêm và 90 dòng xoá trong file đã theo dõi, cộng các file mới.
- Đã chạy: `go vet ./...` (sạch), `go test ./internal/features/...` (pass), `vitest` cho customer-menu, admin-categories và shared/api (8 file, 43 test, pass). Không chạy docker, e2e hay integration (người gọi đã xác nhận các phần này).

## Đánh giá chung
Phần backend đúng và nhất quán:
- Broadcast chạy sau khi commit.
- Validation khớp với CHECK trong DB.
- Có khoá chống xoá danh mục đồng thời.
- Đơn cũ vẫn đọc và tóm tắt như trước.

Không có lỗi Critical hay High. Các lỗi còn lại nằm ở UX khi có hai món cùng tên, đúng trường hợp mà tính năng này tạo ra, và ở ngữ nghĩa PUT.

## Critical
Không có.

## High
Không có.

## Medium

### M1. Giỏ hàng không hiện loại món: hai món cùng tên trông giống hệt nhau
- Vị trí: `apps/web/src/features/customer-menu/components/cart-sheet.tsx:74-79` và `cart.ts:5-12` (`CartLine` không có temperature/volume).
- Tình huống: khách thêm "Cacao bạc hà" nóng 360ml và "Cacao bạc hà" lạnh 500ml, cả hai đều "Ít ngọt", không chọn đá.
  - Giỏ hiện hai dòng đều là "Cacao bạc hà · Ít ngọt".
  - Hai nút tăng giảm cùng nhãn `Số ly Cacao bạc hà`, nên trình đọc màn hình không phân biệt được.
  - Khách không biết bấm "Bỏ" dòng nào. Đơn gửi đi vẫn đúng vì dòng giỏ theo id món, chỉ phần hiển thị bị mơ hồ.
- Plan tự mâu thuẫn:
  - `plan.md:131` ghi "Everything that shows a line (… cart) must show the badge".
  - `phase-03-web.md:115` ghi "The cart is unchanged".
- Cách sửa: trong `CartSheet`, tra món theo `productId` trong `menu.products` (đã có ở page), rồi ghép `badgeText(p.temperature, p.volume_ml)` vào dòng tuỳ chọn và vào `label` của `QtyStepper`. Không cần đổi `CartLine` hay localStorage.

### M2. Màn sửa menu chỉ hiện tên món: không biết đang đặt giá riêng cho món nào
- Vị trí: `apps/web/src/features/admin-menus/pages/detail.tsx:197,241,252`.
- Tình huống: có hai món "Cacao bạc hà" (nóng và lạnh). Màn menu hiện hai dòng cùng tên, với hai ô `Giá menu Cacao bạc hà`. Người bán có thể đặt giá riêng nhầm món.
- Ngoài phạm vi file của plan, nhưng chính tính năng này tạo ra trường hợp trùng tên (`plan.md:131`).
- Cách sửa: hiện thêm `badgeText` dưới tên món và đưa vào aria-label của ô giá. Dữ liệu `products` ở màn này đã có `temperature` và `volume_ml`.

## Low

### L1. PUT món: bỏ trống `temperature`/`volume_ml` thì bị đặt lại, còn bỏ trống `category_ids`/`menu_ids` thì giữ nguyên
- Vị trí: `apps/api/internal/features/products/service.go` (`apply`, khoảng dòng 215-237).
- Tình huống: một client gửi PUT không có hai khoá này, ví dụ một tab người bán mở từ trước khi deploy với bundle cũ, hoặc script gọi API. Món nóng 360ml bị đổi im lặng thành lạnh, không dung tích, không có lỗi trả về.
- `DisallowUnknownFields` không chặn được trường hợp này, vì PUT ở đây thiếu khoá chứ không thừa.
- Docs ("Thay toàn bộ") đúng về hình thức. Tuy vậy `docs/api.md`, dòng PUT `/api/seller/products/{id}`, không nói rõ hai trường này bị đặt lại, trong khi lại nói rõ `category_ids` được giữ.
- Đây là quyết định hợp đồng API, không phải bug chắc chắn. Có hai hướng:
  - Ghi rõ trong docs.
  - Hoặc đổi `Temperature` thành `*string` để vắng nghĩa là giữ khi PUT.

### L2. Validator `max=50` chạy trước khi trim
- Vị trí: `apps/api/internal/features/categories/dto.go:21`.
- Tình huống: tên 48 ký tự kèm khoảng trắng hai đầu bị từ chối, dù tên sau khi trim là hợp lệ. Ở `TestCategoriesCRUD`, `"  Cacao  "` chỉ qua được vì tên ngắn.
- Web luôn trim trước khi gửi, nên chỉ ảnh hưởng client API khác.
- Cách sửa: bỏ `max=50` khỏi tag và để `normalizeName` kiểm.

### L3. Emoji trong mô tả của sheet món không bị ẩn với trình đọc màn hình
- Vị trí: `apps/web/src/features/customer-menu/components/product-sheet.tsx:24-28`.
- Mô tả dialog là chuỗi thô "🔥 Nóng · 360ml · 25.000 ₫ / ly", nên trình đọc màn hình đọc "fire, Nóng…".
- `product-list.tsx` thì đã `aria-hidden` icon, nên hai chỗ không nhất quán.
- Cách sửa: bỏ icon khỏi `description`, hoặc truyền ReactNode có icon `aria-hidden` nếu `BottomSheet` nhận được.

### L4. Chip đang chọn bị kẹt khi danh mục đổi qua WebSocket
- Vị trí: `apps/web/src/features/customer-menu/components/category-bar.tsx:15`.
- Tình huống: người bán xoá đúng danh mục đang được tô. Sau `menu.updated`, `active` vẫn trỏ id cũ nên không chip nào được tô, cho tới khi khách cuộn và IntersectionObserver gọi lại.
- Cách sửa: khi `active` không còn trong `groups` thì về `groups[0].id`.

### L5. Kết quả tìm món không được thông báo cho trình đọc màn hình
- Vị trí: `menu-browser.tsx:54-60`.
- Khi đang gõ, danh sách và các mục đổi mà không có live region. "Không tìm thấy món phù hợp" chỉ là `<p>` thường.
- Cách sửa: thêm `role="status"` cho dòng không có kết quả, hoặc một dòng sr-only "N món".

### L6. Món nóng cũ bị in "(lạnh)" ngay sau khi migrate
- Món cũ tên "Cacao (nóng)" sẽ thành `temperature='cold'`. Tin Zalo và màn người bán in "1 Cacao (nóng) (lạnh)" cho tới khi người bán sửa món.
- Runbook bước 4 có câu SQL để tìm các món này, nhưng chạy sau khi đã deploy.
- Đề xuất: chạy câu SQL trước khi deploy, và sửa món ngay sau deploy, trước giờ cao điểm.

### L7. Không có ràng buộc DB cho "món nóng thì has_ice = false"
- Chỉ `apply()` ép điều này. Plan đã chọn như vậy, và hiện không có đường ghi nào khác ngoài API.
- Nếu dữ liệu được sửa tay bằng SQL thành `hot` với `has_ice=true`, `MergeLines` sẽ nhận tuỳ chọn đá cho món nóng.
- Có thể thêm `CHECK (temperature = 'cold' OR NOT has_ice)` nếu muốn chặn chắc chắn. Chưa đối chiếu với dữ liệu thật.

### L8. Mock lệch nhẹ với API
- Vị trí: `apps/web/src/mocks/customer-handlers.ts:54-56`.
- Mock luôn ghi `volume_ml: null`, còn API bỏ hẳn khoá này (`omitempty`). Kiểu TS đã chấp nhận cả hai, nên chỉ là độ trung thực của mock.

## Đã kiểm và không phải lỗi
- **Broadcast sau commit.** `categories/service.go` (Create, Update, Delete) và `products/service.go` (Create, Update, SetAvailability) đều gọi `BroadcastAll` ngoài `WithTx` và chỉ khi không lỗi. Broadcaster chạy nền, dùng `WithoutCancel`, xếp hàng bằng mutex.
- **Thay tập danh mục khi hai PUT song song trên cùng món.** `UPDATE products` khoá dòng món trước `syncLinks`, nên PUT thứ hai phải chờ. Ở READ COMMITTED, câu `DELETE … NOT IN` của nó lấy snapshot mới, nên kết quả là đúng tập của PUT sau, không phải hợp của hai PUT.
- **Xoá danh mục song song với lưu món.** `lockCategories` dùng `FOR KEY SHARE`. Nếu xoá chạy trước, món nhận 422 `fields.category_ids` thay vì lỗi khoá ngoại 500. Nếu lưu món chạy trước, lệnh xoá chờ rồi cascade liên kết.
- **Validation so với CHECK trong DB.**
  - `temperature`: Go kiểm `hot`/`cold`, khớp CHECK.
  - `volume_ml`: Go kiểm 1..5000, khớp CHECK; số thực hay chuỗi trả 422 qua `UnmarshalTypeError`.
  - Tên danh mục: Go dùng `TrimSpace` và đếm rune ≤ 50, chặt hơn hoặc bằng `btrim`/`length`.
  - `sort` danh mục: ±10000, khớp CHECK.
  - Tên trùng do race: lỗi 23505 trên `categories_name_lower_key` được đổi thành 422 `fields.name`.
- **Payload menu.** `categories` luôn là mảng `[]` (không null) và chỉ gồm danh mục có món trong menu của quán, sắp theo `sort`, `lower(name)` rồi `id`. `category_ids` luôn là mảng. GET menu và `menu.updated` dùng chung `catalogViews`.
- **Đơn cũ.** `omitempty` và `Summary()` giữ nguyên chữ cũ, có test `TestOldOrderItemsKeepSummaryAndShape` và test migration. `assert.NotContains` trên `driver.Value` (là string) kiểm thật, không pass rỗng.
- **Thứ tự deploy.** `web` `depends_on: api: service_healthy` (`infra/docker-compose.prod.yml`), nên không có khoảng bundle mới gọi API cũ (thiếu `category_ids` làm crash `groupByCategory`).
- **Cô lập e2e.** Mỗi spec tạo món, menu, quán riêng; `workers: 1`; danh mục tạo bằng `uniq()` và được xoá trong `finally`.
- **Đối chiếu docs.**
  - Mọi tên test trong `docs/acceptance-p0.md` đều tồn tại.
  - Các phần trong `docs/api.md` khớp code: categories CRUD, 404 `CATEGORY_NOT_FOUND`, broadcast cho cả tạo/sửa/xoá, hot ép `has_ice=false`, 422 `category_ids`, `items_summary` có "lạnh".
  - Runbook: tên image `sidecup-<khách>-api` khớp với `name: sidecup-${CUSTOMER}` của compose và tên service.

## Edge case tìm được khi scout
- Món thuộc nhiều danh mục được render ở nhiều mục. Dùng `key` theo id trong từng `<ul>` nên không trùng DOM id.
- Có đúng một danh mục và không có món "Khác": chỉ một mục có tiêu đề, không có thanh chip. Đúng tiêu chí của plan.
- Form món lưu khi danh sách danh mục chưa tải xong hoặc tải lỗi: bỏ `category_ids` để API giữ nguyên tập cũ. Đúng.
- Một id danh mục vừa bị xoá ở máy khác: bị lọc trước khi gửi. Đúng.

## Việc nên làm (theo thứ tự ưu tiên)
1. M1: hiện loại món và dung tích trong giỏ, và đưa vào nhãn của nút tăng giảm.
2. M2: hiện loại món và dung tích ở màn sửa menu.
3. L1: quyết định ngữ nghĩa PUT cho `temperature`/`volume_ml`, rồi ghi rõ trong `docs/api.md`.
4. L3, L4, L5: các sửa a11y nhỏ ở customer menu.
5. L6: đưa câu SQL kiểm món cũ lên trước bước deploy trong runbook.

## Theo dõi plan
- Tiêu chí 1–9 có code và test tương ứng. Tiêu chí 10 (e2e) chưa chạy trong review này.
- Bảng phase trong `plan.md` vẫn ghi `pending` cho cả 4 phase. Người điều phối nên cập nhật; review không sửa plan.

## Câu hỏi còn mở
- `lower(name)` trong unique index có hạ được chữ tiếng Việt có dấu ("CÀ PHÊ" so với "cà phê") hay không phụ thuộc `lc_ctype` của DB production. Chưa kiểm vì không truy cập DB đang chạy. Đây là mẫu đã có sẵn từ `menus`.
- M1: giỏ "unchanged" là quyết định có chủ ý, hay là sót so với `plan.md:131`?

Status: DONE_WITH_CONCERNS
Summary: Backend đúng: broadcast sau commit, thay tập danh mục được khoá dòng món tuần tự hoá, validation khớp CHECK, đơn cũ tương thích. Không có lỗi Critical hay High; còn hai lỗi Medium về món trùng tên (giỏ hàng và màn sửa menu không hiện loại món) và vài điểm Low về ngữ nghĩa PUT và a11y.
