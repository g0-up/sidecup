---
phase: 2
title: "Khối dựng engine promo"
status: completed
priority: P1
effort: "1d"
dependencies: [1]
---

# Phase 2: Khối dựng engine promo

## Tổng quan

Phase này tạo gói thuần `apps/api/internal/features/campaigns/promo`. Gói gồm: kiểu giỏ hàng, interface quy tắc, registry, nhóm món (`ItemGroup`), cách giảm (`Adjustment`), hàm trải đơn vị (`Units`) và hàm ghép bộ (`FillSlots`). Gói chưa có loại ưu đãi nào và chưa có `Evaluate`.

## Ràng buộc

- Gói `promo` chỉ được import thư viện chuẩn và `github.com/google/uuid`. Không import `gorm`, `orders`, `partners` hay `platform/*`.
- Tiền là `int64` đồng. Không dùng float ở bất kỳ đâu.
- Số kỳ vọng trong test lấy nguyên từ bảng của phase này. Không tự tính lại từ code vừa viết.
- Unit test: `cd apps/api && ak host gate -- go test -race -count=1 ./internal/features/campaigns/promo/`.

## Tasks

### Task 2.1: Kiểu giỏ, kết quả, interface quy tắc

- **Goal:** có các kiểu chung mà mọi loại ưu đãi dùng.
- **Target files:** mới `apps/api/internal/features/campaigns/promo/types.go`
- **Steps:** viết đúng các khai báo sau, kèm comment tiếng Việt cho từng kiểu.
  ```go
  package promo

  // Line là một dòng giỏ đã gộp. Index là vị trí trong đơn; LineDiscount trỏ về Index.
  type Line struct {
      Index       int
      ProductID   uuid.UUID
      CategoryIDs []uuid.UUID
      UnitPrice   int64
      Qty         int
  }
  type Cart struct{ Lines []Line }
  func (c Cart) Subtotal() int64 // Σ UnitPrice*Qty
  func (c Cart) Items() int      // Σ Qty

  // Names cho câu gợi ý: tên món, tên danh mục mà quy tắc tham chiếu.
  type Names struct {
      Products   map[uuid.UUID]string
      Categories map[uuid.UUID]string
  }
  type Refs struct{ ProductIDs, CategoryIDs []uuid.UUID }
  func (r Refs) Merge(o Refs) Refs // nối, bỏ trùng, giữ thứ tự xuất hiện đầu

  type LineDiscount struct {
      Index  int
      Amount int64
  }
  type Outcome struct {
      Eligible      bool
      Lines         []LineDiscount // sắp theo Index tăng dần, không có Amount = 0
      OrderDiscount int64
      Hint          string         // câu tiếng Việt cho khách khi chưa đủ điều kiện
  }
  func (o Outcome) Discount() int64 // Σ Lines[i].Amount + OrderDiscount

  // Rule là cấu hình đã decode của một loại ưu đãi.
  type Rule interface {
      Validate() error
      Refs() Refs
      Apply(cart Cart, names Names) Outcome
  }
  type Condition interface {
      Validate() error
      Refs() Refs
      Check(cart Cart) (ok bool, hint string)
  }
  // Limit chỉ mô tả giới hạn; việc đếm lượt nằm ở gói campaigns.
  type Limit interface {
      Validate() error
      Max() int64
      // Since trả mốc bắt đầu đếm; nil nghĩa là đếm từ trước tới nay.
      Since(now time.Time, loc *time.Location) *time.Time
      Hint() string
  }
  ```
- **Success criteria:** gói build được.
- **Verify:** `cd apps/api && ak host gate -- go build ./internal/features/campaigns/promo/` thoát 0.

### Task 2.2: Registry có phiên bản và decode chặt

- **Goal:** loại ưu đãi, điều kiện và giới hạn tự đăng ký trong `init()`. Decode từ chối trường lạ.
- **Target files:**
  - mới `apps/api/internal/features/campaigns/promo/registry.go`
  - mới `apps/api/internal/features/campaigns/promo/registry_test.go`
- **Steps:**
  1. Viết:
     ```go
     type RuleDecoder func(raw json.RawMessage) (Rule, error)
     func RegisterRule(kind string, version int, dec RuleDecoder) // panic nếu trùng (kind, version) hoặc version < 1
     func DecodeRule(kind string, version int, raw json.RawMessage) (Rule, error)
     func CurrentVersion(kind string) (int, bool) // version lớn nhất đã đăng ký
     func RuleKinds() []string                    // sort tăng dần

     func RegisterCondition(kind string, dec func(raw json.RawMessage) (Condition, error))
     func RegisterLimit(kind string, dec func(raw json.RawMessage) (Limit, error))
     // raw là mảng JSON [{"kind": "...", ...}]; null hoặc rỗng → slice rỗng, không phải nil.
     func DecodeConditions(raw json.RawMessage) ([]Condition, error)
     func DecodeLimits(raw json.RawMessage) ([]Limit, error)

     // DecodeStrict: json.Decoder với DisallowUnknownFields; lỗi khi còn dữ liệu thừa.
     func DecodeStrict(raw json.RawMessage, v any) error
     ```
  2. Lỗi trả ra là `*promo.Error{Field, Message string}`, với `Error()` là `Field + ": " + Message`. Field dùng đường dẫn JSON như `config.buy.qty` hoặc `conditions[0].amount`. Message bằng tiếng Việt, ví dụ `Loại ưu đãi không hỗ trợ`.
  3. Mỗi phần tử của `DecodeConditions` và `DecodeLimits` được đọc hai lượt:
     - lượt 1 đọc `{"kind": string}` (không chặt) để chọn decoder;
     - lượt 2 đưa nguyên phần tử cho decoder. Decoder tự dùng `DecodeStrict` trên struct có trường `Kind string \`json:"kind"\``.
  4. Test, dùng loại giả `test_rule` đăng ký trong file test:
     - decode version 1 thành công;
     - trường lạ thì lỗi;
     - kind lạ thì lỗi với Field `kind`;
     - `CurrentVersion("test_rule")` trả `(1, true)`;
     - `DecodeConditions(nil)` trả slice rỗng khác nil;
     - đăng ký trùng thì panic.
- **Success criteria:** các test trên qua.
- **Verify:** `cd apps/api && ak host gate -- go test -race -count=1 -run TestRegistry ./internal/features/campaigns/promo/` thoát 0 và in `ok`.

### Task 2.3: `ItemGroup` và `Adjustment`

- **Goal:** khối chọn món và khối tính phần giảm trên một đơn vị.
- **Target files:**
  - mới `apps/api/internal/features/campaigns/promo/blocks.go`
  - mới `apps/api/internal/features/campaigns/promo/blocks_test.go`
- **Steps:**
  1. `ItemGroup`:
     ```go
     type ItemGroup struct {
         All         bool        `json:"all,omitempty"`
         ProductIDs  []uuid.UUID `json:"product_ids,omitempty"`
         CategoryIDs []uuid.UUID `json:"category_ids,omitempty"`
     }
     func (g ItemGroup) Match(l Line) bool   // All, hoặc ProductID ∈ ProductIDs, hoặc giao CategoryIDs khác rỗng
     func (g ItemGroup) Validate(field string) error // All=true thì hai danh sách phải rỗng; All=false thì ít nhất một danh sách khác rỗng
     func (g ItemGroup) Refs() Refs
     func (g ItemGroup) Label(n Names) string // All → "món bất kỳ"; còn lại nối tên theo thứ tự khai báo bằng ", ", tên thiếu bỏ qua, rỗng → "món được chọn"
     ```
  2. `Adjustment`:
     ```go
     type Adjustment struct {
         Type  string `json:"type"`            // free | percent | amount | fixed_price
         Value int64  `json:"value,omitempty"`
     }
     func (a Adjustment) Validate(field string) error // free: Value=0; percent: 1..100; amount: >0; fixed_price: >=0
     func (a Adjustment) Discount(unit int64) int64
     ```
     `Discount` phải luôn nằm trong `[0, unit]`:
     - `free` → `unit`;
     - `percent` → `unit*Value/100` (chia nguyên, làm tròn xuống);
     - `amount` → `min(Value, unit)`;
     - `fixed_price` → `max(0, unit-Value)`.
  3. Test bảng `TestAdjustmentDiscount`:

     | Type | Value | unit | Kỳ vọng |
     |---|---|---|---|
     | free | 0 | 30000 | 30000 |
     | percent | 20 | 35000 | 7000 |
     | percent | 15 | 33333 | 4999 |
     | amount | 50000 | 30000 | 30000 |
     | fixed_price | 20000 | 40000 | 20000 |
     | fixed_price | 20000 | 15000 | 0 |

  4. Test `TestItemGroupMatch`:
     - `All`;
     - theo món;
     - theo danh mục;
     - không khớp;
     - Validate từ chối `All=true` kèm `ProductIDs`;
     - Validate từ chối nhóm rỗng.
- **Success criteria:** hai test qua.
- **Verify:** `cd apps/api && ak host gate -- go test -race -count=1 -run 'TestAdjustmentDiscount|TestItemGroupMatch' ./internal/features/campaigns/promo/` thoát 0.

### Task 2.4: `Units` và `FillSlots`

- **Goal:** cách tất định, dùng chung, để ghép đơn vị món vào các ô của một bộ.
- **Target files:**
  - mới `apps/api/internal/features/campaigns/promo/slots.go`
  - mới `apps/api/internal/features/campaigns/promo/slots_test.go`
- **Steps:**
  1. Viết:
     ```go
     type Unit struct {
         Line  int   // Line.Index
         Price int64
     }
     // Units trải mỗi dòng khớp thành Qty đơn vị, sắp Price giảm dần, bằng nhau thì Line tăng dần (sort.SliceStable).
     func Units(cart Cart, match func(Line) bool) []Unit

     type Slot struct {
         Group ItemGroup `json:"group"`
         Qty   int       `json:"qty"`
     }
     // FillSlots dựng tối đa maxSets bộ (maxSets <= 0: không giới hạn). Kết quả: sets[i][slot] = các đơn vị của ô.
     func FillSlots(cart Cart, slots []Slot, maxSets int) [][][]Unit
     ```
  2. Thuật toán `FillSlots`, phải cài đúng như sau:
     1. `pool := Units(cart, func(Line) bool { return true })`, `used := make([]bool, len(pool))`.
     2. Lặp dựng bộ. Với mỗi ô `s` theo thứ tự khai báo, cần lấy `s.Qty` đơn vị trong pool chưa dùng và khớp `s.Group`, qua hai lượt:
        - lượt 1 chỉ lấy đơn vị **không** khớp bất kỳ ô nào đứng sau `s`;
        - lượt 2, nếu còn thiếu, lấy đơn vị khớp cả ô sau.
        Trong mỗi lượt đi pool từ đầu (đắt trước). Đánh dấu tạm các đơn vị đã chọn cho bộ đang dựng.
     3. Nếu có ô thiếu: bỏ các đánh dấu tạm của bộ đang dựng và dừng hẳn, không thử bộ tiếp theo.
     4. Nếu đủ mọi ô: chuyển đánh dấu tạm thành `used`, thêm bộ vào kết quả. Dừng khi đạt `maxSets`.
     5. Riêng trường hợp mọi ô có cùng `ItemGroup` (so bằng `reflect.DeepEqual`): bỏ qua luật hai lượt. Lấy liên tiếp `Σ Qty` đơn vị chưa dùng đầu pool rồi chia theo thứ tự ô. Tức là chia khúc N+M trên danh sách giảm dần, và ô cuối nhận các đơn vị rẻ nhất của khúc.
  3. Test bảng `TestFillSlots`. Mọi giá tính bằng đồng; `A` là nhóm danh mục trà, `W` là nhóm danh mục nước, `F` là danh mục cơm.

     | # | slots | giỏ (dòng: giá × qty, danh mục) | maxSets | Kỳ vọng |
     |---|---|---|---|---|
     | a | [A×2, A×1] | 0: 30000×3 A | 0 | 1 bộ; ô 1 = dòng 0 giá 30000 |
     | b | [A×2, A×1] | 0: 30000×3 A; 1: 10000×1 A | 0 | 1 bộ; ô 1 = dòng 0 (30000); đơn vị 10000 không dùng |
     | c | [A×2, A×1] | 0: 30000×2 A; 1: 30000×1 A | 0 | 1 bộ; ô 0 = dòng 0, dòng 0; ô 1 = dòng 1 |
     | d | [A×2, A×1] | 0: 30000×6 A | 0 | 2 bộ |
     | e | [A×2, A×1] | 0: 30000×6 A | 1 | 1 bộ |
     | f | [All×1, W×1] | 0: 30000×1 F; 1: 40000×1 W | 0 | 1 bộ; ô 0 = dòng 0; ô 1 = dòng 1 |
     | g | [All×1, W×1] | 0: 40000×1 W | 0 | 0 bộ |
     | h | [F×1, W×1] | 0: 35000×1 F; 1: 20000×1 F; 2: 25000×1 W; 3: 15000×1 W | 0 | 2 bộ: (35000, 25000), (20000, 15000) |

     Ca **f** là ca bẫy: tham lam thuần sẽ cho ô 0 lấy ly nước 40k và báo thiếu.
- **Success criteria:** mọi ca qua.
- **Verify:** `cd apps/api && ak host gate -- go test -race -count=1 -run 'TestFillSlots|TestUnits' ./internal/features/campaigns/promo/` thoát 0 và in `ok`.

### Task 2.5: Gate import của gói thuần

- **Goal:** chứng minh `promo` không kéo phụ thuộc nặng.
- **Steps:** không sửa code.
- **Verify:** `cd apps/api && go list -deps ./internal/features/campaigns/promo/ | grep -E 'gorm|sidecup/api/internal/(features/(orders|partners|menu)|platform)'` không in gì; mã thoát của `grep` là 1.

## Đánh giá rủi ro

| Rủi ro | Ảnh hưởng | Chặn bằng |
|---|---|---|
| Executor cài `FillSlots` tham lam thuần | Ca f trượt, "mua món bất kỳ + nước" không chạy | Thuật toán viết chi tiết; ca f bắt buộc |
| `sort.Slice` không ổn định | Kết quả đổi giữa các lần chạy | Bắt buộc `sort.SliceStable` với khoá phụ `Line` |
| Từ ba ô chồng nhau trở lên có thể áp thiếu | Khách được ít hơn mức có thể | Chấp nhận nguyên tắc "áp thiếu, không áp thừa"; ghi vào docs ở phase 12 |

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
