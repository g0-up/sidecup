# Thiết kế mở rộng được cho chiến dịch ưu đãi

Ngày: 2026-12-11 · Trạng thái: chờ người dùng duyệt

Tài liệu này bổ sung cho `brainstorm-261210-2347-sales-campaigns.md` (yêu cầu sản phẩm, đã duyệt) và `261211-0003-brainstorm-sales-campaigns-tech-review.md` (các việc về nhất quán dữ liệu, vẫn còn hiệu lực).

## Mục tiêu kỹ thuật (đã đổi)

Mục tiêu cũ là "thêm chiến dịch mới mà không phải sửa code". Mục tiêu đó đã bỏ. Mục tiêu mới:

- DB và code dựng theo design pattern, để một loại chiến dịch mới chỉ cần thêm code ở một chỗ đã định sẵn.
- Không cần migration.
- Không phải sửa luồng đặt đơn, trang khách, hoặc code của các loại chiến dịch khác.
- Bản đầu tiên chạy đúng bốn kiểu đã chốt ở lượt brainstorm đầu.

## Hợp đồng

**Kết quả**

- Có một engine ưu đãi thuần, nằm ở server.
- Bốn kiểu đầu tiên là bốn chiến lược (Strategy) đăng ký vào registry:
  - `buy_get`: mua N tặng hoặc giảm M;
  - `item_discount`: giảm giá nhóm món;
  - `order_discount`: giảm trên tổng đơn;
  - `bundle_price`: combo giá cố định.
- Điều kiện đơn và giới hạn lượt dùng cũng là các khối cắm được, theo cùng một cách.
- Yêu cầu sản phẩm và các quyết định của người dùng giữ nguyên như brainstorm gốc.

**Ràng buộc**

- Server là nơi tính giá duy nhất.
- Theo quy ước của repo: Go kiểm JSON khi ghi, giống `partners.OpenHours`, và `orders.Writer` là đường ghi duy nhất vào bảng `orders`.
- Không thêm thư viện.
- Ngân sách JS của route khách là 120 KB.

**Ngoài phạm vi**

- Như brainstorm gốc.
- Các primitive tương lai bên dưới chỉ được giữ chỗ trong thiết kế, không làm ở bản này.

**Nghiệm thu**

- Mười tiêu chí nghiệm thu của brainstorm gốc.
- Thêm một tiêu chí: thử thêm một loại thứ năm trên nhánh nháp, và chỉ phải chạm vào một file Go, một file test và một form người bán. Không có migration, không sửa `orders`, không sửa trang khách.

## Kết quả nghiên cứu

### Các engine lớn

Đã xem Medusa, commercetools, Shopify, Odoo, Magento và Saleor. Cả sáu đều tách một ưu đãi thành ba phần:

- **điều kiện**: khi nào được áp;
- **đối tượng**: món hoặc đơn được giảm;
- **lợi ích**: giảm bao nhiêu.

Lợi ích luôn quy về bốn giá trị: miễn phí, giảm %, giảm số tiền và đồng giá.

Có hai trường phái thêm loại mới:

- **Code cộng registry**: Magento dùng `CalculatorFactory::$classByType`, Shopify dùng Discount Functions với cấu hình JSON.
- **Cấu hình trên một tập kiểu đóng**: commercetools, Saleor và Odoo. Odoo coi `program_type` chỉ là bộ giá trị mặc định cho form.

Mọi engine đều phân bổ phần giảm xuống từng dòng đơn và chụp lại kết quả trên đơn. Các bẫy chúng ghi lại trong tài liệu:

- Phải xếp món theo **đơn giá**, và phải có luật phân định khi giá bằng nhau.
- Phải xử lý phần dư khi chia phần giảm.
- Tập món "mua" và tập món "tặng" có thể chồng nhau.

### Thị trường F&B Việt Nam

Nguồn: KiotViet, Sapo FnB, ShopeeFood, Highlands, Phúc Long, Katinat và The Coffee House. Bốn kiểu v1 phủ phần lớn các ưu đãi đang chạy.

Các primitive kế tiếp, xếp theo mức phổ biến:

1. **Ngưỡng bậc thang**, theo tổng đơn hoặc theo số lượng. KiotViet cho tới 20 bậc.
2. **Tặng món khi đơn đạt ngưỡng**, có thể là món chưa có trong giỏ.
3. **Lịch phức tạp hơn và phạm vi theo quán**.
4. **Giảm trên tuỳ chọn của món**, như upsize hoặc topping.
5. **Ngân sách tiền** cho cả chiến dịch.

Ưu đãi theo ví hoặc thẻ và ưu đãi theo hạng khách chủ yếu do ví hoặc ngân hàng tài trợ và đi kèm mã, nên ngoài phạm vi. Ưu đãi theo phương thức thanh toán không hợp với app, vì cách trả tiền chỉ được chọn ở bước `paid`, sau khi đơn đã tạo.

## Thiết kế

### Các pattern dùng

| Pattern | Dùng cho | Thêm loại mới thì |
|---|---|---|
| **Strategy + Registry** | Quy tắc ưu đãi (`Rule`), điều kiện (`Condition`), giới hạn lượt (`Limit`) | Thêm một struct, rồi gọi `Register` trong `init()` |
| **Specification** (bản rút gọn) | `ItemGroup`: chọn món theo id món, theo danh mục, hoặc "mọi món"; trong một nhóm là phép HOẶC | Thêm trường chọn mới, có `version` |
| **Strategy nhỏ** | `Adjustment`: miễn phí, giảm %, giảm số tiền, đồng giá | Thêm một giá trị `type` |
| **Template method** | `Engine.Evaluate` chạy các bước cố định: điều kiện, quy tắc, chốt bất biến | Không đổi |
| **Memento / snapshot** | Đơn chụp lại chiến dịch đã áp: kind, version, config và tên | Không đổi |
| **Versioned decoder** | Giải mã theo `(kind, version)`; config cũ được nâng lên dạng mới khi đọc | Thêm một hàm nâng cấp |

Ba thứ không dùng, vì quá nặng cho mô hình "một ưu đãi mỗi đơn, khách tự chọn":

- cây điều kiện hoặc DSL kiểu Magento và commercetools;
- bảng luật dạng thuộc tính, toán tử, giá trị kiểu Medusa;
- thứ tự ưu tiên và cộng dồn ưu đãi.

### Cơ sở dữ liệu

```sql
CREATE TABLE campaigns (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name           text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
    description    text CHECK (length(description) <= 200),
    active         boolean NOT NULL DEFAULT true,
    kind           text NOT NULL,                        -- Go kiểm theo registry; không CHECK danh sách để thêm kind khỏi migrate
    config_version integer NOT NULL CHECK (config_version >= 1),
    config         jsonb NOT NULL CHECK (jsonb_typeof(config) = 'object'),
    conditions     jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(conditions) = 'array'),
    limits         jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(limits) = 'array'),
    starts_at      timestamptz,
    ends_at        timestamptz CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at),
    schedule       jsonb,                                -- partners.OpenHours; NULL = cả ngày
    deleted_at     timestamptz,                          -- xoá mềm; đơn cũ vẫn trỏ tới
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE campaign_partners (
    campaign_id uuid NOT NULL REFERENCES campaigns (id),
    partner_id  uuid NOT NULL REFERENCES partners (id),
    PRIMARY KEY (campaign_id, partner_id)
);
CREATE INDEX campaign_partners_partner_idx ON campaign_partners (partner_id);

ALTER TABLE orders
    ADD COLUMN subtotal bigint,
    ADD COLUMN campaign_id uuid REFERENCES campaigns (id),
    ADD COLUMN campaign_snapshot jsonb;
UPDATE orders SET subtotal = total;
ALTER TABLE orders
    ALTER COLUMN subtotal SET NOT NULL,
    ADD CHECK (discount_total >= 0 AND discount_total <= subtotal AND total = subtotal - discount_total),
    ADD CHECK ((campaign_id IS NULL) = (campaign_snapshot IS NULL));
CREATE INDEX orders_campaign_created_idx ON orders (campaign_id, created_at) WHERE campaign_id IS NOT NULL;
```

Vì sao chia cột như vậy:

- `starts_at`, `ends_at`, `active` và `campaign_partners` là cột hoặc bảng thật, vì danh sách người bán và câu truy vấn "chiến dịch đang chạy ở quán X" phải lọc và đánh chỉ mục trên chúng.
- Mọi thứ còn lại nằm trong jsonb có Go kiểm khi ghi:
  - `config` riêng của từng kind;
  - `conditions` và `limits` là mảng có trường `type`.
- Thêm kind, điều kiện hay giới hạn mới đều không cần migration.
- Mỗi dòng trong `orders.items` (jsonb) có thêm `discount`. Đơn cũ không có trường này, và được hiểu là 0.

### Code Go

Engine nằm trong gói thuần `internal/features/campaigns/promo`. Gói này không gọi DB và không import `orders`. `orders` gọi vào `promo`; chiều ngược lại không có.

```go
// Cart do orders dựng từ OrderItems đã MergeLines; engine không tự tra giá.
type Line struct {
	Index       int
	ProductID   uuid.UUID
	CategoryIDs []uuid.UUID
	UnitPrice   int64
	Qty         int
}
type Cart struct {
	Lines    []Line
	Subtotal int64
	Names    Names // tên món và danh mục, để viết câu gợi ý
}

// Rule là một chiến lược ưu đãi. Evaluate thuần: không DB, không đồng hồ.
type Rule interface {
	Validate() error
	Refs() Refs // id món và danh mục được tham chiếu, kiểm tồn tại khi ghi
	Evaluate(c *Cart) Outcome
}

type Outcome struct {
	Eligible      bool
	Hint          string         // "Thêm 1 món Nước" khi chưa đủ
	Lines         []LineDiscount // phần giảm theo dòng (kind buy_get, item_discount, bundle_price)
	OrderDiscount int64          // phần giảm cấp đơn (kind order_discount)
}

// Condition: điều kiện đơn dùng chung cho mọi kind (min_subtotal, min_items).
type Condition interface {
	Validate() error
	Check(c *Cart) (ok bool, hint string)
}

// Limit chạy trong transaction đặt đơn, sau khi khoá dòng chiến dịch (total, daily).
type Limit interface {
	Validate() error
	Check(ctx context.Context, q UsageQuery, now time.Time) error
}

func RegisterRule(kind string, version int, decode func(version int, raw json.RawMessage) (Rule, error))
func RegisterCondition(typ string, decode func(raw json.RawMessage) (Condition, error))
func RegisterLimit(typ string, decode func(raw json.RawMessage) (Limit, error))
```

**Khối dùng chung:**

- `ItemGroup{ProductIDs, CategoryIDs, All}`, có phương thức `Match(Line)`.
- `Adjustment{Type, Value}`, có phương thức `Discount(unitPrice) int64`. Hàm luôn trả về giá trị nằm giữa 0 và đơn giá, nên đồng giá không bao giờ làm tăng giá món.
- `Units(cart, group)` trải giỏ thành từng đơn vị món. Thứ tự là đơn giá giảm dần; giá bằng nhau thì xếp theo thứ tự dòng.
- `FillSlots` ghép các đơn vị món vào các ô `{group, qty}`, mỗi đơn vị vào tối đa một ô. Cả `buy_get` và `bundle_price` đều dùng hàm này.

**`Engine.Evaluate(campaign, cart, now)`** chạy các bước cố định:

1. Kiểm chiến dịch đang bật, nằm trong khoảng ngày và khung giờ.
2. Kiểm từng `Condition`.
3. Gọi `Rule.Evaluate`.
4. `finalize` chốt bất biến:
   - phần giảm của mỗi dòng không vượt thành tiền dòng;
   - tổng giảm không vượt tạm tính;
   - mọi số tiền là số nguyên không âm.

   Vi phạm ở cấp dòng là lỗi lập trình và trả về `error`. Phần giảm cấp đơn thì được cắt cho vừa.

Một kind không thể phá các bất biến tiền, vì `finalize` nằm ngoài mọi kind.

**Bốn kind đầu tiên** (mỗi kind một file, khoảng 80–150 dòng, kèm test riêng):

| Kind | Config | Ghép bằng |
|---|---|---|
| `buy_get` | `buy: {group, qty}`, `get: {group, qty}`, `adjustment`, `repeat` | `FillSlots`; khi A = B thì chia bộ N + M |
| `item_discount` | `group`, `adjustment`, `max_qty` | `Units` lấy `max_qty` món đầu theo luật chọn |
| `order_discount` | `percent` kèm `max_amount`, hoặc `amount` | Không dùng nhóm món |
| `bundle_price` | `slots[]`, `price`, `repeat` | `FillSlots`; chỉ áp khi rẻ hơn; chia phần giảm theo tỷ lệ giá, phần dư dồn vào dòng cuối |

**Gắn vào luồng đặt đơn** (`orders.Service.Create`): giữ nguyên các bước hiện có tới `MergeLines`. Nếu request có `campaign_id`, chạy tiếp:

1. `SELECT … FOR UPDATE` dòng chiến dịch.
2. Tra lại `idempotency_key`.
3. Dựng `Cart`.
4. Gọi `Engine.Evaluate`.
5. Kiểm từng `Limit`.
6. So với `expected_total`.
7. Gọi `Writer.Insert` với `subtotal`, `discount_total`, phần giảm từng dòng và snapshot.

Bất kỳ bước nào không đạt đều trả 409 `CAMPAIGN_UNAVAILABLE`.

Endpoint báo giá dùng chung `Engine.Evaluate`, không khoá và không kiểm `Limit` nặng. Kết quả báo giá chỉ là gợi ý.

**Giao diện:**

- **Trang khách** chỉ hiện `Offer` do server trả về: tên, mô tả, đủ hay chưa đủ, số tiền giảm và câu gợi ý. Trang khách không có code riêng cho từng kind, nên thêm kind không làm tăng bundle của route khách.
- **Form người bán** dùng cùng pattern registry. Bảng `campaignKinds` ánh xạ mỗi kind sang `{label, defaults, Form}`. Các phần chung (tên, quán, ngày, khung giờ, điều kiện, giới hạn) là một component dùng lại cho mọi kind.

### Thử với các loại tương lai

| Loại tương lai | Phải thêm | Phần không đổi |
|---|---|---|
| Giảm bậc thang theo tổng đơn | Kind `order_discount_tiered`, gồm một file Go và một form | DB, luồng đặt đơn, trang khách |
| Bậc thang theo số lượng | Kind mới, dùng lại `Units` | Như trên |
| Ngân sách tiền cho chiến dịch | `Limit` loại `budget`, cộng tổng `discount_total` | DB, các kind |
| Giảm trên tuỳ chọn (upsize) | `ItemGroup` có thêm bộ lọc loại hoặc dung tích, `config_version` 2, kèm hàm nâng cấp config cũ | DB |
| Tặng món chưa có trong giỏ | `Outcome.Gifts` và kind `threshold_gift`; Writer, thẻ đơn và giỏ phải hiện dòng 0đ | DB (dòng tặng nằm trong `items` jsonb) |

Bốn trên năm loại chỉ cần thêm code ở đúng chỗ đã định. Riêng loại tặng món chưa có trong giỏ đổi dạng `Outcome`, nên chạm tới đơn và giao diện. Thêm trường cho struct trong Go không làm hỏng các kind cũ.

## Trade-offs

| Cách | Giả định chịu lực nhất | Hỏng trước khi |
|---|---|---|
| **A. Strategy theo kind, ghép từ các khối dùng chung, có registry (chọn)** | Các loại mới vẫn là "điều kiện giỏ hàng cộng một cách giảm", và đội dev viết được một file Go | Cần ưu đãi phụ thuộc danh tính khách hoặc cần cộng dồn nhiều ưu đãi: khi đó phải đổi `Cart`, `Outcome` và luồng chọn ưu đãi |
| B. Một dạng quy tắc chuẩn duy nhất (ô, phạm vi, cách giảm), không có kind | Mọi ưu đãi tương lai đều diễn đạt được bằng ô và phạm vi | Có bậc thang hoặc tặng món: ma trận hợp lệ phình to, và một hàm tính phải gánh mọi trường hợp |
| C. Cây điều kiện kèm danh sách hành động (kiểu Magento) | Người bán tự ghép logic đúng | Người bán nhỏ cấu hình sai; số tổ hợp phải test bùng nổ |

Cách A gần với Magento (registry calculator) và Shopify (logic trong code, cấu hình JSON). Cách B là đề xuất của vòng đánh giá trước. Nó bị thay vì mục tiêu đã đổi sang "thêm code ở một chỗ" và vì bậc thang không vừa khuôn. Các khối dùng chung của A vẫn giữ lại phần tốt của B.

**Đếm lượt dùng.** Nghiên cứu gợi ý một bộ đếm `UPDATE … SET usage_count = usage_count + 1` có điều kiện. Thiết kế giữ cách `COUNT` trên `orders` dưới khoá dòng, vì:

- bộ đếm phải trừ lại khi đơn bị huỷ, từ chối hoặc lỗi, tức là thêm một đường ghi trong máy trạng thái;
- giới hạn theo ngày sẽ cần thêm dòng đếm cho từng ngày;
- `COUNT` suy ra từ đơn nên không bao giờ lệch, và có partial index nên vẫn rẻ ở quy mô này.

Better approaches: chọn cách A. Bằng chứng:

- Có hai nhóm engine thật dùng đúng pattern này: registry kiểu Magento và Shopify, cộng khối dùng chung kiểu Medusa.
- Đã thử năm loại tương lai có thật ở thị trường Việt Nam, và bốn loại không chạm DB hay luồng đặt đơn.

## Rủi ro

- **Ba kiểu jsonb** (`config`, `conditions`, `limits`) không có khoá ngoại. Bù lại:
  - `Refs()` kiểm id tồn tại khi ghi;
  - id không còn tồn tại thì bị bỏ qua khi tính;
  - đơn đã có snapshot nên không phụ thuộc chiến dịch về sau.
- **Registry đăng ký trong `init()`.** Kind quên import thì không được đăng ký. Cần một test liệt kê đủ các kind, và form người bán chỉ hiện các kind server trả về.
- Các rủi ro còn lại như brainstorm gốc: payload trang khách đổi, ý nghĩa doanh thu đổi, và form người bán lớn.

## Câu hỏi còn mở

Ba câu dưới đây mang sang từ vòng đánh giá trước, vẫn chờ người dùng quyết:

1. Luật chọn món được giảm: "xếp đơn giá giảm dần, món rẻ nhất trong từng bộ" hay giữ "món rẻ nhất cả giỏ"? Thiết kế này có thể để luật chọn thành một trường `selection` trong config. Khi đó người bán chọn được, nhưng form sẽ nhiều thêm một trường.
2. Đơn 0đ: cho phép (bỏ VietQR) hay chặn bằng mức phải trả tối thiểu?
3. `expected_total` chỉ áp cho đơn có ưu đãi, hay cho mọi đơn?
