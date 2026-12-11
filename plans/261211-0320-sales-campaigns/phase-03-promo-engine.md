---
phase: 3
title: "Engine Evaluate, điều kiện, giới hạn"
status: completed
priority: P1
effort: "0.5d"
dependencies: [2]
---

# Phase 3: Engine Evaluate, điều kiện, giới hạn

## Tổng quan

Phase này thêm template method `Engine.Evaluate`, với thứ tự cố định:

1. bật hoặc tắt, khoảng ngày, khung giờ;
2. điều kiện;
3. `Rule.Apply`;
4. `finalize`.

`finalize` giữ các bất biến tiền và cắt phần giảm để tổng còn tối thiểu `MinPayable`. Phase này cũng thêm hai điều kiện `min_subtotal`, `min_items` và hai giới hạn `total`, `daily`.

## Ràng buộc

- Gói vẫn thuần, theo Task 2.5. `now` và `loc` luôn được truyền vào, không gọi `time.Now()`.
- Số kỳ vọng lấy nguyên từ bảng.
- Unit test: `cd apps/api && ak host gate -- go test -race -count=1 ./internal/features/campaigns/promo/`.

## Tasks

### Task 3.1: `Campaign` và `Engine.Evaluate`

- **Goal:** một hàm duy nhất quyết định ưu đãi có áp được không, và giảm bao nhiêu trên từng dòng.
- **Target files:**
  - mới `apps/api/internal/features/campaigns/promo/engine.go`
  - mới `apps/api/internal/features/campaigns/promo/engine_test.go`
- **Steps:**
  1. Viết:
     ```go
     // Schedule: khung giờ trong tuần. Chỉ gán khi chiến dịch có khung giờ; nil = cả ngày.
     type Schedule interface{ Contains(t time.Time, loc *time.Location) bool }

     type Campaign struct {
         ID         uuid.UUID
         Name       string
         Active     bool
         StartsAt   *time.Time // nil = không giới hạn
         EndsAt     *time.Time // loại trừ: now < EndsAt
         Schedule   Schedule
         Rule       Rule
         Conditions []Condition
     }

     type Engine struct{ MinPayable int64 }

     const (
         HintInactive   = "Ưu đãi chưa áp dụng lúc này"
         HintNoDiscount = "Giỏ hàng chưa được giảm với ưu đãi này"
     )

     func (e Engine) Evaluate(c Campaign, cart Cart, names Names, now time.Time, loc *time.Location) Outcome
     ```
  2. Thân `Evaluate`, đúng thứ tự:
     1. Nếu `!c.Active`, hoặc `StartsAt != nil && now.Before(*StartsAt)`, hoặc `EndsAt != nil && !now.Before(*EndsAt)`, hoặc `Schedule != nil && !Schedule.Contains(now, loc)`: trả `Outcome{Hint: HintInactive}`.
     2. Với từng điều kiện theo thứ tự: nếu `ok, hint := cond.Check(cart)` cho `!ok` thì trả `Outcome{Hint: hint}`.
     3. `out := c.Rule.Apply(cart, names)`. Nếu `!out.Eligible` thì trả `out`, đảm bảo `Lines` nil và `OrderDiscount` 0.
     4. Trả `e.finalize(cart, out)`.
  3. Viết `finalize(cart Cart, out Outcome) Outcome`:
     1. Gộp `out.Lines` theo `Index`, cộng `Amount`. Cắt mỗi dòng về `[0, UnitPrice*Qty]` của dòng đó. Bỏ dòng có `Amount = 0`. Sắp theo `Index`.
     2. Cắt `OrderDiscount` về `[0, cart.Subtotal() − Σ Lines]`.
     3. `cap := max(0, cart.Subtotal() − e.MinPayable)`. Nếu `out.Discount() > cap`, lấy `excess := out.Discount() − cap` rồi:
        - trừ vào `OrderDiscount` trước, tối đa bằng chính nó;
        - phần còn lại trừ vào các dòng, đi từ `Index` lớn nhất về nhỏ nhất, mỗi dòng trừ tối đa bằng `Amount` của nó;
        - bỏ dòng về 0.
     4. Nếu `out.Discount() == 0`: trả `Outcome{Hint: HintNoDiscount}`, hoặc `Outcome{Hint: out.Hint}` nếu `out.Hint` khác rỗng.
     5. Ngược lại trả `out`, với `Eligible = true` và `Hint = ""`.
  4. Test bảng `TestEngineFinalize`. Mọi ca dùng một `Rule` giả tên `fixedRule`, trả đúng `Outcome` cho trước, và `MinPayable = 10000`.

     | # | Giỏ (giá × qty) | Rule giả trả | Kỳ vọng |
     |---|---|---|---|
     | a | 0: 12000×1 | Lines [{0, 12000}] | Eligible; Lines [{0, 2000}]; tổng sau giảm 10000 |
     | b | 0: 10000×1 | Lines [{0, 10000}] | !Eligible; Hint = HintNoDiscount |
     | c | 0: 40000×1 | OrderDiscount 50000 | Eligible; OrderDiscount 30000 |
     | d | 0: 15000×1 | Lines [{0, 0}] | !Eligible |
     | e | 0: 20000×1; 1: 5000×1 | Lines [{0, 8000}, {1, 5000}], OrderDiscount 3000 | Subtotal 25000, cap 15000, tổng giảm 16000, excess 1000 → OrderDiscount 2000; Lines giữ nguyên; Discount 15000 |
     | f | 0: 8000×1; 1: 7000×1 | Lines [{0, 3000}, {1, 4000}] | cap 5000, excess 2000 → dòng 1 còn 2000; dòng 0 giữ 3000 |
     | g | 0: 30000×1 | Lines [{0, 50000}] | cắt về 30000 rồi theo cap 20000 → Lines [{0, 20000}] |
     | h | 0: 30000×2 | Lines [{0, 10000}, {0, 5000}] | gộp → Lines [{0, 15000}] |

  5. Test `TestEngineGates`:
     - `Active=false` → `HintInactive`;
     - `now == EndsAt` → `HintInactive`;
     - `now == StartsAt` → chạy rule;
     - `Schedule` giả trả false → `HintInactive`;
     - điều kiện thứ nhất trượt → trả hint của nó và không gọi `Rule.Apply`. Rule giả đếm số lần gọi.
- **Success criteria:** hai test qua.
- **Verify:** `cd apps/api && ak host gate -- go test -race -count=1 -run 'TestEngine' ./internal/features/campaigns/promo/` thoát 0 và in `ok`.

### Task 3.2: Điều kiện `min_subtotal` và `min_items`

- **Goal:** hai điều kiện tự đăng ký và có câu gợi ý.
- **Target files:**
  - mới `apps/api/internal/features/campaigns/promo/conditions.go`
  - mới `apps/api/internal/features/campaigns/promo/conditions_test.go`
- **Steps:**
  1. JSON:
     - `{"kind":"min_subtotal","amount":200000}`, với `amount > 0`;
     - `{"kind":"min_items","count":3}`, với `count` trong khoảng 2..50.
  2. Hint, định dạng tiền như `reports.FormatVND`. Tự viết hàm `formatVND(int64) string` không export trong `promo`, cho ra dạng `10.000đ`, vì `promo` không được import `reports`:
     - `min_subtotal`: `Mua thêm <thiếu> để dùng ưu đãi`;
     - `min_items`: `Thêm <thiếu> món nữa để dùng ưu đãi`.
  3. Đăng ký trong `init()` bằng `RegisterCondition`.
  4. Test:
     - subtotal 190000 với ngưỡng 200000 → `!ok`, hint `Mua thêm 10.000đ để dùng ưu đãi`;
     - subtotal 200000 → `ok`;
     - 2 món với `count` 3 → hint `Thêm 1 món nữa để dùng ưu đãi`;
     - `amount = 0` → Validate lỗi;
     - `formatVND(1234567) == "1.234.567đ"`.
- **Verify:** `cd apps/api && ak host gate -- go test -race -count=1 -run 'TestCondition|TestFormatVND' ./internal/features/campaigns/promo/` thoát 0.

### Task 3.3: Giới hạn `total` và `daily`

- **Goal:** mô tả giới hạn lượt; đếm lượt làm ở phase 5.
- **Target files:**
  - mới `apps/api/internal/features/campaigns/promo/limits.go`
  - mới `apps/api/internal/features/campaigns/promo/limits_test.go`
- **Steps:**
  1. JSON:
     - `{"kind":"total","max":100}`: `Since` trả nil; hint `Ưu đãi đã hết lượt`.
     - `{"kind":"daily","max":1}`: `Since` trả 00:00 hôm nay theo `loc`, tính bằng `time.Date(y, m, d, 0, 0, 0, 0, loc)` của `now.In(loc)`; hint `Ưu đãi đã hết lượt hôm nay`.
     - `max` trong khoảng 1..100000.
  2. Mỗi kind xuất hiện tối đa một lần. Hàm `ValidateLimits([]Limit) error` báo lỗi khi trùng kind.
  3. Đăng ký trong `init()`.
  4. Test: với `now = 2026-12-11 00:30 Asia/Saigon`, `daily.Since` trả `2026-12-11 00:00 +07`. Lưu ý giờ UTC tương ứng là `2026-12-10 17:00Z`, nên test phải so cả ngày theo loc.
- **Verify:** `cd apps/api && ak host gate -- go test -race -count=1 -run 'TestLimit' ./internal/features/campaigns/promo/` thoát 0.

### Task 3.4: Gate phase

- **Verify:**
  - `cd apps/api && ak host gate -- go test -race -count=1 ./internal/features/campaigns/...` thoát 0;
  - lệnh `go list -deps` của Task 2.5 vẫn không in gì.

## Đánh giá rủi ro

| Rủi ro | Ảnh hưởng | Chặn bằng |
|---|---|---|
| Cắt theo `MinPayable` trừ sai thứ tự | Số trên Zalo và trên web lệch nhau giữa các lần | Thứ tự cố định, kèm ca e và f |
| Giảm 0đ vẫn "đủ điều kiện" | Đơn tiêu một lượt mà không được giảm; CHECK `orders_campaign_discount_check` lỗi 500 | Bước 4 của `finalize` cộng ca d |
| Gán `*OpenHours` nil vào `Schedule` | Interface khác nil, gây panic | Comment trên `Schedule`; phase 5 chỉ gán khi có khung giờ, kèm test |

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
