# Nghiệm thu P0

Đối chiếu từng tiêu chí P0 trong [`prd.md`](../prd.md) với bằng chứng. Cập nhật lần cuối: 01/10/2026.

- **Tự động**: tên test; chạy bằng `make test` (Go unit + integration, vitest) hoặc `make e2e` (Playwright, Chromium + WebKit).
- **Tay**: bước kiểm trên thiết bị thật; ghi kết quả và ngày khi làm. "CHƯA KIỂM" nghĩa là cần thiết bị, tài khoản ngân hàng hoặc mạng thật mà môi trường phát triển chưa có.
- Viết tắt: `app/` = `apps/api/internal/app/*_integration_test.go`; `e2e/` = `apps/web/e2e/*.spec.ts`; `web/` = `apps/web/src/**/*.test.ts(x)`.

Kết quả ngày 01/10/2026: Go 15 package xanh (`-race -tags integration`, Postgres 14 cục bộ); vitest 92/92; `make e2e` (Postgres 16 + api + web/nginx trong container) 20/20 (10 spec × Chromium, WebKit); golangci-lint, eslint, tsc sạch; gitleaks không còn phát hiện trong `apps/` và `infra/`.

Topping (16/12/2026): test Go không cần DB và vitest đã chạy xanh; các test `app/`, `db/` và `e2e/toppings.spec.ts` của topping đã viết nhưng CHƯA CHẠY, vì máy phát triển không khởi động được Postgres trong container mới. Chạy `make test` (có `TEST_DATABASE_URL`) và `make e2e` trước khi coi các dòng topping bên dưới là đã có bằng chứng.

## P0-1. Mã QR theo bàn

| Tiêu chí | Bằng chứng |
|----------|-----------|
| Link `https://<tên miền>/t/<mã>`, mã ≥ 8 ký tự ngẫu nhiên, không chứa quán/bàn | Tự động: `app/TestQRCodesCreateAndRevoke` (URL khớp `/t/[A-HJ-NP-Z2-9]{12}`), `platform/ids/TestTokensUseAlphabetAndLength`; schema `CHECK (length(token) >= 8)` |
| Tạo mã cho bàn mới, tải ảnh kèm tên quán và số bàn | Tự động: `web/admin-partners` (`QrPrintCard` render đúng URL/nhãn). Tay: tải PNG trên Chrome và Safari iOS, in A6 — CHƯA KIỂM |
| Thu hồi mã; quét mã thu hồi hiện "Mã này không còn dùng", không cho đặt | Tự động: `e2e/revoked-qr.spec.ts`, `app/TestQRCodesCreateAndRevoke` (410), `app/TestCreateOrderRejections` (409 `QR_REVOKED`) |
| Đổi giao diện/hạ tầng không làm đổi link đã in | Thiết kế: link chỉ gồm `PUBLIC_BASE_URL` + token lưu DB; token không bao giờ bị xoá (chỉ `active=false`) |

## P0-2. Trang menu theo quán

| Tiêu chí | Bằng chứng |
|----------|-----------|
| Tên bàn, tên quán, dòng "Chế biến khi bạn gọi - Phục vụ ngay khi món vừa xong" (thay cho thời gian giao dự kiến) | Tự động: `web/customer-menu/page.test.tsx`, `e2e/happy-path.spec.ts` |
| Chỉ món trong menu của quán (và có ít nhất một loại) xuất hiện, mỗi loại với giá riêng của menu đó nếu có | Tự động: `app/TestMenuShowsOnlyPartnerMenuAndRecordsPageViews`, `app/TestCustomerPaysMenuPrice`, `app/TestPartnerMenuSwitchAndMenuSavePushToCustomer`, `e2e/menus.spec.ts`, `e2e/variants.spec.ts`, `app/TestSettingsUpdatePublishesToSellerAndMenu` |
| Loại hết vẫn hiện trên thẻ món: gạch chữ, ghi "Hết", không có nút thêm; loại còn lại của món vẫn chọn được | Tự động: `web/customer-menu/page.test.tsx`, `app/TestMenuShowsOnlyPartnerMenuAndRecordsPageViews` |
| Ngoài giờ bán / tạm ngưng: xem được menu, nút đặt khoá kèm lý do | Tự động: `e2e/paused.spec.ts`, `web/ordering-banner.test.tsx`, `menu/TestOrderingGate` (nhiều khung, qua nửa đêm, APP_TZ), `app/TestCreateOrderRejections` |
| Mỗi món một thẻ, mỗi loại (tối đa Lạnh và Nóng) một dòng ghi loại, dung tích và giá, ví dụ "🔥 Nóng · 360ml", tô màu theo loại | Tự động: `app/TestCustomerMenuCategoriesAndBadge`, `app/TestProductVariantsCRUD`, `web/customer-menu/page.test.tsx`, `e2e/variants.spec.ts` |
| Menu có từ hai nhóm là một trang cuộn chia mục theo danh mục (thứ tự người bán đặt, "Khác" cuối); cột danh mục dọc bên trái dính dưới ô tìm, đánh dấu mục đang xem, chạm mục thì cuộn tới và focus tiêu đề mục; món nhiều danh mục có ở mỗi mục; tìm trên mọi món và ẩn các mục và cột danh mục khi đang tìm; chỉ một nhóm thì hiện danh sách phẳng | Tự động: `web/customer-menu/search.test.ts`, `web/customer-menu/page.test.tsx`, `app/TestCustomerMenuCategoriesAndBadge`, `e2e/categories.spec.ts` |
| Tìm món không dấu, không phân biệt khoảng trắng, theo tên, loại và dung tích; tìm trong danh mục không ra thì gợi ý số món ở danh mục khác và "Tìm trong tất cả" | Tự động: `web/customer-menu/search.test.ts`, `web/customer-menu/page.test.tsx`, `e2e/categories.spec.ts` |
| Loại mới thêm, đổi giá hay hết đến trang khách đang mở qua `menu.updated` | Tự động: `app/TestVariantWritesBroadcastMenuUpdate`, `web/customer-menu/page.test.tsx`, `e2e/unavailable-product.spec.ts` |
| Ghi nhận mỗi lần mở theo bàn, theo ngày, không lưu thông tin cá nhân | Tự động: `app/TestMenuShowsOnlyPartnerMenuAndRecordsPageViews` (dedupe theo ngày + `client_id` UUID), `app/TestFunnelCountsDistinctDevices` |

## P0-3. Chọn món và giỏ

| Tiêu chí | Bằng chứng |
|----------|-----------|
| Độ ngọt/đá theo món, mặc định Vừa / Bình thường | Tự động: `orders/TestMergeLinesMergesSameOptionsAndDefaults`, `TestMergeLinesRejectsOptionsOnUnsupportedProduct` |
| Nút + trên dòng loại: món có độ ngọt, đá hoặc topping thì mở bảng chọn (độ ngọt và đá là ô tích, mỗi nhóm một ô, tích sẵn Vừa / Đá bình thường; loại nóng không có nhóm Đá), bấm "Thêm vào giỏ" mới thêm một món, đóng bảng thì không thêm; món không có gì để chọn vào giỏ ngay. Nút − bớt một món. Tối đa 50 món mỗi đơn (đủ 50 thì nút + khoá, giỏ báo "Tối đa 50 món mỗi đơn"), gộp dòng cùng món + loại + tuỳ chọn + bộ topping kèm số lượng | Tự động: `web/customer-menu/cart.test.ts`, `web/customer-menu/components/options-sheet.test.tsx`, `web/customer-menu/page.test.tsx`, `e2e/toppings.spec.ts`, `orders/TestMergeLinesLimitsItemsPerOrder`, `orders/TestMergeLinesToppingMergeKey`, `app/TestCreateOrderPricesMergesAndIsIdempotent`, `app/TestOrderTwoTypeProduct`, `e2e/food.spec.ts` |
| Đồ ăn: món kiểu Đồ ăn có một giá (không dung tích, đá, độ ngọt); khách đặt cùng nước, nút ghi "Đặt món"; dòng đơn không ghi loại; giá riêng theo menu; tin Zalo và thẻ đơn ghi giá từng dòng | Tự động: `app/TestFoodProductVariants`, `app/TestFoodOnCustomerMenuAndOrders`, `orders/TestMergeLinesFoodHasNoTemperature`, `db/TestFoodProductsMigration`, `web/customer-menu/page.test.tsx`, `e2e/food.spec.ts` |
| Topping: bấm + ở món có topping đang bật thì bảng chọn có thêm phần "Topping" dưới độ ngọt và đá (ảnh hoặc chữ cái đầu, tên, giá, +/− từng topping, tối đa 10 phần cho một món), "Thêm vào giỏ" ghi tổng tiền; món không có topping thì bảng chọn không có phần này. Dòng giỏ, trang đơn, thẻ đơn người bán và tin Zalo ghi topping ("mỗi món:" khi dòng từ 2 món); thành tiền dòng = (giá món + tiền topping) × số lượng; khác topping hoặc số lượng topping thì tách dòng | Tự động: `orders/TestMergeLinesToppingsAcceptanceExample`, `orders/TestMergeLinesToppingsFreeAndMaxQty`, `orders/TestMergeLinesToppingsDoNotCountAsItems`, `orders/TestOrderItemLabelWithToppings`, `orders/TestOrderItemsSummaryAndLinesWithToppings`, `orders/TestToViewCarriesToppings`, `orders/TestToViewOldOrderWithoutToppings`, `app/TestCustomerMenuToppings`, `app/TestOrderWithToppings`, `web/customer-menu/components/options-sheet.test.tsx`, `web/customer-menu/cart.test.ts`, `web/customer-menu/page.test.tsx`, `web/customer-order/page.test.tsx`, `web/shared/api/orders.test.ts`, `e2e/toppings.spec.ts` |
| Topping đang tắt, đã lưu trữ, không gắn với món hoặc quá 10 phần: API từ chối, không tạo đơn. Topping vừa tắt hoặc lưu trữ bị bỏ khỏi giỏ đang mở, giá tính lại, báo một dòng "Quán vừa hết …, đã bỏ khỏi giỏ" | Tự động: `orders/TestMergeLinesToppingUnavailable`, `orders/TestMergeLinesProductUnavailableBeforeTopping`, `orders/TestMergeLinesToppingQtyOverLimit`, `orders/TestCreateReqValidatesToppingQty`, `app/TestOrderWithToppings`, `web/customer-menu/cart.test.ts`, `web/customer-menu/submit.test.ts`, `web/customer-menu/page.test.tsx`, `e2e/toppings.spec.ts` |
| Ưu đãi chỉ tính trên tiền món: giảm hết mức vẫn thu đủ tiền topping, điều kiện đơn tối thiểu không đếm tiền topping | Tự động: `orders/TestCheckMoneyWithToppings`, `orders/TestCampaignSeesOnlyProductMoney`, `app/TestCampaignLeavesToppingMoney`, `web/customer-menu/offers.test.ts`, `e2e/toppings.spec.ts` |
| Giảm giá toàn menu: người bán tạo đợt −p% (1–99) cho quán trong một khoảng giờ, không trùng giờ với đợt đang bật khác của cùng quán. Menu khách có banner tên đợt, giá gốc gạch ngang và giá bán làm tròn lên 500đ (topping giữ giá); giỏ, trang đơn và thẻ đơn người bán ghi "Giá gốc" và dòng "{tên đợt} −p%"; vẫn chọn thêm được một ưu đãi, tính trên giá bán. Giá đổi lúc đặt thì báo "Giá vừa thay đổi", không tạo đơn. Tắt đợt hoặc đợt hết giờ thì menu đang mở về giá gốc. Báo cáo hoa hồng tách riêng phần giảm toàn menu | Tự động: `menudiscounts/TestSoldPrice`, `menudiscounts/TestStatus`, `menudiscounts/TestActiveForPartnerAndNextChange`, `app/TestMenuDiscountsCRUD`, `app/TestMenuDiscountsOverlap`, `app/TestMenuDiscountsConcurrentOverlap`, `app/TestMenuShowsMenuDiscountPrices`, `app/TestQuoteAndOrderWithMenuDiscount`, `app/TestOrderRejectsPriceChangedByMenuDiscount`, `app/TestCommissionReportShowsMenuDiscount`, `web/customer-menu/menu-discount.test.tsx`, `web/admin-menu-discounts/components/menu-discount-form.test.tsx`, `e2e/menu-discount.spec.ts` |
| Giỏ ghi độ ngọt/đá đã chọn ở bảng chọn (ly nóng không có đá), chỉ để xem, không đổi trong giỏ | Tự động: `web/customer-menu/cart.test.ts`, `web/customer-menu/page.test.tsx`, `e2e/variants.spec.ts` |
| Ghi chú ≤ 200 ký tự, không bắt buộc | Tự động: schema `CHECK (length(note) <= 200)`, validate `max=200`; ô nhập `maxLength=200` có đếm ký tự |
| Giỏ hiện tổng; loại vừa hết trong giỏ bị đánh dấu "Hết món" và chặn đặt, chỉ dòng của loại đó; API trả `PRODUCT_UNAVAILABLE` thì chỉ bỏ loại bị từ chối | Tự động: `e2e/unavailable-product.spec.ts`, `web/customer-menu/page.test.tsx`, `orders/TestMergeLinesUnavailableVariant` |
| Thêm món báo toast "Đã thêm 1 Cacao bạc hà (nóng · 360ml)" tự tắt sau 3 giây; dòng giỏ ghi loại và dung tích tô màu chữ Lạnh/Nóng | Tự động: `web/customer-menu/page.test.tsx`, `e2e/variants.spec.ts` |

## P0-4. Đặt đơn không bị trùng

| Tiêu chí | Bằng chứng |
|----------|-----------|
| Nhiều yêu cầu cùng mã chống trùng → một đơn, các yêu cầu sau nhận lại đơn đó | Tự động: `app/TestCreateOrderConcurrentSameKeyMakesOneOrder` (10 goroutine: 1×201, 9×200, 1 dòng DB), `e2e/idempotent-double-submit.spec.ts` (bấm đúp; mất phản hồi + tải lại trang dùng cùng key), `web/customer-menu/submit.test.ts` |
| Đơn ghi cứng quán, bàn, tên món, giá | Tự động: `orders/TestWriterInsertIsIdempotent`; schema lưu `partner_name`, `table_label`, `items` JSON tại lúc đặt |
| Dòng món ghi loại món và dung tích lúc đặt; màn người bán và tin Zalo hiện "Nóng · 360ml" / "(nóng, 360ml, …)"; đơn cũ không đổi | Tự động: `app/TestOrderSnapshotsTemperatureAndVolume`, `orders/TestMergeLinesSnapshotsTemperatureAndVolume`, `orders/TestMergeLinesRejectsIceOnHotVariant`, `orders/TestMergeLinesTemperatureOmitted`, `orders/TestOldOrderItemsKeepSummaryAndShape`, `web/seller-orders/pages/board.test.tsx`, `e2e/variants.spec.ts`, `e2e/categories.spec.ts` |
| Từ chối khi mã thu hồi, ngoài giờ, tạm ngưng, món hết, kèm thông báo dễ hiểu | Tự động: `app/TestCreateOrderRejections` (`QR_REVOKED`, `OUTSIDE_HOURS`, `PAUSED`, `PRODUCT_UNAVAILABLE`, 422 phone/qty/tuỳ chọn) |

## P0-5. Báo đơn mới cho người bán qua Zalo

| Tiêu chí | Bằng chứng |
|----------|-----------|
| Tin Zalo ≤ 10 giây sau khi tạo đơn, gồm mã, quán, bàn, món, tổng, link | Phần trong repo: outbox `seller_new_order` ghi cùng transaction (`app/TestCreateOrderPricesMergesAndIsIdempotent`), payload có `seller_url` (`app/TestOutboxClaimSoftLockAndAck`). Gửi tin thật thuộc dịch vụ notifier (ngoài phạm vi plan) — CHƯA KIỂM |
| Mọi thao tác trên màn người bán; tin Zalo chỉ để báo | Thiết kế: API nội bộ chỉ có pending/ack/heartbeat |
| Màn người bán kêu chuông khi có đơn mới | Tự động: `web/seller-orders/store.test.ts` (đơn mới → chưa xem, lần tải đầu và resync không kêu trùng), `web/seller-orders/pages/board.test.tsx` (resync sau mất kết nối hiện đơn mới, gỡ đơn đã đóng). Tay: âm báo trên Safari iOS/iPad sau một chạm "Bật âm báo"; để mở 2 giờ — CHƯA KIỂM |
| Thử lại; sau 3 lần lỗi hoặc phiên Zalo hết hạn → cảnh báo đỏ | Tự động: `app/TestOutboxFailsAfterThreeAttemptsAndAlertsSeller` (backoff, `failed`, WS `notifier.status`), `app/TestHeartbeatAndStatus` (quá 90 giây, `session_ok=false`), `notifications/TestBackoffDoublesFrom30Seconds`, `notifications/TestRunDoesNotClaimWhileTheSessionIsExpired` (phiên hết hạn → heartbeat `ok=false` kèm câu hướng dẫn), `notifications/TestRunWithoutZaloOnlyBeatsHealthy` (chưa cấu hình thì không đỏ), `app/TestZaloRoutesWithKeyRequireSellerAndStartUnlinked` (`SessionHealthy` chỉ false khi `expired`), `web/seller-orders/components/notifier-banner.test.tsx` (câu từ API + link "Mở Cài đặt") |
| Tài khoản gửi tin là tài khoản Zalo phụ | Vận hành: khuyến nghị trong ô đồng ý của thẻ Zalo (`web/admin-settings/components/zalo-card.test.tsx`) và `docs/runbook.md` |
| Tin báo đơn mới cho người bán qua Zalo | CHƯA LÀM: worker trong API chỉ gửi `customer_status`; `seller_new_order` vẫn chờ notifier ngoài qua `/internal/notifications/*` (`app/TestClaimKindLeavesSellerMessagesAlone`) |

## P0-6. Người bán cập nhật trạng thái đơn

| Tiêu chí | Bằng chứng |
|----------|-----------|
| Nút theo từng bước | Tự động: `web/seller-orders/store.test.ts` (`actionsFor`), `e2e/happy-path.spec.ts`, `e2e/reject.spec.ts` |
| Chỉ chuyển hợp lệ; hai người bấm cùng lúc → người sau thấy đơn đã đổi | Tự động: `orders/TestCanTransitionFullTable`, `app/TestConcurrentSellerTransitionsOneWins` (200 + 409 `current_status`, 1 event), `orders/TestConcurrentTransitionOnlyOneWins`, `web/seller-orders/pages/board.test.tsx` (409 → báo + tải lại) |
| "Nhận đơn" mở hộp nhập số phút hẹn khách (điền sẵn cài đặt thời gian pha đã lưu, trang Cài đặt không còn ô sửa số này; 1 tới 60, chọn nhanh 10/20/30/40); "Quay lại" không nhận đơn | Tự động: `app/TestSellerSetsEtaWhenAccepting` (ngoài 1..60 → 422; gửi ở bước khác → 422), `web/seller-orders/pages/board.test.tsx`, `web/admin-settings/components/settings-form.test.tsx`, `e2e/happy-path.spec.ts` |
| Lưu thời điểm và người bấm | Tự động: `app/TestSchedulerCancelsExpiredSentOrders` (event `system`), `app/TestConcurrentSellerTransitionsOneWins`; bảng `order_events(actor, at)` |

## P0-7. Trang trạng thái cho khách

| Tiêu chí | Bằng chứng |
|----------|-----------|
| Mã đơn, món, tổng, thanh 4 bước | Tự động: `e2e/happy-path.spec.ts` |
| Thanh bước: bước trạng thái đã tới thì tích ngay, bước kế tiếp là bước đang chờ; đơn đã thu tiền tích cả bốn | Tự động: `web/customer-order/components/status-steps.test.tsx`, `e2e/happy-path.spec.ts` |
| Tự cập nhật ≤ 10 giây không tải lại | Tự động: `e2e/happy-path.spec.ts` (WebSocket), `e2e/realtime-fallback.spec.ts` (chặn `/ws`, polling 15 giây), `web/socket-controller.test.ts` |
| Quá 60 giây ở Đã gửi: "Chờ thêm" và "Huỷ đơn" | Tự động: `e2e/unconfirmed-prompt.spec.ts`, `web/customer-order/timing.test.ts` (tính theo `server_time`, đồng hồ máy khách lệch 1 giờ) |
| Chỉ huỷ khi còn Đã gửi | Tự động: `app/TestCustomerGetAndCancel` (403 máy khác, 409 lần hai), `e2e/customer-cancel.spec.ts` |
| Quét lại cùng bàn trong ngày thấy lối vào đơn đang chạy | Tự động: `app/TestMenuShowsOnlyPartnerMenuAndRecordsPageViews` (`my_orders`). Tay: đóng tab, quét lại trên Zalo webview — CHƯA KIỂM |
| Nhóm chọn cách trả chỉ hiện sau khi quán nhận đơn; chọn một lần; chọn chuyển khoản thì mã hiện ngay; người bán thấy lựa chọn; chưa cài ngân hàng thì chỉ trả khi nhận | Tự động: `app/TestCustomerChoosesPaymentOnce` (đơn `sent` → 409 `ORDER_NOT_ACCEPTED`, 403 máy khác, 422 giá trị lạ, 409 lần hai, không ghi `order_events`), `app/TestPaymentChoiceRejections` (chưa cài ngân hàng → 409 `BANK_NOT_CONFIGURED`, `cod` vẫn được; đơn đóng → 409), `app/TestCustomerVietQRAfterAccept` (409 trước khi nhận đơn, payload trùng mã của người bán), `app/TestPaymentChoicePublishesOrderUpdated`, `orders/TestChoosePaymentWritesOnceAndOnlyOnOpenOrders`, `web/customer-order/payment-view.test.ts`, `web/customer-order/page.test.tsx`, `web/seller-orders/pages/board.test.tsx`, `e2e/payment-choice.spec.ts`. Tay: quét mã trên trang khách bằng app ngân hàng thật; lưu ảnh mã trên Zalo webview — CHƯA KIỂM |
| Quán nhận đơn thì trang đơn ghi "Quán đang pha, còn khoảng N phút" theo số phút người bán hẹn, tự giảm mỗi phút không cần tải lại; quá giờ hẹn ghi "sắp xong" | Tự động: `app/TestSellerSetsEtaWhenAccepting` (view công khai trả số phút đã hẹn; vắng thì lấy cài đặt), `web/customer-order/status-copy.test.ts`, `web/customer-order/page.test.tsx`, `e2e/happy-path.spec.ts` |
| Đơn quán từ chối ghi "Xin lỗi quý khách, món đang tạm hết" và "Tiện xin phép liên hệ trực tiếp với quý khách trong 5 phút để đổi món"; đơn tự huỷ hoặc khách huỷ giữ lời cũ | Tự động: `web/customer-order/page.test.tsx`, `e2e/reject.spec.ts`, `notifications/TestRenderCustomerStatusUsesTheCustomerLabels` (nhãn tin Zalo) |
| Tự huỷ sau 5 phút | Tự động: `app/TestSchedulerCancelsExpiredSentOrders` (đồng hồ giả 4:59 → không huỷ, 5:01 → huỷ `timeout`, outbox báo khách) |

## P0-8. Thanh toán khi nhận

| Tiêu chí | Bằng chứng |
|----------|-----------|
| VietQR có số tiền và nội dung là mã đơn | Tự động: `vietqr/TestPayloadStructure`, `TestCRC16StandardVector`, `TestPayloadGoldenVector`, `app/TestVietQREndpoint`. Tay: quét bằng app ngân hàng thật thấy đúng số tiền và nội dung — CHƯA KIỂM (bắt buộc trước khi chạy thử) |
| Bước cuối chỉ có "Đã giao" và "Không gặp khách", kèm nút phụ "Xem mã QR" chỉ mở mã, không đổi trạng thái; "Đã giao" ghi phương thức theo lựa chọn của khách (chuyển khoản, còn lại là tiền mặt) | Tự động: `app/TestSellerFlowToPaidStoresCommissionAndIsImmutable`, `app/TestCustomerVietQRAfterAccept` (`payment_method` gửi lên bị bỏ qua), `orders/TestApplyTransitionColumns`, `web/seller-orders/store.test.ts`, `web/seller-orders/pages/board.test.tsx`, `e2e/happy-path.spec.ts` (tiền mặt), `e2e/payment-choice.spec.ts` (chuyển khoản) |

## P0-9. Báo cáo hoa hồng

| Tiêu chí | Bằng chứng |
|----------|-----------|
| Theo quán + tổng: đơn đã thu, doanh thu, không giao được, hoa hồng; theo ngày / khoảng / kỳ | Tự động: `app/TestCommissionReportMatchesFixture` (3 paid, 1 failed, điều chỉnh −5.000 → `net=15250`; kỳ tuần và tháng), `reports/TestResolveWeek`, `TestResolveMonth`, `TestParseRange`, `web/admin-reports` (`period.ts`) |
| Chỉ tính đơn `paid`, theo tỷ lệ từng quán | Tự động: `app/TestCommissionReportMatchesFixture` (đổi tỷ lệ sau khi thu không đổi số đã ghi), `orders/TestCommissionRounding` |
| Đơn đã thu không sửa/xoá; điều chỉnh có lý do | Tự động: `orders/TestPaidOrderCannotBeChangedThroughWriterOrORM`, `TestUpdateWhereStatusRejectsPaidWithoutTouchingDB`, `app/TestSellerFlowToPaidStoresCommissionAndIsImmutable`, `app/TestAdjustments`, `db/TestSchemaHasNoTriggersOrFunctions` |
| Xuất bản tóm tắt theo một quán | Tự động: `app/TestCommissionExportHasNoPhone`, `reports/TestExportTextMatchesSample`. Tay: dán bản sao chép vào Zalo — CHƯA KIỂM |

## P0-10. Trang quản trị cho người bán

| Tiêu chí | Bằng chứng |
|----------|-----------|
| Đăng nhập bằng mật khẩu | Tự động: `auth/TestLoginFlow`, `TestLoginRateLimitedAfterFiveAttempts`, `app/TestSellerAuthFlow`, `web/seller-auth/next.test.ts` (chống open redirect) |
| Bật/tắt từng loại của món hiện trên menu khách ≤ 10 giây | Tự động: `e2e/unavailable-product.spec.ts` (qua WebSocket), `web/admin-products` (công tắc optimistic + rollback) |
| Công tắc "Tạm ngưng nhận đơn" cho mọi quán | Tự động: `e2e/paused.spec.ts`, `app/TestSettingsUpdatePublishesToSellerAndMenu` |
| Quản lý quán (giờ bán, hoa hồng, kỳ, menu), bàn, mã QR | Tự động: `app/TestProductsAndPartnersCRUD`, `app/TestQRCodesCreateAndRevoke`, `partners/TestOpenHours*`, `web/admin-partners` (`open-hours.ts`, `partner-form.test.tsx`) |
| Nhiều menu: tạo, sửa món và giá riêng theo từng loại, nhân bản, xoá khi không còn quán dùng; chọn menu trong Chi tiết món | Tự động: `app/TestMenusCRUD`, `app/TestMenuDuplicate`, `app/TestProductMenuIDs`, `app/TestDeleteVariantClearsItsMenuPrice`, `web/admin-menus` (`detail.test.tsx`, `list.test.tsx`), `web/admin-products/page.test.tsx`, `e2e/menus.spec.ts`, `e2e/variants.spec.ts` |
| Danh mục: thêm, sửa, xoá (món vẫn còn); gắn nhiều danh mục trong Chi tiết món | Tự động: `app/TestCategoriesCRUD`, `app/TestProductCategories`, `web/admin-categories/pages/list.test.tsx`, `web/admin-products/page.test.tsx`, `e2e/categories.spec.ts` |
| Bảng giá: mỗi món một hàng với ô ❄️ và 🔥; thêm, sửa (ml bắt buộc 1..5000, giá), bật/tắt bán và bỏ từng loại (hỏi lại); loại nóng không có đá; món mới chỉ cần tên, vào mọi menu; migration gộp cặp món đã ghép cũ thành một món hai loại, giữ menu, danh mục, giá riêng | Tự động: `app/TestProductVariantsCRUD`, `app/TestProductVariantValidation`, `app/TestDeleteVariantClearsItsMenuPrice`, `db/TestProductVariantConstraints`, `db/TestProductVariantsMigrationMergesPairs`, `db/TestMigrateRoundTrip`, `web/admin-products/page.test.tsx`, `e2e/variants.spec.ts` |
| Topping: trang Topping để thêm, sửa (tên, giá từ 0đ, ảnh, thứ tự), bật/tắt và lưu trữ (hỏi lại); gắn topping trong Chi tiết món. Bật/tắt và lưu trữ có hiệu lực ở mọi món đang gắn và tới trang khách đang mở; lưu trữ thì topping mất khỏi form món, đơn cũ giữ tên và giá | Tự động: `app/TestToppingsRequireSellerSession`, `app/TestToppingsCRUD`, `app/TestArchiveTopping`, `app/TestProductToppingLinks`, `app/TestCustomerMenuToppings`, `db/TestToppingConstraints`, `web/admin-toppings/pages/list.test.tsx`, `web/admin-products/page.test.tsx`, `e2e/toppings.spec.ts` |
| Xoá món ở Chi tiết (hỏi lại): món biến khỏi Bảng giá, mọi menu và trang khách; đơn cũ giữ tên và giá | Tự động: `app/TestArchiveProduct`, `app/TestArchiveProductBroadcastsMenuUpdate`, `db/TestMigrateRoundTrip`, `web/admin-products/page.test.tsx`, `e2e/delete-product.spec.ts` |

## P0-11. Số điện thoại và tin trạng thái cho khách

| Tiêu chí | Bằng chứng |
|----------|-----------|
| Ô SĐT bắt buộc; trống hoặc sai định dạng thì báo lỗi dưới ô và không cho đặt | Tự động: `web/shared/lib/phone.test.ts`, `web/customer-menu/page.test.tsx` (bỏ trống thì nút khoá kèm lý do, rời ô báo lỗi, không gửi request; số dở dang khoá nút), `app/TestCreateOrderRequiresPhone` (vắng/rỗng/khoảng trắng/sai → 422 `phone`, không tạo đơn, không ghi outbox), `app/TestCreateOrderRejections` (422 `phone`), `app/TestOrderWithClearedPhoneSendsNoCustomerMessages` (đơn cũ đã bị xoá số không có tin khách), `e2e/order-requires-phone.spec.ts` |
| Dòng "Để quán gọi khi mang nước tới và nhắn Zalo báo trạng thái đơn." | Tự động: `web/customer-menu/page.test.tsx`. Code: `apps/web/src/features/customer-menu/components/cart-sheet.tsx` |
| Ô Tên và ô Địa chỉ không bắt buộc, xếp Tên → Địa chỉ → Số điện thoại; ô Địa chỉ gợi ý "Toà 21 Bv 108, Số 11 Hàn Thuyên..."; thẻ đơn người bán hiện tên và địa chỉ; view công khai không có; xoá cùng SĐT sau 90 ngày | Tự động: `web/customer-menu/page.test.tsx` (thứ tự ô, gợi ý, bỏ trống thì không gửi, nhớ lại lần sau), `app/TestOrderKeepsCustomerNameAndAddressForSellerOnly`, `app/TestPurgePhonesAfter90Days`, `web/seller-orders/pages/board.test.tsx`, `e2e/happy-path.spec.ts` |
| Nhớ số đã nhập | Tự động: `web/customer-menu/page.test.tsx` (`localStorage.sc_phone` được điền sẵn và giữ nguyên sau khi đặt) |
| Người bán kết nối tài khoản gửi tin bằng QR trong Cài đặt | Tự động: `web/admin-settings/components/zalo-card.test.tsx` (chưa cấu hình, chưa kết nối + khoá nút tới khi đồng ý, QR → xác nhận → đã kết nối và ngừng poll, ngắt kết nối sau xác nhận, phiên hết hạn + quét lại, mã QR hết hạn/lỗi), `zalo/TestLinkManagerAdvancesThroughEveryQRMilestone`, `zalo/TestStartLinkSealsTheCredentialsItPersistsAndCachesTheSession` (credentials chỉ lưu dạng mã hoá AES-GCM), `zalo/TestHandlerStatusNeverExposesCredentials`, `app/TestZaloRoutesWithoutKeyReportNotConfigured` (thiếu `ZALO_CREDENTIAL_KEY` → `configured:false`, 503). Tay: quét bằng tài khoản Zalo phụ — CHƯA KIỂM |
| Tin khi Đang pha, Đang mang ra, Món đang tạm hết (quán từ chối), Huỷ do quá hạn; đã giao thì không gửi; tin Đang mang ra chỉ có mã đơn, trạng thái, link | Tự động: `app/TestSellerFlowToPaidStoresCommissionAndIsImmutable` (outbox `accepted, delivering`, không có `paid`), `app/TestSchedulerCancelsExpiredSentOrders`, `app/TestCustomerGetAndCancel` (khách tự huỷ không gửi), `orders/TestNotifiesCustomer`, `notifications/TestRenderCustomerStatusLayout`, `notifications/TestRenderDeliveringIsShort`, `app/TestDispatcherDeliversCustomerStatusAndBeats` (worker trong API gửi và đánh dấu `sent`). Tay: tài khoản phụ, đơn có SĐT nhận tin Đang pha rồi tin ngắn Đang mang ra, bấm Đã giao không có tin — CHƯA KIỂM |
| Gửi lỗi thì ghi log và bỏ qua; đơn vẫn chạy | Tự động: `app/TestOutboxFailsAfterThreeAttemptsAndAlertsSeller` (đơn không bị ảnh hưởng, tin `failed` có `last_error`), `notifications/TestSendBatchAcksEachOutcome` (SĐT không có Zalo → `failed` ngay, không thử lại), `notifications/TestSendBatchStopsWithoutAckingWhenTheSessionIsGone` (phiên chết → tin nằm lại hàng đợi, không tốn lượt), `zalo/TestSafeErrorDropsTheRequestURL` |
| Màn người bán hiện SĐT trên từng đơn | Tự động: `web/seller-orders/pages/board.test.tsx` (`tel:` link), `e2e/happy-path.spec.ts` |
| SĐT không có trong báo cáo/export, không xuất ra ngoài | Tự động: `app/TestCommissionExportHasNoPhone`, `app/TestCustomerGetAndCancel` (view công khai), `app/TestRealtimeOrderEvents` (WS khách không có SĐT), `app/TestPurgePhonesAfter90Days` |

## Yêu cầu phi chức năng

| Tiêu chí | Bằng chứng |
|----------|-----------|
| Route khách ≤ 120 KB gzip JS | Tự động: `pnpm size`, cũng chạy trong bước build image web (`make build`) — `/t/:token` 119,7 KB (122.606 B, còn 274 B dưới ngân sách), `/o/:id` 115,1 KB (16/12/2026). Bảng chọn độ ngọt, đá, topping là chunk nạp riêng (1.977 B), tải sau khi menu hiện xong nên không tính vào số trên. Image của từng khách nhúng thêm origin và tên người bán, lớn hơn `pnpm size` vài chục byte (`tiendouong`: khoảng +45 B) |
| LCP ≤ 2,5 giây trên 4G yếu | Tay: Lighthouse mobile "Slow 4G" trên bản build — CHƯA KIỂM |
| Safari iOS, Chrome Android, trình duyệt nhúng Zalo | Tự động: Playwright WebKit + Chromium (khung iPhone 13). Tay trên thiết bị thật (localStorage, bàn phím số, sheet cuộn, quét QR bằng Zalo) — CHƯA KIỂM |
| Không có bí mật trong repo | `.env*` bị `.gitignore` chặn. Job `gitleaks` đã được gỡ khỏi CI ngày 11/12/2026 vì action cần license; muốn quét thì chạy tay `gitleaks` với `.gitleaks.toml` |
