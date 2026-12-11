---
phase: 8
title: "Endpoint báo giá"
status: completed
priority: P1
effort: "0.5d"
dependencies: [7]
---

# Phase 8: Endpoint báo giá

## Tổng quan

`POST /api/t/{token}/quote` nhận giỏ hàng và trả, cho mỗi ưu đãi đang bật của quán, ba thứ: có áp được không, giảm bao nhiêu và câu gợi ý. Endpoint này đi đúng đường của đặt đơn (`MergeLines`, rồi `evaluateCampaign`, rồi `applyOutcome`) nhưng không khoá và không ghi gì. Vì thế tổng báo giá luôn bằng tổng khi đặt, trừ khi dữ liệu đổi giữa hai lần gọi; khi đó đặt đơn trả 409 `total_changed`.

## Ràng buộc

- Không có `FOR UPDATE` và không ghi DB.
- Rate limit riêng (60 mỗi client, 600 mỗi IP mỗi phút), không dùng chung limiter với POST đơn.
- `orders` vẫn không chứa tên loại ưu đãi (gate grep như phase 7).
- Lệnh tích hợp chung như ở phase 1.

## Tasks

### Task 8.1: `Service.Quote`

- **Goal:** báo giá dùng chung hàm với đặt đơn.
- **Target files:**
  - `apps/api/internal/features/orders/campaign.go`
  - `apps/api/internal/features/orders/dto.go`
- **Steps:**
  1. DTO:
     ```go
     type QuoteReq struct {
         Items []ItemReq `json:"items"` // cùng kiểu phần tử với CreateReq.Items
     }
     type QuoteLine struct {
         Index    int   `json:"index"`
         Discount int64 `json:"discount"`
     }
     type QuoteOffer struct {
         ID          uuid.UUID   `json:"id"`
         Name        string      `json:"name"`
         Description string      `json:"description"`
         Eligible    bool        `json:"eligible"`
         Reason      string      `json:"reason,omitempty"`
         Hint        string      `json:"hint,omitempty"`
         Discount    int64       `json:"discount"`
         Total       int64       `json:"total"`
         Lines       []QuoteLine `json:"lines"`
     }
     type QuoteView struct {
         Subtotal int64        `json:"subtotal"`
         Offers   []QuoteOffer `json:"offers"`
     }
     ```
     Kiểm tên kiểu phần tử thật của `CreateReq.Items` trong `dto.go` và dùng đúng kiểu đó. `Lines` và `Offers` luôn khởi tạo bằng `make(…, 0)`.
  2. `func (s *Service) Quote(ctx context.Context, token string, req QuoteReq) (QuoteView, error)`, chạy trên `s.db.WithContext(ctx)` và không mở transaction ghi:
     1. Nạp QR, kiểm bàn còn hoạt động, nạp bàn, dựng catalog và gọi `MergeLines`, đúng như `Create` (dòng 113–138). Nếu cần, tách phần dựng catalog thành hàm riêng `catalogOf(table)` và cho `Create` gọi lại. Không chép đoạn code.
     2. `now := s.clock.Now()`.
     3. `list, err := campaigns.ForPartner(ctx, tx, table.Partner.ID)`.
     4. Với từng `c`: `res, err := s.evaluateCampaign(ctx, tx, &c, table.Partner.ID, items, now)`, rồi `_, _, discount := applyOutcome(items, res.Outcome)`. Dựng `QuoteOffer`:
        - `Eligible = res.Reason == ""`;
        - `Total = subtotal - discount`;
        - `Lines` từ `res.Outcome.Lines`.
     5. Không gọi `OrderingGate`: quán đóng vẫn báo giá được, vì nút đặt đã bị khoá ở nơi khác.
  3. Đơn rỗng: trả lỗi giống `MergeLines` trả cho POST đơn. Web không gọi báo giá khi giỏ rỗng.
- **Verify:** `cd apps/api && ak host gate -- go build ./...` thoát 0.

### Task 8.2: Handler, route và rate limit

- **Goal:** endpoint có limiter riêng.
- **Target files:**
  - `apps/api/internal/features/orders/handler.go`
  - `apps/api/internal/app/router.go`
- **Steps:**
  1. Trong `handler.go`, sau `RegisterCustomer`:
     ```go
     // RegisterQuote gắn báo giá ưu đãi; limits riêng với POST đơn vì web gọi lại mỗi lần đổi giỏ.
     func (h *Handler) RegisterQuote(g *gin.RouterGroup, limits ...gin.HandlerFunc) {
         g.POST("/t/:token/quote", append(limits, h.quote)...)
     }
     ```
     `h.quote` bind JSON (lỗi thì trả cùng lỗi bind như `h.create`), gọi `Quote` và trả `200` qua `httpx` theo mẫu `h.create`.
  2. Trong `router.go`, ngay sau dòng `ordersH.RegisterCustomer(customer, …)`:
     ```go
     ordersH.RegisterQuote(customer, middleware.RateLimit(middleware.NewLimiter(60), middleware.ByClientID), middleware.RateLimit(middleware.NewLimiter(600), middleware.ByIP))
     ```
     Viết đúng tiền tố gói như dòng `RegisterCustomer` đang dùng.
- **Verify:** `cd apps/api && ak host gate -- go build ./...` thoát 0.

### Task 8.3: Test tích hợp

- **Goal:** chứng minh báo giá khớp đặt đơn và limiter tách riêng.
- **Target files:** `apps/api/internal/app/campaigns_integration_test.go`
- **Steps:** viết `TestQuoteMatchesOrder` với `h.fixture()`. Tạo ba chiến dịch cho quán:
  - A: `buy_get` mua 2 Trà đá tặng 1, `repeat: true`;
  - B: `order_discount` `amount 5000` với `min_subtotal 200000`;
  - C: `order_discount` `percent 10` có `schedule` không chứa giờ hiện tại của `h.Clock`.

  Các bước:
  1. POST quote với 3 Trà đá. `subtotal` 45000.
     - A: `eligible` true, `discount` 15000, `total` 30000, `lines` `[{"index":0,"discount":15000}]`.
     - B: `eligible` false, `reason` `not_eligible`, `hint` bắt đầu bằng `Mua thêm`.
     - C: `reason` `inactive`.
  2. POST đơn với `campaign_id` A và `expected_total` bằng `total` của A trong báo giá: 201. `total` trong body bằng 30000.
  3. Kiểm DB không đổi do báo giá: số dòng `orders` trước và sau một lần báo giá bằng nhau.
  4. Gọi báo giá 15 lần liên tiếp bằng cùng client, rồi đặt đơn thường (không ưu đãi): 201. Điều này chứng minh báo giá không ăn hạn mức 10 lượt mỗi phút của POST đơn.
  5. Báo giá với `product_id` lạ: cùng status và `code` lỗi như POST đơn trả cho món lạ (thực tế 409 `PRODUCT_UNAVAILABLE`).
- **Verify:**
  - Chạy lệnh tích hợp chung với `<REGEX>`=`TestQuoteMatchesOrder`, `<PKG>`=`./internal/app/`. Thoát 0 và in `ok`.
  - `grep -rnE 'buy_get|item_discount|order_discount|bundle_price' apps/api/internal/features/orders` không in gì.

## Đánh giá rủi ro

| Rủi ro | Ảnh hưởng | Chặn bằng |
|---|---|---|
| Báo giá và đặt đơn tính khác nhau | Khách thấy một số, bị tính số khác | Cùng `evaluateCampaign` và `applyOutcome`; `expected_total` chặn ở bước đặt |
| Bị gọi dồn mỗi lần đổi giỏ | Tải DB | Debounce 300 ms ở web (phase 10) và limiter riêng |
| Chép đoạn dựng catalog | Hai bản lệch nhau theo thời gian | Bước 2.1: tách hàm dùng chung |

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
