---
phase: 12
title: "Nghiệm thu, e2e, tài liệu và thử loại thứ năm"
status: completed
priority: P1
effort: "1d"
dependencies: [10, 11]
---

# Phase 12: Nghiệm thu, e2e, tài liệu và thử loại thứ năm

## Tổng quan

Phase này đối chiếu từng tiêu chí trong 10 tiêu chí nghiệm thu với một test cụ thể, viết thêm test cho tiêu chí còn thiếu và viết e2e cho luồng thật. Sau đó cập nhật tài liệu và chứng minh thêm loại thứ năm chỉ chạm ba file. Cuối cùng chạy mọi gate.

## Ràng buộc

- Mỗi lệnh nặng chạy qua `ak host gate --`, lần lượt từng lệnh, không chạy song song.
- Không sửa test cũ để cho qua; không nới CHECK.
- Thử loại thứ năm không được để lại file nào trong cây làm việc.

## Tasks

### Task 12.1: Bảng đối chiếu nghiệm thu và test còn thiếu

- **Target files:**
  - `apps/api/internal/app/campaigns_integration_test.go`
  - mới `plans/261211-0320-sales-campaigns/reports/acceptance-map.md`
- **Steps:**
  1. Viết `TestCampaignScheduleAndDisableReject`:
     1. Chiến dịch `item_discount` giảm 20% Nước suối, `schedule` 14:00–16:00 mọi ngày.
     2. `h.Clock.Set` 15:00: đặt đơn 2 Nước suối (20.000đ) với `expected_total` 16000 trả 201. Không dùng 1 Nước suối: 10.000đ chạm mức tối thiểu 10.000đ nên phần giảm bị kẹp về 0 và ưu đãi không áp.
     3. `h.Clock.Set` 17:00: cùng giỏ (key mới) trả 409 `inactive`.
     4. Về lại 15:00, seller tắt chiến dịch rồi đặt: 409 `inactive`.

     Đây là tiêu chí 4 và phần server của tiêu chí 9.
  2. Viết `reports/acceptance-map.md`: bảng 10 dòng `Tiêu chí | Test chứng minh (file:tên test) | Lệnh chạy`. Nguồn:
     - 1: `TestCampaignsCRUD`, `TestMenuListsActiveCampaigns` (bước 6) và e2e;
     - 2, 3, 5, 6, 10: các test kind và finalize ở phase 2–4;
     - 4: test ở bước 1;
     - 7: `TestCampaignDailyLimitAndCancelRefund`, `TestCampaignLastUseRace`;
     - 8: `TestOrderViewsShowCampaign`, `TestRenderShowsCampaignDiscount`, `TestCampaignCommissionAfterDiscount` và e2e (VietQR);
     - 9: test ở bước 1, test web ở phase 10 (409 bỏ chọn) và e2e.

     Mỗi dòng phải trỏ tới test có thật. Kiểm bằng `grep -rn "func <Tên>"` hoặc `grep -rn "<tên test web>"`. Dòng nào không có test thì viết thêm test, không để trống.
- **Verify:**
  - Chạy lệnh tích hợp chung của phase 1 với `<REGEX>`=`TestCampaign|TestMenuListsActiveCampaigns|TestQuoteMatchesOrder|TestOrderViewsShowCampaign|TestOrderWithBuyGetCampaign`, `<PKG>`=`./internal/app/`. Thoát 0.
  - Mọi tên test trong `acceptance-map.md` đều grep ra đúng một định nghĩa.

### Task 12.2: E2E

- **Target files:** mới `apps/web/e2e/campaigns.spec.ts`
- **Steps:** theo mẫu `apps/web/e2e/sales.spec.ts`, dùng các fixture `sellerPage`, `customerPage`, `table` và `uniq` trong `e2e/fixtures.ts`. Một test `ưu đãi: tạo, khách chọn, đơn và thẻ có dòng giảm, tắt thì biến mất`:
  1. Seller vào `/seller/campaigns`, bấm `Tạo ưu đãi`, nhập tên `uniq("Giảm 10%")` và chọn loại `Giảm giá cả đơn`, `Giảm %`, 10. Chọn quán `table.partnerName`, tick `Bật ngay`, bấm `Lưu`. Hàng của ưu đãi có `Đang chạy`.
  2. Khách mở menu của `table`, thêm món theo cách `placeOrder` trong fixtures làm, rồi mở giỏ. Thấy ưu đãi, chọn nó; thấy dòng `Ưu đãi` có `−` và tổng mới.
  3. Đặt đơn. Trang đơn có dòng `Ưu đãi <tên>`.
  4. Seller ở bảng đơn: thẻ đơn có `Ưu đãi −`. Mở VietQR (theo `reject.spec.ts` hoặc `happy-path.spec.ts` nếu có bước thu tiền) và kiểm số tiền bằng tổng sau giảm. Nếu không có cách đọc số tiền VietQR trong e2e hiện có, bỏ ý này; nó đã được phủ ở `TestOrderViewsShowCampaign` qua `total`.
  5. Seller tắt ưu đãi trên danh sách. Khách mở giỏ lại (trang vẫn mở): ưu đãi biến mất trong 5 giây, nhờ `menu.updated`.
- **Verify:** `cd /home/cesc/Documents/personal-workspace/sidecup && ak host gate -- make e2e` thoát 0. Lệnh này cần Docker, chạy cả bộ e2e và gồm `campaigns.spec.ts`.

### Task 12.3: Tài liệu

- **Target files:**
  - `docs/api.md`
  - `docs/runbook.md`
  - `docs/design.md` (đọc trước; nếu file không có phần kiến trúc backend thì đặt nội dung bước 3 vào `docs/api.md`)
- **Steps:**
  1. `docs/api.md`:
     - mục `POST /api/t/{token}/orders` (khoảng dòng 73): thêm `campaign_id`, `expected_total` (bắt buộc khi có `campaign_id`) và lỗi 409 `CAMPAIGN_UNAVAILABLE` với `reason` ∈ `inactive | not_eligible | limit_reached | total_changed` và `hint`;
     - thêm mục `POST /api/t/{token}/quote`, gồm rate limit 60/client và 600/IP mỗi phút;
     - mục menu: trường `campaigns`;
     - view đơn: `subtotal`, `discount_total`, `campaign_name` và `items[].discount`;
     - mục Người bán (khoảng dòng 111): các route `/api/seller/campaigns…` và `/api/seller/campaign-kinds`;
     - WebSocket (khoảng dòng 196): `menu.updated` mang `campaigns`.
  2. `docs/runbook.md`:
     - mục "Cập nhật phiên bản" (dòng 89): bản phát hành có migration `000013_campaigns` phải sao lưu DB trước, theo mục "Sao lưu" (dòng 159). Rollback là khôi phục bản sao lưu; không chạy migrate down khi đã có đơn dùng ưu đãi.
     - Một đoạn ngắn: rate limit báo giá nằm trong bộ nhớ từng tiến trình API. Chạy nhiều bản API thì hạn mức nhân lên. Giới hạn lượt ưu đãi không bị ảnh hưởng, vì nó khoá dòng trong DB.
     - Mục "Không sửa tay bảng `orders`" (dòng 191): thêm rằng `subtotal`, `discount_total`, `campaign_id` và `total` ràng buộc lẫn nhau bằng CHECK.
  3. `docs/design.md`, mục ngắn "Ưu đãi":
     - ranh giới gói (`promo` thuần; `campaigns` → `menu`, `orders`);
     - tiền thanh toán tối thiểu 10.000đ khi có ưu đãi;
     - doanh thu, hoa hồng và VietQR đều tính trên tổng sau giảm;
     - với ba ô trở lên cùng nhóm chồng nhau, engine có thể áp ít bộ hơn tối đa lý thuyết. Đây là chủ ý: áp thiếu, không bao giờ áp thừa;
     - cách thêm loại mới: một file `promo/kind_<tên>.go` gọi `RegisterRule` trong `init`, một file test và một file `admin-campaigns/kinds/<tên>.tsx`.
- **Verify:** mọi route, trường và mã lỗi ghi trong docs đều grep ra trong code:
  ```
  grep -rn "CAMPAIGN_UNAVAILABLE" apps/api/internal
  grep -rn '"/t/:token/quote"' apps/api/internal
  grep -rn '"/campaign-kinds"' apps/api/internal
  ```
  Mỗi lệnh in ít nhất một dòng.

### Task 12.4: Thử loại thứ năm (không giữ lại)

- **Goal:** chứng minh tiêu chí "loại thứ năm chạm ba file".
- **Steps:**
  1. `T=$(mktemp -d); git status --porcelain > "$T/before.txt"`. Giữ biến `T` cho các bước sau (hoặc ghi lại đường dẫn).
  2. Tạo ba file:
     - `apps/api/internal/features/campaigns/promo/kind_cheapest_free.go`: loại `cheapest_free`, config `{group, min_qty}`. Nếu giỏ có ít nhất `min_qty` đơn vị thuộc nhóm thì đơn vị rẻ nhất về 0. Dùng `ItemGroup`, `Units` và `RegisterRule("cheapest_free", 1, …)` trong `init`.
     - `apps/api/internal/features/campaigns/promo/kind_cheapest_free_test.go`: hai ca. Nhóm All, `min_qty` 3, giỏ 30k + 20k + 10k: giảm 10000 ở đúng dòng. Giỏ 2 món: không áp.
     - `apps/web/src/features/admin-campaigns/kinds/cheapest-free.tsx`: `KindForm` dùng `ItemGroupField` và một ô số.
  3. Chạy:
     - `cd apps/api && ak host gate -- go test -race -count=1 ./internal/features/campaigns/...`
     - `cd apps/web && ak host gate -- pnpm typecheck && ak host gate -- pnpm vitest run src/features/admin-campaigns`

     Cả hai thoát 0. `TestBuiltinKindsRegistered` và `registry.test.ts` vẫn qua, vì chúng kiểm "chứa", không kiểm "đúng bằng".
  4. `git status --porcelain > "$T/after.txt"; diff "$T/before.txt" "$T/after.txt"` chỉ in đúng ba dòng thêm, đúng ba đường dẫn trên. Không có file nào trong `features/orders`, `customer-menu` hay `migrations`.
  5. Xoá ba file. Chạy lại `git status --porcelain` và so với `$T/before.txt`: giống hệt.
  6. Ghi kết quả (lệnh, output của diff) vào cuối `reports/acceptance-map.md`.
- **Verify:** bước 3 thoát 0; bước 4 đúng ba dòng; bước 5 giống hệt.

### Task 12.5: Toàn bộ gate

- **Steps:** chạy lần lượt từ gốc repo, mỗi lệnh một lần, không song song:
  1. `ak host gate -- make test`
  2. `cd apps/api && ak host gate -- make test-integration`. Lệnh này phải thực sự chạy test tích hợp. Output có "no tests to run" hoặc SKIP do thiếu `TEST_DATABASE_URL` thì tính là FAIL.
  3. `ak host gate -- make lint`
  4. `ak host gate -- make build`
  5. `ak host gate -- make size`
  6. `ak host gate -- make e2e`
  7. `grep -rnE 'buy_get|item_discount|order_discount|bundle_price' apps/api/internal/features/orders apps/web/src/features/customer-menu apps/web/src/features/customer-order apps/web/src/features/seller-orders` không in gì.
- **Verify:** mọi lệnh thoát 0; lệnh 7 không in gì. Đánh dấu các ô trong "Tiêu chí thành công" của `plan.md`.

## Đánh giá rủi ro

| Rủi ro | Ảnh hưởng | Chặn bằng |
|---|---|---|
| e2e chập chờn vì debounce báo giá | Test đỏ ngẫu nhiên | Dùng `expect(...).toBeVisible()` có chờ của Playwright, không `waitForTimeout` |
| Thử loại thứ năm để sót file | Code nháp lọt vào bản chính | Bước 12.4.5 so `git status` |
| Máy quá tải khi chạy `make e2e` | Lệnh chậm | `ak host gate` chờ; không chạy song song |

## Failure Protocol
If any Verify step does not meet its stated pass condition, STOP this phase.
Do not improvise a fix, retry blindly, or reason around the failure.
Spawn the `kongming` subagent for next-step counsel and pass:
- the phase and task id,
- what you attempted (the steps you ran),
- the exact command and its full output,
- the pass condition it failed to meet.
Apply kongming's guidance, then re-run the Verify step.
If `kongming` cannot be spawned in this environment, STOP and report the same
failure evidence to the user. Never continue by self-reasoning.
