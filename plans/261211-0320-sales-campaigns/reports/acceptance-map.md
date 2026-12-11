# Đối chiếu nghiệm thu: Ưu đãi

Nguồn tiêu chí: [brainstorm, mục Nghiệm thu](../../reports/brainstorm-261210-2347-sales-campaigns.md). Đường dẫn test tính từ gốc repo.

Lệnh dùng chung:

- `UNIT`: `cd apps/api && go test -race ./internal/features/campaigns/... ./internal/features/orders/... ./internal/features/notifications/...`
- `INTEG`: `cd apps/api && TEST_DATABASE_URL=postgres://sidecup:sidecup@localhost:5432/sidecup_test?sslmode=disable go test -tags integration -run '<tên>' ./internal/app/` (hoặc `make test-integration`)
- `WEB`: `cd apps/web && pnpm vitest run <file> -t "<tên>"`
- `E2E`: `make e2e`, spec `apps/web/e2e/campaigns.spec.ts`

| # | Tiêu chí | Test chứng minh (file:tên test) | Lệnh chạy |
|---|----------|----------------------------------|-----------|
| 1 | Tạo được cả bốn loại, gán quán; quán không được gán không thấy | `apps/api/internal/app/campaigns_integration_test.go:TestCampaignsCRUD` (tạo đủ `buy_get`, `item_discount`, `order_discount`, `bundle_price`); `apps/api/internal/app/campaigns_integration_test.go:TestMenuListsActiveCampaigns` (quán "Quán khác" không thấy, `menu.updated` mang ưu đãi, khung giờ); `apps/web/e2e/campaigns.spec.ts:"ưu đãi: tạo, khách chọn, đơn và thẻ có dòng giảm, tắt thì biến mất"` (tạo qua giao diện) | `INTEG` `-run 'TestCampaignsCRUD\|TestMenuListsActiveCampaigns'`; `E2E` |
| 2 | Mua 2 tặng 1: ly rẻ nhất về 0đ; 6 ly tặng 2 khi lặp, 1 khi tắt lặp | `apps/api/internal/features/campaigns/promo/kind_buy_get_test.go:TestBuyGet` ca `2d` (3 ly 30k/25k/20k, ly 20k về 0), `2b` (6 ly lặp, giảm 60.000đ), `2c` (6 ly không lặp, giảm 30.000đ), `1`, `1b`, `2`; `apps/api/internal/app/campaigns_integration_test.go:TestOrderWithBuyGetCampaign` (đặt đơn thật) | `UNIT` `-run TestBuyGet`; `INTEG` `-run TestOrderWithBuyGetCampaign` |
| 3 | "Thêm 20k được nước": nước còn 20.000đ; giỏ chỉ có nước thì mờ kèm câu thiếu món | `apps/api/internal/features/campaigns/promo/kind_buy_get_test.go:TestBuyGet` ca `3` (cơm + nước → nước đồng giá 20.000đ), `3b` (chỉ nước: chưa áp, câu gợi ý); `apps/web/src/features/customer-menu/page.test.tsx:"ưu đãi chưa đủ điều kiện: thẻ mờ kèm câu gợi ý, bấm không chọn được và đơn không gửi campaign_id"` | `UNIT` `-run TestBuyGet`; `WEB` `src/features/customer-menu/page.test.tsx -t "ưu đãi chưa đủ điều kiện"` |
| 4 | Giảm 20% nước chỉ hiện và áp trong khung giờ; ngoài giờ API trả 409 | `apps/api/internal/app/campaigns_integration_test.go:TestCampaignScheduleAndDisableReject` (15:00 đặt được 16.000đ, 17:00 → 409 `inactive`); `apps/api/internal/app/campaigns_integration_test.go:TestMenuListsActiveCampaigns` (menu chỉ liệt kê trong khung giờ); `apps/api/internal/features/campaigns/promo/kind_item_discount_test.go:TestItemDiscount` (giảm 20% từng dòng nước) | `INTEG` `-run 'TestCampaignScheduleAndDisableReject\|TestMenuListsActiveCampaigns'`; `UNIT` `-run TestItemDiscount` |
| 5 | Kiểu 3: 190.000đ chưa đủ; 400.000đ giảm 30.000đ (chạm trần) | `apps/api/internal/features/campaigns/promo/kind_order_discount_test.go:TestOrderDiscount` ca `a` (190k, câu "Mua thêm 10.000đ"), `b` (400k → 30.000đ) | `UNIT` `-run TestOrderDiscount` |
| 6 | Combo 45.000đ: 35k + 25k → giảm 15.000đ chia hai dòng; tổng thấp hơn combo thì không áp | `apps/api/internal/features/campaigns/promo/kind_bundle_price_test.go:TestBundlePrice` ca `4c` (8.750 + 6.250), `4d` (20k + 15k: không áp, câu gợi ý), `4`, `4b`; `apps/api/internal/features/campaigns/promo/kind_bundle_price_test.go:TestBundlePriceSplitRemainder` | `UNIT` `-run 'TestBundlePrice'` |
| 7 | Giới hạn 1 lượt/ngày: đơn thứ hai 409; huỷ trả lượt; hai đơn đồng thời không cùng lấy lượt cuối | `apps/api/internal/app/campaigns_integration_test.go:TestCampaignDailyLimitAndCancelRefund`; `apps/api/internal/app/campaigns_integration_test.go:TestCampaignLastUseRace`; `apps/api/internal/app/campaigns_integration_test.go:TestCampaignSameKeyRace`; `apps/api/internal/features/campaigns/promo/limits_test.go:TestLimitDailyAndTotal` | `INTEG` `-run 'TestCampaignDailyLimitAndCancelRefund\|TestCampaignLastUseRace\|TestCampaignSameKeyRace'`; `UNIT` `-run TestLimitDailyAndTotal` |
| 8 | Thẻ người bán, trang đơn, tin Zalo có dòng giảm; VietQR và hoa hồng quán, sale tính trên tổng sau giảm; đơn cũ như trước | `apps/api/internal/app/campaigns_integration_test.go:TestOrderViewsShowCampaign`; `apps/api/internal/app/campaigns_integration_test.go:TestCampaignCommissionAfterDiscount` (VietQR `amount` 30.000đ, hoa hồng quán 15% và sale 5% trên 30.000đ); `apps/api/internal/features/notifications/message_test.go:TestRenderShowsCampaignDiscount`; `apps/api/internal/features/orders/dto_test.go:TestToViewCarriesDiscount`; `apps/api/internal/features/orders/pricing_test.go:TestOldOrderItemsKeepSummaryAndShape` (đơn cũ); `apps/web/e2e/campaigns.spec.ts` (trang đơn "−1.500đ", thẻ bảng đơn "Ưu đãi −1.500đ" và "13.500đ") | `INTEG` `-run 'TestOrderViewsShowCampaign\|TestCampaignCommissionAfterDiscount'`; `UNIT`; `E2E` |
| 9 | Tắt ưu đãi khi khách đang mở giỏ: menu cập nhật qua `menu.updated`; gửi đơn thì 409, giỏ bỏ chọn và báo | `apps/api/internal/app/campaigns_integration_test.go:TestCampaignScheduleAndDisableReject` (tắt rồi đặt → 409 `inactive`); `apps/api/internal/app/campaigns_integration_test.go:TestMenuListsActiveCampaigns` (`menu.updated`); `apps/web/src/features/customer-menu/offers.test.ts:"ưu đãi đã chọn bị gỡ khỏi menu thì bỏ chọn"`; `apps/web/src/features/customer-menu/page.test.tsx:"409 CAMPAIGN_UNAVAILABLE hết lượt: báo câu gợi ý, bỏ chọn ưu đãi, giữ key và không tạo đơn"`; `apps/web/e2e/campaigns.spec.ts` (tắt ở trang người bán, thẻ ưu đãi trong giỏ khách biến mất) | `INTEG` `-run 'TestCampaignScheduleAndDisableReject\|TestMenuListsActiveCampaigns'`; `WEB` `src/features/customer-menu`; `E2E` |
| 10 | Test đơn vị phủ từng loại (lặp, rẻ nhất, trần giảm, đồng giá không tăng giá, tổng giảm ≤ tạm tính); các cổng `make` đều qua | `TestBuyGet` (lặp `2b`/`2c`, rẻ nhất `2d`); `TestOrderDiscount` (trần `b`); `apps/api/internal/features/campaigns/promo/kind_item_discount_test.go:TestItemDiscount` ca `e` (đồng giá cao hơn giá gốc thì không áp); `apps/api/internal/features/campaigns/promo/engine_test.go:TestEngineFinalize` (kẹp tối thiểu 10.000đ, tổng giảm ≤ tạm tính); `apps/api/internal/features/campaigns/promo/engine_test.go:TestEngineGates`; `TestBundlePrice`. Kết quả các cổng: xem mục dưới | `UNIT`; `make test lint build size e2e` |

Kiểm tên: mỗi hàm Go ở trên có đúng một định nghĩa (`grep -rn "func <Tên>(" apps/api`), mỗi tên test web có đúng một chỗ (`grep -rn "<tên>" apps/web/src apps/web/e2e`).

## Kết quả cổng

Chạy ngày 2026-12-11 từ gốc repo, lần lượt từng lệnh, qua `ak host gate`.

| Cổng | Kết quả |
|------|---------|
| `make test` | exit 0; web 40 file / 300 test qua; Go mọi gói `ok` |
| `cd apps/api && make test-integration` (`TEST_DATABASE_URL` trỏ `sidecup_test`) | exit 0; chạy thật, `internal/app` 19,6 giây, không có SKIP hay "no tests to run" |
| Nhóm tích hợp ưu đãi `-run 'TestCampaign\|TestMenuListsActiveCampaigns\|TestQuoteMatchesOrder\|TestOrderViewsShowCampaign\|TestOrderWithBuyGetCampaign'` | 10/10 PASS |
| `make lint` | exit 0 (golangci-lint, eslint, `tsc -b`) |
| `make build` | exit 0 (ảnh `sidecup-api`, `sidecup-web`) |
| `make size` | `/t/:token` 118,1 KB, `/o/:id` 105,0 KB gzip, ngân sách 120 KB. Build ra thư mục tạm vì `apps/web/dist/.vite` không ghi được trên máy này; script đo giống hệt, chỉ khác đường dẫn dist |
| `make e2e` | Chromium 21/21 qua, gồm `campaigns.spec.ts`. Chạy bằng script tương đương `make e2e`: thêm override chạy Postgres không AppArmor vì máy chặn Postgres trong container mới; không đặt `E2E_DATABASE_URL` vì máy không có `psql`, nên fixture dùng `docker compose exec postgres` (xem `docs/review.md`). **WebKit chưa kiểm** vì máy thiếu thư viện hệ thống; CI (`.github/workflows/e2e.yml`) cài đủ và chạy cả hai |
| Grep tên loại trong `orders`, `customer-menu`, `customer-order`, `seller-orders` | Không in gì |

## Thử loại thứ năm

Loại thử `cheapest_free` (mua đủ `min_qty` món trong nhóm thì món rẻ nhất 0đ), không giữ lại.

1. Chụp `git status --porcelain -uall` trước khi thêm.
2. Tạo `promo/kind_cheapest_free.go` (dùng `ItemGroup`, `Units`, `RegisterRule("cheapest_free", 1, …)` trong `init`), `promo/kind_cheapest_free_test.go` (nhóm tất cả, `min_qty` 3: giỏ 30k + 20k + 10k giảm 10.000đ ở dòng 10k; giỏ 2 món không áp) và `admin-campaigns/kinds/cheapest-free.tsx` (`ItemGroupField` và một `NumberField`).
3. `go test -race -count=1 ./internal/features/campaigns/...` exit 0; `pnpm typecheck` exit 0; `pnpm vitest run src/features/admin-campaigns` exit 0 (11 test, gồm kiểm mặc định của loại mới).
4. Diff status trước và sau:

   ```
   > ?? apps/api/internal/features/campaigns/promo/kind_cheapest_free.go
   > ?? apps/api/internal/features/campaigns/promo/kind_cheapest_free_test.go
   > ?? apps/web/src/features/admin-campaigns/kinds/cheapest-free.tsx
   ```

   Đúng ba file, không có gì trong `orders`, `customer-menu` hay `migrations`.
5. Xoá ba file: `git status --porcelain -uall` giống hệt lúc đầu.

Trước khi thử, `admin-campaigns/kinds/registry.test.ts` kiểm "đúng bằng bốn loại", trái với giả định của bước thử là nó kiểm "chứa". Test đã được sửa về "chứa đủ bốn loại, không loại nào trùng", để thêm loại mới không phải sửa test.
