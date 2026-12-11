---
phase: 4
title: "Bốn loại ưu đãi"
status: completed
priority: P1
effort: "1d"
dependencies: [3]
---

# Phase 4: Bốn loại ưu đãi

## Tổng quan

Mỗi loại ưu đãi là một file `kind_<kind>.go` kèm một file test trong gói `promo`, và tự đăng ký trong `init()` với version 1. Đây chính là hình mẫu cho "loại thứ năm": thêm một file và một test, không sửa chỗ nào khác.

## Ràng buộc

- Mỗi loại chỉ dùng các khối `ItemGroup`, `Adjustment`, `Units` và `FillSlots`. Không viết lại cách sắp xếp hay ghép bộ.
- `Apply` không tự cắt theo `MinPayable`; `finalize` đã làm việc đó.
- Config decode bằng `DecodeStrict`, rồi gọi `Validate()` ngay trong decoder.
- Số kỳ vọng lấy nguyên từ bảng.
- Unit test: `cd apps/api && ak host gate -- go test -race -count=1 ./internal/features/campaigns/promo/`.

## Tasks

### Task 4.1: Cụm từ mô tả cách giảm

- **Goal:** câu gợi ý của các loại dùng chung một cách nói về phần giảm.
- **Target files:** `apps/api/internal/features/campaigns/promo/blocks.go`, `blocks_test.go`
- **Steps:**
  1. Thêm `func (a Adjustment) Phrase() string`:
     - `free` → `miễn phí`;
     - `percent` → `giảm <v>%`;
     - `amount` → `giảm <formatVND(v)>`;
     - `fixed_price` → `đồng giá <formatVND(v)>`.
  2. Test bốn ca, ví dụ `Adjustment{Type: "fixed_price", Value: 20000}.Phrase() == "đồng giá 20.000đ"`.
- **Verify:** `cd apps/api && ak host gate -- go test -race -count=1 -run TestAdjustmentPhrase ./internal/features/campaigns/promo/` thoát 0.

### Task 4.2: `buy_get`

- **Goal:** mua N món nhóm A, được M món nhóm B với cách giảm cho trước; có thể lặp.
- **Target files:**
  - mới `apps/api/internal/features/campaigns/promo/kind_buy_get.go`
  - mới `apps/api/internal/features/campaigns/promo/kind_buy_get_test.go`
- **Steps:**
  1. Config v1:
     ```go
     type buyGetV1 struct {
         Buy        Slot       `json:"buy"`
         Get        Slot       `json:"get"`
         Adjustment Adjustment `json:"adjustment"`
         Repeat     bool       `json:"repeat"`
     }
     ```
     Validate:
     - `Buy.Qty` và `Get.Qty` trong 1..10;
     - hai nhóm hợp lệ, field `config.buy.group` và `config.get.group`;
     - Adjustment hợp lệ, field `config.adjustment`.
  2. `Apply`:
     1. `sets := FillSlots(cart, []Slot{Buy, Get}, n)`, với `n = 1` khi `!Repeat`, ngược lại `n = 0`.
     2. Nếu không có bộ nào: trả `Outcome{Hint: "Mua <Buy.Qty> <Buy.Group.Label>, được <Get.Qty> <Get.Group.Label> <Adjustment.Phrase>"}`.
     3. Ngược lại: với mỗi đơn vị `u` trong `sets[i][1]`, cộng `Adjustment.Discount(u.Price)` vào dòng `u.Line`. Trả `Outcome{Eligible: true, Lines: …}`.
  3. `Refs`: gộp Refs của hai nhóm.
  4. Trong `init()`: `RegisterRule("buy_get", 1, decodeBuyGetV1)`.
  5. Test bảng `TestBuyGet`. Gọi qua `Engine{MinPayable: 10000}.Evaluate` với `Campaign{Active: true, Rule: r}`, để kiểm cả `finalize`. `T` là danh mục trà, `W` là nước, `F` là cơm.

     | # | Config | Giỏ | Kỳ vọng |
     |---|---|---|---|
     | 1 | buy T×2, get T×1, free, repeat | 0: 30000×3 T | Discount 30000; Lines [{0, 30000}] |
     | 1b | như 1 | 0: 30000×3 T; 1: 10000×1 T | Discount 30000; Lines [{0, 30000}]; khách trả 70000 |
     | 2 | như 1 | 0: 30000×2 T; 1: 30000×1 T | Lines [{1, 30000}] |
     | 2b | như 1 | 0: 30000×6 T | Discount 60000 |
     | 2c | như 1 nhưng `repeat: false` | 0: 30000×6 T | Discount 30000 |
     | 3 | buy All×1, get W×1, fixed_price 20000, không lặp | 0: 30000×1 F; 1: 40000×1 W | Lines [{1, 20000}] |
     | 3b | như 3 | 0: 40000×1 W | !Eligible; Hint không rỗng và chứa `đồng giá 20.000đ` |

  6. Test decode: thiếu `get` báo lỗi field `config.get.qty`; trường lạ `"selection"` báo lỗi.
- **Verify:** `cd apps/api && ak host gate -- go test -race -count=1 -run 'TestBuyGet' ./internal/features/campaigns/promo/` thoát 0 và in `ok`.

### Task 4.3: `item_discount`

- **Goal:** giảm theo cách cho trước trên các món thuộc nhóm, tối đa `max_qty` đơn vị.
- **Target files:**
  - mới `apps/api/internal/features/campaigns/promo/kind_item_discount.go`
  - mới `apps/api/internal/features/campaigns/promo/kind_item_discount_test.go`
- **Steps:**
  1. Config v1:
     ```go
     type itemDiscountV1 struct {
         Group      ItemGroup  `json:"group"`
         Adjustment Adjustment `json:"adjustment"`
         MaxQty     int        `json:"max_qty,omitempty"` // 0 = không giới hạn; tối đa 50
     }
     ```
  2. `Apply`:
     1. `units := Units(cart, Group.Match)`.
     2. Nếu `MaxQty > 0`, giữ `units[:min(MaxQty, len)]`. Đây là các món **đắt nhất**, đã sắp sẵn.
     3. Nếu rỗng: trả hint `Thêm <Group.Label> vào giỏ để được <Phrase>`.
     4. Ngược lại: cộng `Adjustment.Discount(u.Price)` vào dòng `u.Line` cho từng đơn vị.
  3. Đăng ký `item_discount` version 1.
  4. Test `TestItemDiscount`, gọi qua Engine:

     | # | Config | Giỏ | Kỳ vọng |
     |---|---|---|---|
     | a | W, percent 20 | 0: 35000×1 W; 1: 25000×1 W; 2: 30000×1 F | Lines [{0, 7000}, {1, 5000}] |
     | b | W, percent 20, max_qty 1 | như a | Lines [{0, 7000}] |
     | c | W, free | 0: 12000×1 W | Lines [{0, 2000}] |
     | d | W, free | 0: 10000×1 W | !Eligible |
     | e | W, fixed_price 20000 | 0: 15000×1 W | !Eligible |
     | f | W, percent 20 | 0: 30000×1 F | !Eligible; Hint chứa `giảm 20%` |
- **Verify:** `cd apps/api && ak host gate -- go test -race -count=1 -run 'TestItemDiscount' ./internal/features/campaigns/promo/` thoát 0.

### Task 4.4: `order_discount`

- **Goal:** giảm trên cả đơn, theo phần trăm có trần hoặc theo số tiền cố định.
- **Target files:**
  - mới `apps/api/internal/features/campaigns/promo/kind_order_discount.go`
  - mới `apps/api/internal/features/campaigns/promo/kind_order_discount_test.go`
- **Steps:**
  1. Config v1:
     ```go
     type orderDiscountV1 struct {
         Type      string `json:"type"`                 // percent | amount
         Value     int64  `json:"value"`
         MaxAmount int64  `json:"max_amount,omitempty"` // chỉ cho percent; 0 = không trần
     }
     ```
     Validate:
     - `percent` thì Value trong 1..100;
     - `amount` thì Value > 0 và `MaxAmount` phải bằng 0.
  2. `Apply`:
     - `percent`: `d = Subtotal*Value/100`; nếu `MaxAmount > 0` thì `d = min(d, MaxAmount)`.
     - `amount`: `d = Value`.
     - Trả `Outcome{Eligible: true, OrderDiscount: d}`. Không có `Lines`.
  3. Đăng ký `order_discount` version 1.
  4. Test `TestOrderDiscount`, gọi qua Engine. Campaign có điều kiện `min_subtotal 200000` khi ghi rõ.

     | # | Config | Điều kiện | Subtotal | Kỳ vọng |
     |---|---|---|---|---|
     | a | percent 10, max 30000 | min_subtotal 200000 | 190000 | !Eligible; Hint `Mua thêm 10.000đ để dùng ưu đãi` |
     | b | như a | như a | 400000 | OrderDiscount 30000 |
     | c | như a | như a | 200000 | OrderDiscount 20000 |
     | d | amount 50000 | không | 40000 | OrderDiscount 30000 |
- **Verify:** `cd apps/api && ak host gate -- go test -race -count=1 -run 'TestOrderDiscount' ./internal/features/campaigns/promo/` thoát 0.

### Task 4.5: `bundle_price`

- **Goal:** combo nhiều ô với giá trọn gói. Chỉ áp khi rẻ hơn giá lẻ; có thể lặp.
- **Target files:**
  - mới `apps/api/internal/features/campaigns/promo/kind_bundle_price.go`
  - mới `apps/api/internal/features/campaigns/promo/kind_bundle_price_test.go`
- **Steps:**
  1. Config v1:
     ```go
     type bundlePriceV1 struct {
         Slots  []Slot `json:"slots"`  // 2..5 ô, Qty mỗi ô 1..5
         Price  int64  `json:"price"`  // > 0
         Repeat bool   `json:"repeat"`
     }
     ```
  2. `Apply`:
     1. `sets := FillSlots(cart, Slots, n)`, với `n = 1` khi không lặp, ngược lại `n = 0`.
     2. Duyệt từng bộ theo thứ tự trả về:
        1. Trải phẳng đơn vị theo thứ tự ô rồi thứ tự trong ô thành `us`.
        2. `sum := Σ us[i].Price`. Nếu `sum <= Price` thì dừng, không xét bộ sau.
        3. `D := sum − Price`; `d[i] := D*us[i].Price/sum` (chia nguyên).
        4. `r := D − Σ d[i]`. Đi `i` từ cuối `us` về đầu: `add := min(r, us[i].Price − d[i])`; `d[i] += add`; `r -= add`.
        5. Cộng `d[i]` vào dòng `us[i].Line`.
     3. Nếu không bộ nào áp: trả hint `Chọn <label ô 1> + <label ô 2> … để mua combo <formatVND(Price)>`. Nối các ô bằng ` + `; ô có Qty > 1 thì ghi `<Qty> <label>`.
  3. Đăng ký `bundle_price` version 1.
  4. Test `TestBundlePrice`, gọi qua Engine:

     | # | Config | Giỏ | Kỳ vọng |
     |---|---|---|---|
     | 4 | [F×1, W×1], 45000, lặp | 0: 35000×1 F; 1: 20000×1 F; 2: 25000×1 W; 3: 15000×1 W | Lines [{0, 8750}, {2, 6250}]; Discount 15000 (bộ thứ hai 35000 ≤ 45000 nên không áp) |
     | 4b | [T×3], 25000 | 0: 10000×3 T | Lines [{0, 5000}] (1666 + 1666 + 1668) |
     | 4c | [F×1, W×1], 45000 | 0: 35000×1 F; 1: 25000×1 W | Lines [{0, 8750}, {1, 6250}] |
     | 4d | [F×1, W×1], 45000 | 0: 20000×1 F; 1: 15000×1 W | !Eligible; Hint chứa `combo 45.000đ` |

     Ca 4b phải khẳng định thêm bằng một test nội bộ, gọi thẳng hàm chia, rằng mảng `d` là `[1666, 1666, 1668]`.
- **Verify:** `cd apps/api && ak host gate -- go test -race -count=1 -run 'TestBundlePrice' ./internal/features/campaigns/promo/` thoát 0.

### Task 4.6: Test các loại có sẵn

- **Goal:** khẳng định bốn loại đã đăng ký mà không khoá cứng con số 4.
- **Target files:** `apps/api/internal/features/campaigns/promo/registry_test.go`
- **Steps:**
  1. Thêm `TestBuiltinKindsRegistered`. Với mỗi kind trong `[]string{"buy_get","item_discount","order_discount","bundle_price"}`, `CurrentVersion(kind)` phải trả `(1, true)`.
  2. **Không** khẳng định `len(RuleKinds()) == 4`.
- **Verify:** `cd apps/api && ak host gate -- go test -race -count=1 ./internal/features/campaigns/promo/` thoát 0. Lệnh `go list -deps` của Task 2.5 vẫn không in gì.

## Extension trace: loại thứ năm

- **Hợp đồng giữ nguyên:** `Rule`, `RegisterRule`, `Outcome`, `Engine.Evaluate`, cột `campaigns.kind/config_version/config`, `orders.CampaignSnapshot`, API `/quote` và form chung ở web.
- **Phần phải đổi:**
  - `promo/kind_<x>.go` cùng `kind_<x>_test.go`;
  - một file form `apps/web/src/features/admin-campaigns/kinds/<x>.tsx`, phase 11.
- **Bằng chứng:** phase 12 thử loại `cheapest_free` (món rẻ nhất trong giỏ miễn phí khi có ≥ N món) trên nhánh nháp. Sau đó `git diff --stat master` phải chỉ có ba file đó.

## Đánh giá rủi ro

| Rủi ro | Ảnh hưởng | Chặn bằng |
|---|---|---|
| `item_discount` có `max_qty` giảm món đắt nhất, trái với kỳ vọng của người bán | Người bán thấy giảm nhiều hơn dự tính | Câu hỏi mở 1; đổi hướng chỉ cần sửa bước 2 của Task 4.3 |
| Chia combo bị lệch 1đ | Writer từ chối: `Σ line ≠ discount_total` | Bước 4 phát phần dư; ca 4b |

## Câu hỏi còn mở

Không còn. Người dùng chốt ngày 2026-12-11: `max_qty` giảm cho các món **đắt nhất**, đúng như các ca test trên.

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
