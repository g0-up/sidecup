---
phase: 7
title: "Đặt đơn kèm ưu đãi"
status: completed
priority: P1
effort: "1d"
dependencies: [6]
---

# Phase 7: Đặt đơn kèm ưu đãi

## Tổng quan

`POST /api/t/{token}/orders` nhận thêm `campaign_id` và `expected_total`. Mọi bước sau chạy trong transaction có sẵn của `orders.Service.Create`, ngay sau `MergeLines`:

1. Khoá dòng chiến dịch.
2. Tra lại `idempotency_key`.
3. Kiểm quán.
4. Dựng giỏ.
5. Gọi `campaigns.Evaluator.Evaluate`; hàm này tự đếm lượt.
6. So `expected_total`.
7. Ghi đơn kèm phần giảm và snapshot.

Mọi trường hợp không áp được đều trả 409 `CAMPAIGN_UNAVAILABLE`, kèm `reason` và `hint`.

## Ràng buộc

- `orders` không được chứa tên loại ưu đãi. Gate: `grep -rnE 'buy_get|item_discount|order_discount|bundle_price' apps/api/internal/features/orders` không in gì.
- Câu khoá (`campaigns.GetForUpdate`), câu tra idempotency và câu đếm lượt (bên trong `Evaluate`) phải là ba câu SQL riêng, chạy đúng thứ tự trên. Không gộp.
- Giữ nguyên kiểm idempotency sớm (`service.go:105-112`) và nhánh ON CONFLICT (`service.go:151-162`).
- Đơn không có `campaign_id` phải chạy như cũ và bỏ qua `expected_total`.
- Lệnh tích hợp chung như ở phase 1.

## Tasks

### Task 7.1: Request, lỗi và evaluator trong service

- **Goal:** `orders` có đủ kiểu và lỗi để xử lý ưu đãi.
- **Target files:**
  - `apps/api/internal/features/orders/dto.go` (`CreateReq`)
  - `apps/api/internal/features/orders/service.go` (`Service`, `NewService`)
  - mới `apps/api/internal/features/orders/campaign.go`
- **Steps:**
  1. `CreateReq` thêm:
     - `CampaignID *uuid.UUID \`json:"campaign_id"\``
     - `ExpectedTotal *int64 \`json:"expected_total"\``
  2. Trong `campaign.go`:
     ```go
     const ReasonTotalChanged = "total_changed"

     // errCampaignUnavailable: 409 kèm lý do máy đọc được và câu gợi ý cho khách.
     func errCampaignUnavailable(reason, hint string) error {
         return apperr.Conflict("CAMPAIGN_UNAVAILABLE", "Ưu đãi không còn áp dụng cho đơn này").
             With("reason", reason).With("hint", hint)
     }
     ```
  3. `Service` thêm trường `campaigns campaigns.Evaluator`. `NewService` gán `campaigns.Evaluator{Engine: promo.Engine{MinPayable: MinPayableWithCampaign}}`. Không đổi chữ ký `NewService`.
  4. Trong `Create`, trước `db.WithTx`, ở chỗ đang kiểm `phone` (khoảng dòng 82): nếu `req.CampaignID != nil && req.ExpectedTotal == nil` thì trả `apperr.Field("expected_total", "Thiếu tổng tiền dự kiến")`.
- **Verify:** `cd apps/api && ak host gate -- go build ./...` thoát 0.

### Task 7.2: Hàm dùng chung `evaluateCampaign` và `applyOutcome`

- **Goal:** đặt đơn (task này) và báo giá (phase 8) dùng chung đúng một đường.
- **Target files:**
  - `apps/api/internal/features/orders/campaign.go`
  - mới `apps/api/internal/features/orders/campaign_test.go`
- **Steps:**
  1. Viết:
     ```go
     // cartOf dựng giỏ cho engine từ các dòng đã gộp; Index là vị trí dòng trong đơn.
     func cartOf(ctx context.Context, tx *gorm.DB, items OrderItems) (promo.Cart, error)
     ```
     Gọi `menu.CategoryIDsOf` với các `ProductID`, rồi tạo `promo.Line{Index: i, ProductID, CategoryIDs, UnitPrice, Qty}`.
  2. Viết:
     ```go
     // evaluateCampaign không khoá và không so expected_total; c == nil nghĩa là không tìm thấy.
     func (s *Service) evaluateCampaign(ctx context.Context, tx *gorm.DB, c *campaigns.Campaign, partnerID uuid.UUID,
         items OrderItems, now time.Time) (campaigns.Result, error)
     ```
     1. Nếu `c == nil`: trả `campaigns.Result{Outcome: promo.Outcome{Hint: promo.HintInactive}, Reason: campaigns.ReasonInactive}`.
     2. Nếu `campaigns.HasPartner(ctx, tx, c.ID, partnerID)` trả false: trả kết quả như bước 1.
     3. Gọi `cartOf`, rồi `s.campaigns.Evaluate(ctx, tx, *c, cart, now, s.clock.Location())`.
  3. Viết hàm thuần:
     ```go
     // applyOutcome trả bản sao items có Discount từng dòng, cùng phần giảm cấp đơn và tổng giảm.
     func applyOutcome(items OrderItems, out promo.Outcome) (OrderItems, int64, int64)
     ```
     Hàm copy slice, rồi với mỗi `LineDiscount{Index, Amount}` gán `copy[Index].Discount = Amount`. Trả `(copy, out.OrderDiscount, out.Discount())`.
  4. Unit test `TestApplyOutcome`:
     - đầu vào: hai dòng, `Outcome{Eligible: true, Lines: [{1, 5000}], OrderDiscount: 2000}`;
     - kỳ vọng: dòng 0 `Discount` 0, dòng 1 `Discount` 5000; trả `(…, 2000, 7000)`;
     - items gốc không đổi.
- **Verify:** `cd apps/api && ak host gate -- go test -race -count=1 -run TestApplyOutcome ./internal/features/orders/` thoát 0.

### Task 7.3: Nhánh ưu đãi trong `Create`

- **Goal:** đơn có ưu đãi được ghi đúng tiền; mọi lỗi trả 409 kèm lý do.
- **Target files:** `apps/api/internal/features/orders/service.go` (`Create`)
- **Steps:** ngay sau `items, total, err := MergeLines(...)` (dòng 138), thêm:
  ```go
  o := &Order{ /* các trường như hiện có ở dòng 143-146 */ Subtotal: total, Total: total }
  if req.CampaignID != nil {
      c, err := campaigns.GetForUpdate(ctx, tx, *req.CampaignID) // câu 1: khoá
      if err != nil { return err }
      // câu 2: request song song cùng key có thể đã commit trong lúc chờ khoá
      existing, err := s.repo.ByIdempotencyKey(ctx, tx, idemKey)
      if err != nil { return err }
      if existing != nil { order, err = sameClient(existing, clientID); return err }
      res, err := s.evaluateCampaign(ctx, tx, c, table.Partner.ID, items, now) // câu 3: đếm lượt ở trong
      if err != nil { return err }
      if res.Reason != "" { return errCampaignUnavailable(res.Reason, res.Outcome.Hint) }
      lines, orderDiscount, discount := applyOutcome(items, res.Outcome)
      if total-discount != *req.ExpectedTotal {
          return errCampaignUnavailable(ReasonTotalChanged, "Giá vừa thay đổi, vui lòng xem lại giỏ hàng")
      }
      o.Items, o.OrderDiscount, o.DiscountTotal, o.Total = lines, orderDiscount, discount, total-discount
      o.CampaignID = &c.ID
      o.CampaignSnapshot = &CampaignSnapshot{ID: c.ID, Name: c.Name, Kind: c.Kind, ConfigVersion: c.ConfigVersion,
          Config: json.RawMessage(c.Config), Conditions: json.RawMessage(c.Conditions), Limits: json.RawMessage(c.Limits)}
  }
  inserted, ok, err := s.writer.Insert(ctx, tx, o)
  ```
  Biến `order` đã có sẵn ở dòng 93–96; gán vào nó, không khai báo lại bằng `:=`. Dùng đúng tên biến `now` và `items` đã có.
- **Success criteria:** đơn thường không đổi hành vi; đơn ưu đãi đúng tiền.
- **Verify:**
  - `cd apps/api && ak host gate -- go build ./...` thoát 0.
  - Chạy lệnh tích hợp chung với `<REGEX>`=`TestOrder|TestCustomer`, `<PKG>`=`./internal/app/`. Thoát 0; các test đơn hiện có vẫn qua.
  - `grep -rnE 'buy_get|item_discount|order_discount|bundle_price' apps/api/internal/features/orders` không in gì.

### Task 7.4: Test tích hợp nghiệp vụ

- **Goal:** chứng minh tiêu chí nghiệm thu 1, 6 và phần tiền của 7 qua HTTP thật, kể cả khi chạy đồng thời.
- **Target files:** `apps/api/internal/app/campaigns_integration_test.go`
- **Steps:** dùng `h.fixture()`: Trà đá 15.000đ, Nước suối 10.000đ, quán mở cả ngày. Thêm helper trong file test: `createCampaign(h, body) uuid.UUID`, gọi seller POST và gán quán `f.PartnerID`. Gửi đơn bằng `c.do(http.MethodPost, "/api/t/"+f.Token+"/orders", body, map[string]string{"Idempotency-Key": key})`.
  1. `TestOrderWithBuyGetCampaign`, chiến dịch "mua 2 tặng 1" với `buy`/`get` cùng nhóm `product_ids [Tea]`, `free`, `repeat: true`:
     1. 3 Trà đá, `campaign_id`, `expected_total: 30000`: 201; body có `total` 30000. Trong DB: `subtotal` 45000, `discount_total` 15000, `items->0->>'discount' = '15000'`, `campaign_snapshot->>'name'` đúng tên.
     2. Như trên với `expected_total: 45000`: 409, `code` `CAMPAIGN_UNAVAILABLE`, `reason` `total_changed`.
     3. Có `campaign_id` mà thiếu `expected_total`: 422 (lỗi field, theo mẫu `apperr.Field`).
     4. 2 Trà đá: 409 với `reason` `not_eligible`; `hint` khác rỗng.
     5. Gỡ quán khỏi chiến dịch (PUT với `partner_ids` của một quán khác do test seed bằng `testdb.SeedPartner`): 409 với `reason` `inactive`.
     6. Đơn không có `campaign_id` mà vẫn gửi `expected_total: 1`: 201, `total` bằng giá gốc.
  2. `TestCampaignDailyLimitAndCancelRefund`, chiến dịch `order_discount` `amount 5000`, `limits [{"kind":"daily","max":1}]`:
     1. Đơn A, 2 Trà đá, `expected_total: 25000`: 201.
     2. Đơn B giống hệt, key khác: 409 `limit_reached`, `hint` `Ưu đãi đã hết lượt hôm nay`.
     3. Khách huỷ đơn A (`POST /api/orders/{id}/cancel`, client cùng `X-Client-Id`). Đơn C: 201.
     4. `h.Clock.Advance(24*time.Hour)`. Đơn D: 201.
  3. `TestCampaignLastUseRace`, chiến dịch như trên nhưng `limits [{"kind":"total","max":1}]`:
     1. Hai goroutine dùng hai key khác nhau, cùng đi qua một `sync.WaitGroup` làm cổng xuất phát, rồi POST cùng lúc.
     2. Kỳ vọng đúng một 201 và một 409 `limit_reached`.
     3. `SELECT count(*) FROM orders WHERE campaign_id = ?` ra 1.
     4. Lặp cả bài 5 lần, mỗi lần một chiến dịch mới.
  4. `TestCampaignSameKeyRace`: hai goroutine cùng một key, cùng client, POST cùng lúc. Cả hai nhận cùng `id`; DB có đúng 1 đơn.
  5. `TestCampaignCommissionAfterDiscount`: đơn ở bước 1.1. Người bán chuyển `accepted → delivering → paid`, theo mẫu `orders_integration_test.go`. Kỳ vọng `commission_amount` của đơn bằng `orders.Commission(30000, rate)`, với `rate` là tỷ lệ của quán seed; dùng đúng hàm `Commission` có sẵn.
- **Verify:** chạy lệnh tích hợp chung với `<REGEX>`=`TestOrderWithBuyGetCampaign|TestCampaignDailyLimitAndCancelRefund|TestCampaignLastUseRace|TestCampaignSameKeyRace|TestCampaignCommissionAfterDiscount`, `<PKG>`=`./internal/app/`. Thoát 0 và in `ok`. Chạy thêm một lần với `-count=3` thay cho `-count=1` để bắt lỗi tranh chấp; vẫn phải thoát 0.

## Đánh giá rủi ro

| Rủi ro | Ảnh hưởng | Chặn bằng |
|---|---|---|
| Gộp câu đếm vào câu khoá | Đếm thiếu dưới READ COMMITTED, vượt giới hạn | Ràng buộc ba câu riêng; test race lặp 5 lần × 3 |
| Bỏ tra lại idempotency sau khoá | Hai đơn cùng key cùng tiêu lượt; lượt thứ hai trả 409 thay vì đơn cũ | Bước 2 trong code mẫu; `TestCampaignSameKeyRace` |
| Executor khai báo lại `order` bằng `:=` | Trả view rỗng | Ghi chú cuối Task 7.3 |
| Deadlock | Mỗi đơn khoá đúng một dòng chiến dịch, không khoá ngược | Không cần thêm |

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
