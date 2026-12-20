# Review tính năng "Giảm giá toàn menu" (nhánh feat/menu-discount)

## Kết luận

Phần tiền của tính năng đúng: giá bán, topping, cộng dồn với ưu đãi, mức tối thiểu 10k, ranh giới [starts,ends), đơn cũ và tổng giỏ phía client đều khớp với server. Tôi tìm thấy một lỗi mức important: tin Zalo gửi khách in dòng giảm toàn menu như một khoản trừ thêm, trong khi các dòng món phía trên đã tính theo giá bán. Vì vậy các con số trong tin không cộng ra được dòng "Tổng". Ngoài ra còn một lỗi race khi hai thao tác quản trị chạy cùng lúc trên một đợt, ở mức nit (thành important nếu có nhiều người quản trị đồng thời), và vài nit nhỏ. Tôi chưa chạy được các test tích hợp và e2e vì không có TEST_DATABASE_URL.

## Phạm vi và các bước kiểm

- Đã đọc toàn bộ diff và các file chưa track. Phía API gồm menudiscounts/**, migration 000018, orders/{pricing,service,writer,campaign,model,dto,menu_discount}.go, menu/{service,broadcaster}.go, notifications/{message,enqueuer}.go, reports/** và app/router.go. Phía web gồm customer-menu/**, admin-menu-discounts/**, order-items.tsx của customer-order, order-card.tsx của seller-orders, admin-reports/commission-table.tsx, shared/api/orders.ts và mocks/**. Tôi cũng đối chiếu với docs/api.md và plan plans/261220-1523-menu-discount/.
- `go build ./...` và `go vet ./internal/...` đều qua.
- `go test` cho các gói menudiscounts, orders, reports, menu và notifications đều qua. Đây chỉ là unit test, vì test tích hợp tự bỏ qua khi không có DB.
- `golangci-lint run` trên menudiscounts và orders báo 0 issues. Eslint trên các thư mục web đã đổi không báo lỗi.
- `pnpm typecheck` (tsc -b) qua.
- `vitest run` trên customer-menu, admin-menu-discounts, customer-order, seller-orders, admin-reports và shared/api: 28 file, 343 test, tất cả qua.
- Chưa chạy: app/menu_discounts_integration_test.go, app/menu_discount_pricing_integration_test.go, menudiscounts/service_integration_test.go, platform/db/db_integration_test.go (TestMenuDiscountConstraints và vòng migration lên bản 18), app/campaigns_integration_test.go (đã sửa để kỳ vọng 409 total_changed) và e2e/menu-discount.spec.ts. Lý do: TEST_DATABASE_URL chưa được đặt, file .env bị hook bảo mật chặn đọc, và brief cấm chạy docker hay dev server.

## Phát hiện

### 1. [important] Tin Zalo gửi khách trừ giảm toàn menu hai lần trên giấy

- Vị trí: apps/api/internal/features/notifications/message.go:45-50, cùng với apps/api/internal/features/orders/pricing.go:346-352 (`OrderItems.Lines`) và apps/api/internal/features/orders/service.go:564.
- `Lines()` in mỗi dòng món bằng `item.LineTotal`, tức là thành tiền theo giá bán (đã giảm). Ngay sau đó message.go:48-49 in thêm dòng "{tên} −p%: −{số tiền}", rồi dòng "Ưu đãi …: −X", rồi "Tổng". Với dòng ưu đãi thì cách in này đúng, vì tổng các dòng món trừ ưu đãi bằng Tổng. Dòng giảm toàn menu thì đã nằm sẵn trong các dòng món, nên trừ thêm lần nữa là sai về số học.
- Kịch bản: test mới TestRenderShowsMenuDiscountBeforeCampaign (message_test.go:59-64) dựng đúng trường hợp này. Dữ liệu là Total 33.000đ, ưu đãi 15.000đ, giảm toàn menu 2.000đ, nên các dòng món theo giá bán cộng lại 48.000đ. Khách đọc tin sẽ thấy 48.000 − 2.000 − 15.000 = 31.000đ nhưng dòng "Tổng" lại ghi 33.000đ. Khách dễ nghĩ quán tính thiếu một khoản giảm 2.000đ, rồi khiếu nại hoặc mất lòng tin. Tiền thu thực tế vẫn đúng; chỉ phần hiển thị sai. Test hiện tại chỉ kiểm chuỗi con nên không bắt được lỗi này.
- Cách sửa, chọn một trong ba:
  - In dòng món theo giá gốc: `LineTotal + (ListPrice − UnitPrice) × Qty` khi `ListPrice > 0`. Khi đó dòng "−p%" là khoản trừ thật và phép tính cộng ra đúng Tổng. Cách này khớp với "Giá gốc" ở cart-sheet và order-items trên web.
  - Giữ dòng món theo giá bán và đổi dòng giảm thành dạng ghi chú, ví dụ "Đã giảm {tên} −p%: {số tiền} (đã tính vào giá món)", không dùng dấu trừ như một khoản trừ.
  - Thêm một dòng "Giá gốc" trước dòng giảm.
- Nên thêm một test khẳng định tổng các dòng món trừ các dòng giảm bằng Tổng. Plan phase-02 quy định dòng này nhưng không nói đến việc dòng món đang ở giá bán, nên đây là lỗ hổng của plan chứ không phải một quyết định đã chốt.

### 2. [nit; important nếu có nhiều người quản trị thao tác cùng lúc] Update và change đọc dòng đợt giảm mà không khoá

- Vị trí: apps/api/internal/features/menudiscounts/service.go:95-101 (Update), 147-153 (change, dùng cho SetActive và Delete) và 122-131 (SetActive). Repository.Get ở repository.go:21-23 là một SELECT thường.
- Dòng menu_discounts được đọc bằng `s.get` không có `FOR UPDATE`. Hàng duy nhất bị khoá là hàng partners trong `checkPartners`, và đó là khoá của tập quán **mới**. Khoá đó không bảo vệ trạng thái của chính đợt giảm.
- Kịch bản A, hai đợt chạy cùng lúc cho một quán. Đợt D đang tắt, khung giờ W1, gán quán P. Người quản trị 1 gửi PUT đổi D sang khung W2, giữ active=false. Người quản trị 2 bấm bật D. SetActive đọc `m` lúc còn là W1, chờ khoá P cho đến khi PUT commit, rồi chạy FindOverlap với `m.StartsAt`/`m.EndsAt` cũ (W1) và bật D. Kết quả: D chạy ở khung W2, khung chưa từng được kiểm trùng. Nếu một đợt E đang chạy ở P trong W2 thì quán có hai đợt bật trùng giờ. Về tiền, ActiveForPartner chọn `starts_at DESC LIMIT 1` nên không bị giảm hai lần, nhưng bất biến "không trùng đợt" mà khoá partners nhằm bảo vệ đã bị phá, và đợt áp dụng không phải đợt người quản trị kỳ vọng.
- Kịch bản B, broadcast thiếu quán. Hai PUT cùng lúc trên D: PUT 1 đổi quán sang {P1}, PUT 2 đổi sang {P2}, tập cũ là {P0}. Ở READ COMMITTED, câu UPDATE của PUT 2 chờ khoá dòng của PUT 1, sau đó ReplacePartners của PUT 2 xoá luôn P1. Kết quả cuối là {P2}, nên dữ liệu không bị gộp. Tuy vậy, `old` của PUT 2 được đọc trước khi PUT 1 commit, nên chỉ chứa {P0}, và PUT 2 broadcast {P0, P2}. Quán P1 vừa nhận menu.updated có giá giảm từ PUT 1 nhưng không nhận bản tin gỡ giảm, nên khách đang mở menu ở P1 vẫn thấy giá gạch. Tiền vẫn an toàn vì khi đặt đơn server sẽ trả 409 total_changed, nhưng khách gặp một lần từ chối không cần thiết.
- Kịch bản phụ: repository.Update (repository.go:37-41) không lọc `deleted_at IS NULL`. Nếu Delete commit giữa lúc `s.get` và lúc ghi của một PUT, PUT vẫn ghi đè và thay partners trên dòng đã xoá mềm, rồi `s.Get` ở service.go:118 trả 404 dù transaction đã commit. Không hỏng dữ liệu vì đợt vẫn ở trạng thái đã xoá.
- Cách sửa: trong Update và change, đọc dòng bằng `SELECT … FROM menu_discounts WHERE id = ? AND deleted_at IS NULL FOR UPDATE` (với GORM là `Clauses(clause.Locking{Strength: "UPDATE"})`) trước khi đọc PartnerIDs và trước khi khoá partners. Khi đó mọi thao tác trên cùng một đợt chạy lần lượt và `old` luôn mới nhất. Thứ tự khoá đợt rồi mới tới quán phải được giữ nhất quán để tránh deadlock; Create không khoá dòng đợt nên không xung đột.

### 3. [nit] `active` trong body tạo và sửa không bắt buộc

- Vị trí: apps/api/internal/features/menudiscounts/dto.go:14 (`Active bool` không có `validate:"required"`). Trong khi đó ActiveReq ở dòng 19 lại dùng `*bool` bắt buộc.
- Kịch bản: một client API, script hoặc bản web cũ gửi POST hay PUT thiếu `active` sẽ tạo hoặc chuyển đợt sang tắt mà không báo lỗi. Với PUT, việc này lặng lẽ tắt một đợt đang chạy. Form web hiện luôn gửi `active`, nên lỗi không xảy ra qua UI.
- Cách sửa: đổi sang `*bool` với `validate:"required"`, giống ActiveReq, hoặc ghi rõ giá trị mặc định false trong docs/api.md.

### 4. [nit] Mỗi quán một goroutine broadcast

- Vị trí: apps/api/internal/features/menudiscounts/service.go:186-193 gọi `BroadcastPartner` cho từng quán. apps/api/internal/features/menu/broadcaster.go:44-52 chạy `go b.run(...)` cho mỗi lần gọi, và `run` tuần tự hoá bằng mutex.
- Kịch bản: một đợt gán cho tất cả N quán sinh ra N goroutine. Mỗi goroutine đọc topic hub và truy vấn pricing riêng, xếp hàng chờ mutex. Với số quán hiện tại thì không thành vấn đề. Nếu số quán lớn, đây là mẫu N truy vấn sau mỗi lần lưu.
- Cách sửa, khi cần: thêm `BroadcastPartners(ctx, ids)` chạy một goroutine duyệt danh sách.

### 5. [nit] Dòng xuất báo cáo dễ bị đọc là trừ thêm

- Vị trí: apps/api/internal/features/reports/export.go:49 in "Giảm giá toàn menu: −X (N đơn)" ngay sau dòng doanh thu.
- Kịch bản: doanh thu ở đây đã là `orders.total`, tức đã trừ giảm toàn menu. Người đọc bản xuất có thể hiểu dấu "−" là phải trừ tiếp khỏi doanh thu. Plan quy định dòng này, nên tôi chỉ ghi nhận; có thể thêm chữ "(đã trừ trong doanh thu)".

### 6. [nit] Migration thêm CHECK trên bảng orders khoá cả bảng

- Vị trí: apps/api/migrations/000018_menu_discounts.up.sql:31.
- `ADD CONSTRAINT … CHECK` quét toàn bảng orders trong khi giữ khoá ACCESS EXCLUSIVE. Với kích thước hiện tại thì chấp nhận được. Nếu bảng lớn, có thể dùng `NOT VALID` rồi `VALIDATE CONSTRAINT` ở bước sau.

### 7. [nit] Bảng hoa hồng hiện NaN khi API và web lệch phiên bản

- Vị trí: apps/web/src/features/admin-reports/components/commission-table.tsx:67 và 104.
- Kịch bản: web mới gọi một API cũ chưa trả `menu_discount_total` sẽ khiến ô tổng cộng cộng `undefined` và hiện NaN. Lỗi chỉ xảy ra trong khoảng triển khai lệch phiên bản. Có thể dùng `?? 0`.

## Các điểm đã kiểm và thấy đúng

- Làm tròn: `SoldPrice` ở menudiscounts/model.go, `soldPrice` ở admin-menu-discounts/sold-price.ts và bản trong mocks/customer-handlers.ts dùng cùng công thức đã chốt và cùng chặn trên bằng giá gốc.
- Topping: `catalogOf` ở orders/service.go chỉ áp giá giảm cho variant, giá topping giữ nguyên. Client cũng làm như vậy trong cart.ts và variant-row.tsx.
- Cộng dồn với ưu đãi: engine ưu đãi nhận `UnitPrice` theo giá bán (cartFrom trong orders/campaign.go). MinPayable 10k tính trên subtotal theo giá bán, và ràng buộc DB `orders_min_payable_check` chỉ áp dụng khi có ưu đãi. Tất cả khớp với docs/api.md.
- Bất biến tiền: `checkMoney` ở orders/writer.go:150-152 kiểm `ListPrice > UnitPrice`, `MenuDiscountTotal == MenuDiscountOf(items)` và tính nhất quán giữa snapshot và tổng. Ràng buộc `orders_menu_discount_check` trong DB lặp lại bất biến cuối.
- Thời gian: ActiveForPartner, NextChange, `status()` và FindOverlap đều dùng [starts, ends). Hai đợt chỉ chạm mốc không bị tính là trùng. draft.ts đọc giờ theo +07:00 và kiểm lịch thật, còn format-ends.ts định dạng theo Asia/Ho_Chi_Minh.
- Hẹn giờ tải lại menu: use-menu.ts lấy `price_changes_at` cộng 1 giây, hiệu chỉnh theo độ lệch đồng hồ đo từ `server_time`, và giới hạn trong khoảng 1 giây đến 24 giờ. Khi đợt tự bắt đầu hoặc kết thúc mà không có broadcast, client vẫn tải lại đúng lúc. Server vẫn là nơi quyết định giá nhờ so `expected_total`.
- Tổng giỏ và server: khi không có ưu đãi, client gửi `expected_total` bằng tổng giỏ theo giá bán đã đồng bộ, khớp với `total` của server. Khi gặp 409 total_changed, page.tsx gọi reload và quote.refresh và giữ nguyên idempotency key. Khi `menu_discount` thay đổi, quote được làm mới.
- Đơn cũ: `list_price` có omitempty, `menu_discount_snapshot` cho phép NULL theo cùng mẫu với CampaignSnapshot, `menuDiscountView` trả nil, và các trường TS tương ứng đều optional. order-items.tsx và order-card.tsx hiển thị bình thường khi thiếu các trường này.
- Broadcast: Create, Update (cả quán cũ lẫn quán mới), SetActive và Delete đều báo menu.updated, ngoại trừ trường hợp race ở phát hiện 2. Hàm `loadPricing` dùng chung cho GET menu và broadcaster nên hai đường trả cùng dữ liệu.
- JSON: `menu.VariantView` nhúng `products.VariantView`, và kiểu này không có MarshalJSON, nên các trường được đưa lên đúng mức.
- Quyền: các route /api/seller/menu-discounts đăng ký qua `RegisterSeller` trên nhóm `seller := api.Group("/seller", sellerAuth)` ở router.go:137. Mô hình hiện tại là một người bán vận hành mọi quán, không phân quyền theo từng quán, nên không thiếu kiểm tra quyền.
- Khoá: `LockPartners` dùng `FOR NO KEY UPDATE` theo thứ tự id, nên không chặn INSERT đơn hàng qua khoá ngoại và không gây deadlock giữa các lần ghi cho cùng tập quán.
- Mock MSW (customer-handlers.ts, admin-handlers.ts và db.ts) mô phỏng đúng thứ tự kiểm tra, thông báo lỗi trùng đợt, thứ tự trạng thái và lỗi 409 như API.
- Các test web mới (menu-discount.test.tsx, menu-discount-form.test.tsx, draft.test.ts, offers.test.ts) và e2e/menu-discount.spec.ts kiểm hành vi thật, không phải test chạy cho có.

## Ghi chú thông tin, không phải lỗi

Nhãn "−p%" có thể cao hơn mức giảm thực tế vì giá được làm tròn lên. Ví dụ giảm 5% món 25.000đ cho ra 24.000đ, tức khoảng 4%. Đây là hệ quả của quyết định làm tròn đã chốt, nên tôi chỉ nêu để biết.

## Việc nên làm, theo thứ tự

1. Sửa tin Zalo (phát hiện 1) và thêm test kiểm phép cộng của tin.
2. Khoá dòng đợt giảm trong Update và change (phát hiện 2).
3. Chạy các test tích hợp và e2e đã liệt kê ở trên với một DB test trước khi merge, đặc biệt TestMenuDiscountConstraints, vòng migration lên bản 18 và campaigns_integration_test.go vì hợp đồng expected_total đã đổi.
4. Xử lý các nit 3 và 7 nếu tiện; các nit còn lại có thể để sau.

## Câu hỏi còn mở

- Có khả năng nhiều người quản trị thao tác cùng lúc trên một đợt không? Câu trả lời quyết định mức độ của phát hiện 2.
- Tin Zalo nên theo cách nào: in giá gốc ở dòng món, hay giữ giá bán và đổi dòng giảm thành ghi chú?

Status: DONE_WITH_CONCERNS
Summary: Phần tính tiền, thời gian, đơn cũ và hiển thị trên web của tính năng giảm giá toàn menu đều đúng; có một lỗi important là tin Zalo gửi khách in dòng giảm toàn menu như khoản trừ thêm nên các con số không cộng ra Tổng. Ngoài ra có một race khi sửa đợt đồng thời và vài nit nhỏ.
Concerns/Blockers: Chưa chạy được các test tích hợp và e2e vì thiếu TEST_DATABASE_URL (file .env bị chặn đọc và brief không cho chạy docker), nên các test ràng buộc DB, migration 18 và luồng e2e cần được chạy trước khi merge.
